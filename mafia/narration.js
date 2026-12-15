/** TV only. Use local House recordings by default, with optional device voices
 * for groups that want player names spoken. Every line has timed captions. */
window.MafiaNarrator = (() => {
  /**
   * Several interchangeable variants per event, so a full game never repeats
   * itself. {name}, {officer} and {count} are filled in at speak time.
   */
  const LINES = {
    intro: [
      [
        'The House is open. {count} names have been entered in the ledger.',
        'Most of you came here to make a case. A few came here to make a problem disappear.',
        'Keep your counsel. Watch your neighbors. The House is taking notes.',
      ],
      [
        'The lamps are low and the books are closed. {count} people remain at this table.',
        'Somebody here knows how the story ends. They will be lying about it.',
        'The House asks only one thing: make your case before somebody makes theirs for you.',
      ],
    ],

    /** Spoken once, to prove the speakers work and to set the register. */
    sound_check: [
      'Sound check. The House is ready to call the room to order.',
      'The house band is quiet. The House is listening.',
      'Sound check complete. Keep the volume up; the House has a few things to say.',
    ],

    game_start: [
      'Cards are dealt. Keep yours close to the vest.',
      'The ledger is sealed. Do not discuss what the House has shown you.',
      'The House has dealt the room. Some of you have business tonight.',
    ],

    night_begins: [
      'Night falls over the block. Close your eyes.',
      'The lamps go out. No peeking.',
      'Quiet now. The House has night business to conduct.',
    ],

    turn_mafia: [
      'Mafia, the room is yours. Choose carefully.',
      'Mafia, settle tonight\'s business.',
      'Mafia, make your move.',
    ],

    turn_detective: [
      'Detective, read one face.',
      'Detective, choose one player to investigate.',
    ],

    turn_doctor: [
      'Doctor, choose whom to protect.',
      'Doctor, one name gets your cover tonight.',
    ],

    morning_hit: [
      'Morning ledger: {name} did not make it home.',
      '{name} is gone. The coffee is still hot.',
      'The House records one less chair at the table. {name}.',
    ],

    morning_quiet: [
      'Morning. Every chair is filled. For now.',
      'Nobody was taken last night. Somebody is disappointed.',
      'The block is quiet this morning. Do not get comfortable.',
    ],

    discussion_opens: [
      'The floor is open. Accusations permitted. Evidence optional.',
      'Discussion period. Please argue efficiently.',
      'The floor is open. The House will not be participating.',
      'Open forum. Historically, this ends badly for somebody.',
      'Discussion window open. Lying is permitted. Getting caught is not.',
    ],

    spotlight: [
      '{name}. Defend yourself.',
      '{name} has the floor. Twenty seconds.',
      'The room is now looking at {name}.',
      '{name}, account for your night.',
    ],

    vote_opens: [
      'Voting is open. Choose who leaves the table.',
      'Ballots are open. A strict majority sends someone out.',
      'Vote now. The House counts. The House does not care.',
      'Voting period. Please select the person you feel least comfortable with.',
    ],

    vote_early: [
      'Every ballot is in. The House sees no reason to wait.',
      'All hands have voted. Closing the window early. Enthusiasm noted.',
      'Ballots complete ahead of schedule. That is either decisiveness or a plan.',
      'Everyone has voted. Counting now.',
    ],

    vote_closes: [
      'Voting closed. Tally follows.',
      'Ballots sealed. Counting.',
      'Window shut. The numbers are the numbers.',
      'Voting complete. Results are final and non-appealable.',
    ],

    vote_out: [
      'The town has chosen {name}. The door is waiting.',
      '{name}, by majority. Please step away from the table.',
      'Consensus reached. {name}. Escort is not required, but is happening.',
      '{name} has been sent out by vote. The House records the verdict.',
      'Majority found. {name}, take a walk.',
    ],

    vote_none: [
      'No majority. Nobody leaves the table.',
      'Vote inconclusive. Enjoy the extra night.',
      'No consensus. Everyone stays. Statistically, this favours somebody.',
      'The town failed to agree. The House has logged this as, quote, a choice.',
      'Deadlock. No one is ejected. The alarm was, on this occasion, false.',
    ],

    revenge_opens: [
      '{officer} was the Vigilante. One last name is theirs to give.',
      'Vigilante down. {officer}, name someone.',
      '{officer} carried a sidearm and a grudge. One shot remains.',
      '{officer} has one last shot. The House is listening.',
    ],

    revenge_kill: [
      '{officer} names {name}. The House records it.',
      'Parting shot registered. {name}, you are leaving too.',
      'Vigilante protocol executed. {name} follows {officer} out.',
      '{officer} points at {name}. The House complies.',
    ],

    revenge_none: [
      '{officer} named no one. The House closes the book.',
      'No designation given. Filed under, quote, restraint.',
      '{officer} declined to take anyone with them. Noted, and unusual.',
    ],

    win_town: [
      'All Mafia are accounted for. The town survives.',
      'The House closes the ledger. The town has won.',
      'No Mafia remain. You may return to your ordinary lies.',
    ],

    win_mafia: [
      'Town numbers are no longer sufficient. The Mafia own the room.',
      'Parity reached. The Mafia have taken the table.',
      'The House closes the ledger. The Mafia have won.',
    ],
  };

  /**
   * The tag spoken over the reveal flourish, once the body is gone. The
   * narrator naming the role is part of the reveal — the icon alone does not
   * land it.
   */
  const ROLE_TAG = {
    mafia: [
      'Mafia. The town was right, for once.',
      'Mafia confirmed. The House closes the file.',
    ],
    godfather: [
      'Godfather. A clean face and a dirty ledger.',
      'Godfather confirmed. The detective was meant to be fooled.',
    ],
    town: [
      'Town. No private business, just bad luck.',
      'Town member. The House marks the loss.',
    ],
    detective: [
      'That was the Detective. Their notebook is closed.',
      'Detective. Whatever they knew, they took with them.',
    ],
    doctor: [
      'That was the Doctor. There will be no more cover tonight.',
      'Doctor confirmed. The House marks the loss.',
    ],
    vigilante: [
      'That was the Vigilante. The House notes the irony.',
      'Vigilante confirmed. Armed, briefly.',
    ],
  };

  /** Pools already used this session, so nothing repeats while an option remains. */
  const used = new Map();

  function pick(pool, key) {
    if (!pool || !pool.length) return '';
    const seen = used.get(key) || new Set();
    const fresh = pool.filter((line) => !seen.has(line));
    const options = fresh.length ? fresh : pool;
    const line = options[Math.floor(Math.random() * options.length)];
    if (!fresh.length) seen.clear();
    seen.add(line);
    used.set(key, seen);
    return line;
  }

  const fill = (line, vars) => line.replace(/\{(\w+)\}/g, (match, key) => (vars[key] == null ? match : vars[key]));

  // --- Voice ---------------------------------------------------------------

  const speech = window.speechSynthesis || null;
  const VOICE_KEY = 'mafia.voice';

  let voice = null;
  let enabled = true;
  /** Fired as each line starts, so the caption and any cutscene can follow it. */
  let onLine = () => {};
  /** Fired when the narrator starts and stops, so the ambience can duck. */
  let onSpeaking = () => {};

  /**
   * How good a voice is likely to sound.
   *
   * Browsers ship two very different classes of voice under one API. The old
   * built-in formant voices (eSpeak, Microsoft David, Fred) are the ones that
   * sound like a 1998 answering machine; the newer cloud-backed ones — named
   * "Natural", "Online" or "Neural", and reported with localService false —
   * are genuinely good and cost nothing. Ranking rather than hard-coding names
   * means every device gets the best voice it happens to have, and a machine
   * with only the old ones still works.
   */
  function score(v) {
    const name = v.name || '';
    let points = 0;
    if (/natural|neural/i.test(name)) points += 100;
    if (/online/i.test(name)) points += 45;
    if (v.localService === false) points += 30;
    if (/^google/i.test(name)) points += 35;
    // Known-decent local voices, as a floor for offline machines.
    if (/\b(Daniel|Alex|Samantha|Serena|Ryan|Guy|Aria|Jenny|Sonia)\b/i.test(name)) points += 18;
    // Deliberately down-ranked: these are the robotic ones.
    if (/\b(David|Zira|Mark|Hazel|eSpeak|Fred|Albert|Bad News|Bells)\b/i.test(name)) points -= 30;
    if (/en-GB/i.test(v.lang)) points += 12;
    if (/en-US|en-AU|en-IE/i.test(v.lang)) points += 8;
    return points;
  }

  /** Every English voice this device has, best first. */
  function catalogue() {
    if (!speech) return [];
    const all = speech.getVoices() || [];
    const english = all.filter((v) => /^en/i.test(v.lang));
    return (english.length ? english : all).slice().sort((a, b) => score(b) - score(a));
  }

  const HOUSE = 'The House';
  const clips = window.HouseLines || {};
  const recording = new Audio();
  let retryPlayback = null;
  let onBlocked = () => {};
  function setRetry(handler) {
    retryPlayback = handler;
    onBlocked(!!handler);
  }
  function chooseVoice() {
    const saved = localStorage.getItem(VOICE_KEY);
    voice = catalogue().find(v => v.name === saved) || null;
  }
  chooseVoice();
  speech?.addEventListener?.('voiceschanged', chooseVoice);

  // --- The queue -----------------------------------------------------------

  const queue = [];
  let speaking = null;
  let guard = null;
  /**
   * Whether we have told the outside world we are talking.
   *
   * This tracks the whole *run* of lines, not each line: between two queued
   * sentences there is a gap of a few milliseconds, and anything acting on
   * "the narrator has stopped" — the room ambience ducking back up, or the
   * server letting the next phase start — must not fire in that gap.
   */
  let announced = false;

  /** Roughly how long a line takes to read aloud — the fallback clock. */
  const readingTime = (text) => Math.min(9000, 600 + text.length * 62);

  function pump() {
    if (speaking || !queue.length) return;
    const item = queue.shift();
    speaking = item;
    onLine(item.text, item.kind, item.meta);
    // Fired on every line, not just the first: anything waiting on the narrator
    // treats this as a heartbeat, so a long run of lines is not mistaken for a
    // screen that has stopped answering.
    announced = true;
    onSpeaking(true);

    const started = Date.now();
    const duration = readingTime(item.text);
    const finish = () => {
      if (speaking !== item) return;
      clearTimeout(guard);
      speaking = null;
      if (retryPlayback) setRetry(null);
      if (queue.length) return pump();
      announced = false;
      onSpeaking(false);
    };
    // A blocked player or a missing voice can fail immediately. Give the
    // caption its full reading time and ignore late events from a previous run.
    const holdCaption = () => {
      if (speaking !== item) return;
      clearTimeout(guard);
      guard = setTimeout(finish, Math.max(0, duration - (Date.now() - started)));
    };
    if (!enabled) return holdCaption();

    if (item.clip) {
      const stop = () => {
        if (speaking !== item) return;
        recording.onended = recording.onerror = null;
        recording.pause();
        holdCaption();
      };
      function play() {
        clearTimeout(guard);
        recording.src = '/Game-Night/mafia/house/' + item.clip + '.mp3';
        recording.onended = finish;
        recording.onerror = stop;
        guard = setTimeout(stop, duration + 4500);
        recording.play()?.catch(error => {
          if (speaking !== item) return;
          stop();
          if (error.name === 'NotAllowedError') setRetry(play);
        });
      }
      play();
      return;
    }

    if (!speech || !voice) return holdCaption();
    const utterance = new SpeechSynthesisUtterance(item.text);
    utterance.voice = voice;
    utterance.rate = 0.96;
    utterance.pitch = 0.98;
    utterance.onerror = holdCaption;
    utterance.onend = () => Date.now() - started < duration * .35 ? holdCaption() : finish();
    guard = setTimeout(() => {
      if (speaking !== item) return;
      speech.cancel();
      finish();
    }, duration * 1.25 + 1200);
    speech.speak(utterance);
  }

  /**
   * Chrome stops synthesising after about fifteen seconds of continuous
   * speech, and again whenever the tab is throttled. Nudging it while it is
   * meant to be talking is the long-standing workaround.
   */
  if (speech) {
    setInterval(() => {
      if (speech.speaking && !speech.paused) speech.resume();
    }, 5000);
  }

  function textFor(kind, vars) {
    const pool = kind === 'role_tag' ? ROLE_TAG[vars.role] || ROLE_TAG.town : LINES[kind];
    const key = kind === 'role_tag' ? `role_tag:${vars.role}` : kind;
    return fill(pick(pool, key), vars);
  }

  function push(text, kind, meta, clip) {
    if (!text) return '';
    queue.push({ text, kind, meta, clip });
    pump();
    return text;
  }

  function say(kind, vars = {}) {
    if (!voice) {
      const key = kind === 'role_tag' ? 'role_' + vars.role : kind;
      const clip = ['morning_hit', 'vote_out', 'spotlight'].includes(key)
        ? key + '-' + vars.colour
        : pick(Object.keys(clips).filter(id => id.startsWith(key + '-')), 'house:' + key);
      if (clips[clip]) {
        const name = vars.name || vars.officer;
        return push(name ? name + ' · ' + clips[clip] : clips[clip], kind, vars, clip);
      }
    }
    return push(textFor(kind, vars), kind, vars);
  }

  function sayIntro(vars = {}) {
    cancel();
    const key = 'intro';
    const recorded = !voice && clips['intro-0'];
    const sequence = recorded
      ? [0, 1, 2].map(i => clips['intro-' + i])
      : pick(LINES[key], key).map(text => fill(text, vars));
    sequence.forEach((text, index) => {
      push(text, 'intro', { index, total: sequence.length }, recorded && 'intro-' + index);
    });
    return sequence;
  }

  /** Hard stop. For abandoning a game, not for moving between beats. */
  function cancel() {
    queue.length = 0;
    clearTimeout(guard);
    guard = null;
    if (retryPlayback) setRetry(null);
    speaking = null;
    if (announced) {
      announced = false;
      onSpeaking(false);
    }
    recording.onended = recording.onerror = null;
    recording.pause();
    speech?.cancel();
  }

  /** Lines waiting to be spoken, not counting the one in progress. */
  const pending = () => queue.length;

  return {
    say,
    queue: say,
    sayIntro,
    cancel,
    pending,
    get speaking() { return announced; },
    get blocked() { return !!retryPlayback; },
    onBlocked(handler) { onBlocked = handler; },
    resume() {
      const retry = retryPlayback;
      setRetry(null);
      retry?.();
    },
    onLine(handler) { onLine = handler; },
    onSpeaking(handler) { onSpeaking = handler; },

    voices: () => [{ name: HOUSE }, ...catalogue()],
    get voiceName() { return voice?.name || HOUSE; },
    setVoice(name) {
      const found = catalogue().find(v => v.name === name);
      if (name !== HOUSE && !found) return false;
      voice = found || null;
      localStorage.setItem(VOICE_KEY, name);
      return true;
    },

    get enabled() { return enabled; },
    setEnabled(next) {
      enabled = !!next;
      if (!enabled) cancel();
      return enabled;
    },
    get available() { return !!clips['intro-0'] || !!speech; },
  };
})();
