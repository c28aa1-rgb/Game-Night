const test = require('node:test');
const assert = require('node:assert/strict');
const comedy = require('../quiplash/engine');
const bureau = require('../secret-hitler/engine');
const atlas = require('../dixit/engine');
const { renderHub } = require('../../lib/hub');

function setup(engine, count) {
  const g = { ids: Array.from({ length: count }, (_, i) => 'player' + i), turn: 0, round: 1 };
  engine.start(g);
  return g;
}

test('only the new games have an In progress badge', () => {
  const cards = renderHub('http://localhost').split('<a class="card"').slice(1);
  assert.deepEqual(cards.filter(html => html.includes('class="badge"')).map(html => html.match(/alt="([^"]+)"/)[1]),
    ['Secret Hitler', 'Exploding Kittens']);
});

test('comedy writing is private, each prompt goes to two writers and one vote per judge', () => {
  for (let n = comedy.min; n <= comedy.max; n++) {
    const g = setup(comedy, n);
    const seen = new Set();
    for (let round = 1; round <= 3; round++) {
      assert.equal(g.phase, 'intro');
      assert.equal(g.round, round);
      assert.equal(comedy.view(g, null).tasks, undefined);
      comedy.advance(g);
      const final = round === 3;
      const prompts = g.ids.flatMap(id => comedy.view(g, id).tasks);
      assert.equal(new Set(prompts).size, final ? 1 : n);
      assert.equal(Boolean(comedy.view(g, null).reading), final);
      for (const p of new Set(prompts)) {
        assert.equal(prompts.filter(v => v === p).length, final ? n : 2);
        assert.ok(!seen.has(p));
        seen.add(p);
      }
      for (const id of g.ids) {
        assert.equal(comedy.submit(g, id, { lines: ['Joke', 'Punchline'] }), undefined);
        assert.ok(comedy.submit(g, id, { lines: ['Again', 'Again'] }));
      }
      for (let i = 0; i < (final ? 1 : n); i++) {
        assert.equal(g.phase, 'vote');
        const { reading, options } = comedy.view(g, null);
        assert.ok(reading);
        assert.ok(options.every(o => !o.author && !o.mine));
        assert.ok(comedy.submit(g, g.options[0].author, { pick: 0 }));
        for (const id of g.eligible) {
          const choice = g.options[0].author === id ? 1 : 0;
          // The final round's three votes may all go to the same answer.
          for (let k = 0; k < (final ? 3 : 1); k++) assert.equal(comedy.submit(g, id, { pick: choice }), undefined);
          assert.ok(comedy.submit(g, id, { pick: 1 }));
        }
        assert.equal(g.phase, 'reveal');
        // Final round: three votes from each other player, plus the winner's bonus.
        assert.equal(g.options[0].points, (final ? 3*(n-1) + 1 : n-1)*100*round);
        comedy.advance(g);
      }
      assert.equal(g.phase, final ? 'end' : 'tally');
      const { history } = comedy.view(g, null);
      assert.equal(history.length, round);
      for (const id of g.ids) assert.equal(history.reduce((sum, row) => sum + row[id], 0), g.scores[id]);
      if (!final) comedy.advance(g);
    }
    assert.equal(g.phase, 'end');
    assert.ok(g.winners.length);
  }
});

test('a comedy room with no submissions can still finish by timer', () => {
  const g = setup(comedy, 3);
  for (let i=0; i<20 && g.phase !== 'end'; i++) {
    assert.ok(g.deadline);
    comedy.advance(g);
  }
  assert.equal(g.phase, 'end');
  assert.equal(g.winners.length, 3);
});

test('Bureau hides affiliations, private advice and intercepts, then reveals the team', () => {
  for (let n = bureau.min; n <= bureau.max; n++) {
    const g = setup(bureau,n);
    assert.equal(bureau.view(g,null).spies, undefined);
    for (const id of g.ids) {
      assert.equal(bureau.view(g,id).spy, g.spies.includes(id));
      if (!g.spies.includes(id)) assert.equal(bureau.view(g,id).spies, undefined);
      bureau.submit(g,id,{});
    }
    for (let round = 1; round <= 5; round++) {
      const nominee = g.ids.find(id => id !== g.director && id !== g.log.at(-1)?.operator);
      assert.ok(bureau.submit(g, nominee, { nominee: g.director }));
      assert.equal(bureau.submit(g,g.director,{ nominee }),undefined);
      for (const id of g.ids) {
        assert.equal(bureau.view(g,null).ballots,undefined);
        bureau.submit(g,id,{yes:true});
        assert.ok(bureau.submit(g,id,{yes:false}));
      }
      assert.equal(bureau.view(g,null).safe,undefined);
      assert.equal(bureau.view(g,g.director).safe,undefined);
      assert.equal(bureau.view(g,nominee).safe,g.safe);
      assert.ok(bureau.submit(g,g.director,{channel:g.safe}));
      bureau.submit(g,nominee,{channel:g.safe});
      assert.equal(bureau.view(g,null).advice,undefined);
      assert.equal(bureau.view(g,g.director).advice,g.safe);
      bureau.submit(g,g.director,{channel:round%2 ? g.safe : g.safe === 'South' ? 'North' : 'South'});
      assert.equal(g.phase,'report');
      assert.equal(bureau.view(g,null).reports,undefined);
      const listeners = g.ids.filter(id => bureau.view(g,id).reports.some(r => r.round === round));
      assert.equal(listeners.length,1);
      assert.ok(![g.director,nominee].includes(listeners[0]));
      bureau.advance(g);
    }
    assert.equal(g.phase,'end');
    assert.deepEqual(bureau.view(g,null).spies, g.spies);
    assert.equal(g.winners.length,n-g.spies.length);
  }
});

