// Run real room handshakes and matches without Apple's web socket runtime.
// Feed the wire frames to the same Swift decoders the app uses on tvOS.
const { once } = require('node:events');
const { io: client } = require('socket.io-client');
const { server, io } = require('../../lib/host');
const classic = { mafia: 12, 'hues-cues': 10, wavelength: 4, chameleon: 12, 'herd-mentality': 12 };
const games = { ...classic, hitster: 10, quiplash: 12, dixit: 8, 'secret-hitler': 10 };
Object.assign(process.env, { INTRO_MS: '20', REVEAL_MS: '50', TARGET_CARDS: '2' });
process.env.OPENAI_API_KEY = '';
process.env.HERD_QUESTION_OPEN_MS = '20';
for (const key of ['INTRO', 'ROLE_DEAL', 'NIGHT_INTRO', 'MAFIA', 'DOCTOR', 'DETECTIVE', 'MORNING', 'DISCUSSION', 'OPEN_FLOOR_MIN', 'NARRATION_GAP']) {
  process.env['MAFIA_' + key + '_MS'] = '30';
}
require('../../games/draft/server');
for (const id of Object.keys(games)) require('../../games/' + id + '/server');

async function check(id, count, origin, catalog = false) {
  const scope = id === 'hitster' ? '' : '/' + id;
  const prefix = scope && scope + ',';
  const event = catalog ? 'catalog_tv' : id === 'wavelength' ? 'create_room' : classic[id] ? 'register_tv' : scope ? 'screen' : 'concert_tv';
  const tv = new WebSocket(origin.replace('http:', 'ws:') + '/socket.io/?EIO=4&transport=websocket');
  const phones = [];
  const frames = [];
  const ready = new Promise((resolve, reject) => {
    tv.onerror = reject;
    tv.onmessage = ({ data }) => {
      frames.push(data);
      if (data.startsWith('0{')) tv.send('40' + prefix);
      if (data === '2') tv.send('3');
      if (data.startsWith('40')) tv.send('42' + prefix + '1["' + event + '",{}]');
      if (data.startsWith('43')) resolve(JSON.parse(data.slice(data.indexOf('[')))[0].code);
    };
  });
  try {
    const code = await ready;
    for (let n = 0; n < count; n++) {
      const phone = client(origin + scope, { auth: { device: 'apple-tv-join-test-' + n }, transports: ['websocket'], forceNew: true });
      phones.push(phone);
      phone.on('private_state', s => { phone.secret = s; });
      phone.on('state', s => { phone.board = s; });
      phone.on('game_state', s => { phone.board = s; });
      if (id === 'draft') {
        const receipt = phone.timeout(3000).emitWithAck('submit_names', { token: code, names: 'Riley, Zoë' });
        while (!frames.some(f => f.startsWith('42/draft,["names"'))) await new Promise(r => setTimeout(r, 5));
        const message = JSON.parse(frames.find(f => f.startsWith('42/draft,["names"')).slice(9))[1];
        tv.send('42/draft,' + JSON.stringify(['receipt', { id: message.id, added: '2', full: 'no' }]));
        if ((await receipt).added !== 2) throw new Error('Missing TV receipt');
        return frames;
      }
      const reply = id === 'wavelength'
        ? await phone.timeout(3000).emitWithAck('join_team', { code, team: n >> 1, role: n % 2 ? 'guess' : 'clue' })
        : await phone.timeout(3000).emitWithAck('join_game', { code, name: 'Player ' + n });
      if (reply.error) throw new Error(reply.error);
    }
    const reply = await phones[0].timeout(3000).emitWithAck(event === 'screen' ? 'start' : 'start_game', {});
    if (reply.error) throw new Error(reply.error);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const act = async (phone, data) => {
      const { match, turn } = phone.board;
      const reply = await phone.timeout(3000).emitWithAck('act', { turn, match, ...data });
      if (reply.error) throw new Error(reply.error);
    };
    if (classic[id]) {
      const send = async (p, name, data = {}) => {
        const result = await p.timeout(3000).emitWithAck(name, data);
        if (result.error) throw new Error(id + ' ' + name + ': ' + result.error);
        await wait(5);
      };
      const until = async condition => {
        for (let i = 0; i < 400; i++) {
          if (condition()) return;
          await wait(5);
        }
        throw new Error(id + ' stalled in ' + phones[0].board?.phase);
      };
      await until(() => phones.every(p => p.board && p.board.phase !== 'lobby'));
      const host = phones[0];
      if (id === 'wavelength') {
        const team = host.board.activeTeam * 2;
        await send(phones[team], 'clue_given');
        await send(phones[team + 1], 'move_marker', { delta: 1 });
        await send(phones[team + 1], 'lock_guess');
      } else if (id === 'hues-cues') {
        await until(() => phones.some(p => p.secret?.candidates?.length));
        const giver = phones.find(p => p.secret.isClueGiver);
        await send(giver, 'pick_target', giver.secret.candidates[0]);
        let col = 0;
        for (let cycle = 1; cycle <= 2; cycle++) {
          await send(giver, 'open_guessing');
          for (let i = 1; i < count; i++) {
            await until(() => host.board.phase === 'guess' && host.board.guesses.flat().length === col);
            const guesser = phones.find(p => p.secret.playerId === host.board.activeGuesserId);
            await send(guesser, 'submit_guess', { row: 'D', col: ++col });
          }
        }
      } else if (id === 'chameleon') {
        for (let i = 0; i < 40 && host.board.phase !== 'reveal'; i++) await send(host, 'force_advance');
      } else if (id === 'herd-mentality') {
        await until(() => host.board.phase !== 'question_open');
        for (const p of phones) await send(p, 'submit_answer', { answer: p === host ? 'Pear' : 'Apple' });
      }
      await until(() => host.board.phase === (id === 'mafia' ? 'voting' : 'reveal'));
      const reset = { chameleon: 'end_game', wavelength: 'return_to_lobby', 'herd-mentality': 'reset_to_lobby' }[id] || 'reset_game';
      tv.send('42' + prefix + '2["' + reset + '",{}]');
      await until(() => host.board.phase === 'lobby');
    } else if (!scope) {
      const deck = require('../Assets/Music/deck.json');
      while (!frames.some(f => f.startsWith('42["song_started"'))) await wait(5);
      const request = JSON.parse(frames.find(f => f.startsWith('42["song_started"')).slice(2))[1];
      tv.send('42' + JSON.stringify(['playback_started', catalog ? { track: request.song.id } : request]));
      while (!phones[0].board.stealClockStarted) await wait(5);
      const year = catalog ? request.song.year : deck.find(s => s.id === request.track).year;
      const gapIndex = year < phones[0].board.players[0].timeline[0].year ? 0 : 1;
      await phones[0].timeout(3000).emitWithAck('place_card', { gapIndex });
      while (phones[0].board.phase !== 'game_over') await wait(5);
    } else {
      for (let turn = 1; turn < 100; turn++) {
        while (phones.some(p => p.board.turn < turn)) await wait(5);
        const s = phones[0].board;
        if (s.phase === 'end') break;
        const participant = key => phones.find(p => p.board.me === s[key]);
        switch (s.phase) {
          case 'write':
            for (const p of phones) await act(p, { lines: ['The secret', 'The answer'] });
            break;
          case 'vote':
            for (const p of phones) if (p.board.canVote) await act(p, { pick: p.board.options.findIndex(o => !o.mine) });
            break;
          case 'clue': {
            const p = participant('teller');
            await act(p, { card: p.board.hand[0], clue: 'Night sky' });
            break;
          }
          case 'brief':
            for (const p of phones) await act(p, {});
            break;
          case 'nominate':
            await act(participant('director'), { nominee: s.players.find(p => p.id !== s.director && p.id !== s.log.at(-1)?.operator).id });
            break;
          case 'ballot':
            for (const p of phones) await act(p, { yes: true });
            break;
          case 'signal': await act(participant('operator'), { channel: participant('operator').board.safe }); break;
          case 'route': await act(participant('director'), { channel: participant('director').board.advice }); break;
          default: await act(phones[0], { action: 'advance' });
        }
      }
    }
    await wait(60);
    return frames;
  } finally {
    tv.close();
    for (const phone of phones) phone.disconnect();
  }
}

async function run() {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const data = {};
  for (const [game, count] of Object.entries(games)) {
    data[game] = await check(game, count, 'http://127.0.0.1:' + server.address().port);
  }
  const origin = 'http://127.0.0.1:' + server.address().port;
  data.draft = await check('draft', 1, origin);
  data.catalog = await check('hitster', 10, origin, true);
  require('node:fs').writeFileSync(process.argv[2], JSON.stringify(data));
}
const timer = setTimeout(() => { throw new Error('Timed out opening a room'); }, 20000);
// Room turns have live timers. End this isolated fixture process after shutdown.
run().then(() => io.close(() => { clearTimeout(timer); process.exit(0); }));