test('two rejected elections trigger an outage and three outages end the match', () => {
  const g = setup(bureau, 6);
  bureau.advance(g);
  for(let i=1;i<=6;i++) {
    const nominee = g.ids.find(id => id !== g.director && id !== g.log.at(-1)?.operator);
    bureau.submit(g,g.director,{ nominee });
    g.ids.forEach((id,index) => bureau.submit(g,id,{ yes:index<3 }));
    assert.equal(g.result,i%2 ? 'rejected' : 'deadlock');
    bureau.advance(g);
  }
  assert.equal(g.phase,'end');
  assert.deepEqual([...g.winners].sort(), [...g.spies].sort());
});

test('gallery keeps private hands, no card reuse, validates one vote per guesser and tallies every story', () => {
  for (let n = atlas.min; n <= atlas.max; n++) {
    const g = setup(atlas,n);
    const used = new Set();
    for (const teller of g.ids) {
      const real = g.hands[teller][0];
      const others = g.ids.filter(id => id !== teller);
      const lure = g.hands[others[0]][0];
      assert.equal(g.teller,teller);
      assert.ok(atlas.submit(g,others[0],{card:lure,clue:'Hi'}));
      assert.ok(atlas.submit(g,teller,{card:lure,clue:'Hi'}));
      assert.equal(atlas.submit(g,teller,{card:real,clue:'A long way home'}),undefined);
      for (const id of others) {
        assert.equal(atlas.view(g,null).ready.includes(id),false);
        atlas.submit(g,id,{card:g.hands[id][0]});
        if (g.phase === 'decoy') assert.ok(atlas.view(g,null).ready.includes(id));
      }
      const screen = atlas.view(g,null);
      assert.equal(screen.choices,undefined);
      assert.equal(screen.hand,undefined);
      assert.equal(screen.gallery.length,n);
      assert.deepEqual(new Set(screen.gallery),new Set(Object.values(g.choices)));
      assert.deepEqual(screen.ready,[]);
      assert.ok(atlas.submit(g,teller,{guess:lure}));
      for (const card of screen.gallery) {
        assert.ok(Number.isInteger(card) && !used.has(card));
        used.add(card);
      }
      for (const id of others) {
        assert.ok(atlas.submit(g,id,{guess:-1}));
        assert.ok(atlas.submit(g,id,{guess:g.choices[id]}));
        assert.equal(atlas.submit(g,id,{guess:id === others[0] ? real : lure}),undefined);
        assert.ok(atlas.submit(g,id,{guess:real}));
        const status = atlas.view(g,null);
        assert.ok(status.ready.includes(id));
        if (g.phase === 'guess') assert.equal(status.votes,undefined);
      }
      assert.equal(g.points[teller],3);
      assert.equal(g.points[others[0]],2+n-2);
      assert.equal(g.points[others[1]],0);
      atlas.advance(g);
    }
    assert.equal(g.phase,'end');
    assert.ok(g.winners.length);
  }
});

test('Quiplash sends whatever is typed when time runs out, and shows who voted', () => {
  const g = { ids: ['a', 'b', 'c'], round: 1, turn: 0 };
  comedy.start(g);
  comedy.advance(g); // intro -> write
  const tasks = comedy.view(g, 'a').tasks;
  assert.deepEqual(comedy.submit(g, 'a', { draft: ['typed but never sent', ''] }), { quiet: true });
  assert.deepEqual(comedy.view(g, 'a').draft, ['typed but never sent', '']);
  comedy.advance(g); // the buzzer
  const sent = g.sets.find(set => set.prompt === tasks[0]);
  assert.equal(sent.lines.a, 'typed but never sent');
  assert.ok(!('a' in g.sets.find(set => set.prompt === tasks[1]).lines), 'an empty box sends nothing');
  // Drafts after the buzzer change nothing.
  comedy.submit(g, 'b', { draft: ['too late', 'too late'] });
  assert.ok(g.sets.every(set => !Object.values(set.lines).includes('too late')));
});

test('Quiplash reveals the names of each line’s voters', () => {
  const g = { ids: ['a', 'b', 'c'], round: 1, turn: 0 };
  comedy.start(g);
  comedy.advance(g);
  for (const id of g.ids) comedy.submit(g, id, { lines: ['one ' + id, 'two ' + id] });
  const voter = g.eligible[0];
  comedy.submit(g, voter, { pick: 0 });
  const shown = comedy.view(g, 'a').options;
  assert.deepEqual(shown[0].voters, [voter]);
  assert.deepEqual(shown[1].voters, []);
});

test('Quiplash round 3 gives everyone three votes to stack or spread', () => {
  const g = { ids: ['a', 'b', 'c', 'd'], round: 1, turn: 0 };
  comedy.start(g);
  g.round = 3;
  comedy.advance(g); // the final writing round
  for (const id of g.ids) comedy.submit(g, id, { lines: ['line ' + id] });
  assert.equal(g.phase, 'vote');
  const of = id => g.options.findIndex(o => o.author === id);
  // a stacks all three on b; b spreads them; c changes their mind once.
  for (let k = 0; k < 3; k++) comedy.submit(g, 'a', { pick: of('b') });
  assert.equal(comedy.submit(g, 'a', { pick: of('c') }), 'You’ve used all 3 votes.');
  assert.match(comedy.submit(g, 'b', { pick: of('b') }), /another comic/);
  for (const id of ['a', 'c', 'd']) comedy.submit(g, 'b', { pick: of(id) });
  comedy.submit(g, 'c', { pick: of('d') });
  comedy.submit(g, 'c', { unpick: true });
  assert.deepEqual(comedy.view(g, 'c').pick, []);
  assert.deepEqual(comedy.view(g, 'a').ready.sort(), ['a', 'b']);
  for (let k = 0; k < 3; k++) comedy.submit(g, 'c', { pick: of('a') });
  for (let k = 0; k < 3; k++) comedy.submit(g, 'd', { pick: of('a') });
  assert.equal(g.phase, 'reveal');
  const shown = Object.fromEntries(g.options.map(o => [o.author, o]));
  assert.equal(shown.a.votes, 7);
  assert.equal(shown.b.votes, 3);
  assert.deepEqual(shown.b.voters, ['a', 'a', 'a']);
  assert.ok(shown.a.won);
});

test('Quiplash takes up to 16 players and an audience whose favourite is worth half a vote', () => {
  assert.equal(comedy.max, 16);
  assert.ok(comedy.audience);
  const g = { ids: ['a', 'b', 'c', 'd'], round: 1, turn: 0 };
  comedy.start(g);
  comedy.advance(g); // intro -> write
  for (const id of g.ids) comedy.submit(g, id, { lines: ['one ' + id, 'two ' + id] });
  assert.equal(g.phase, 'vote');
  const set = g.sets[g.index];
  const voters = g.ids.filter(id => !set.writers.includes(id));
  // The two players who can vote split their votes 1-1.
  comedy.submit(g, voters[0], { pick: 0 });
  // Before the last player vote: the audience piles in, 5 for line 1, 1 for line 0.
  for (let i = 0; i < 5; i++) assert.equal(comedy.cheer(g, 'fan' + i, { pick: 1 }), undefined);
  assert.equal(comedy.cheer(g, 'fan5', { pick: 0 }), undefined);
  assert.ok(comedy.cheer(g, 'fan0', { pick: 0 }), 'one audience vote per face-off');
  const watching = comedy.view(g, 'fan0', true);
  assert.equal(watching.pick, 1);
  assert.equal(watching.canVote, false);
  assert.ok(watching.options.every(o => !o.mine));
  comedy.submit(g, voters[1], { pick: 1 }); // last player vote reveals
  assert.equal(g.phase, 'reveal');
  const [zero, one] = g.options;
  assert.equal(one.crowd, true);
  assert.equal(zero.crowd, false);
  // A 1-1 tie between the players, broken by the audience’s half vote.
  assert.equal(one.won, true);
  assert.equal(one.crowdBonus, .5);
  assert.equal(one.points, 250);
  assert.equal(zero.points, 100);
  assert.ok(comedy.cheer(g, 'late', { pick: 0 }), 'no audience votes after the reveal');
});

test('the pooled audience bonus scales by round, never stacks and vanishes on a split', () => {
  for (const round of [1,2,3]) for (const split of [false,true]) {
    const g = { ids:['a','b','c','d'], round, turn:0 };
    comedy.start(g);
    comedy.advance(g);
    for (const id of g.ids) comedy.submit(g,id,{lines:['one '+id,'two '+id]});
    for (let i=0; i<8; i++) comedy.cheer(g,'fan'+i,{pick:split ? i%2 : 0});
    for (const o of comedy.view(g,null).options) assert.equal(o.cheers, undefined);
    comedy.advance(g);
    const first = g.options[0];
    assert.equal(first.crowd, !split);
    assert.equal(first.points, split ? 0 : 150 * round);
    assert.equal(first.votes, 0);
    assert.equal(g.options.filter(o => o.won).length, split ? 0 : 1);
    if (round === 3) {
      comedy.advance(g);
      assert.equal(g.phase, 'end');
      assert.equal(g.winners.length, split ? 4 : 1);
    }
  }
});
