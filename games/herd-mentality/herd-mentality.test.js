'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('./engine');
const questions = require('./questions.json');

function roomWithPlayers(count = 4) {
  const room = Engine.createGameState('HERD');
  room.players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
  }));
  room.hostId = room.players[0].id;
  return room;
}

function answerRound(room, answers) {
  Engine.openAnswering(room);
  answers.forEach((answer, index) => Engine.submitAnswer(room, room.players[index].id, answer));
  Engine.beginReview(room);
  return Engine.scoreRound(room);
}

test('question deck has 120 unique short prompts and cycles without repeats', () => {
  assert.equal(Engine.validateQuestions(questions), true);
  assert.equal(questions.length, 120);
  assert.equal(new Set(questions.map(q => q.text)).size, questions.length);
  for (const { id, text } of questions) {
    assert.match(text, /^[^.!?]+[.?]$/, `${id} should be one direct prompt`);
    assert.ok(text.split(/\s+/).length <= 10, `${id} needs a shorter prompt`);
    assert.ok(text.length <= 50, `${id} should fit comfortably on a phone`);
  }
  const room = roomWithPlayers();
  const selected = new Set();
  for (let index = 0; index < questions.length; index += 1) {
    const question = Engine.chooseQuestion(room, questions, () => 0);
    assert.equal(selected.has(question.id), false);
    selected.add(question.id);
  }
  assert.equal(selected.size, questions.length);
  assert.doesNotThrow(() => Engine.chooseQuestion(room, questions, () => 0));
});

test('adjacent rounds vary topics when the deck allows it', () => {
  const room = roomWithPlayers();
  room.currentQuestion = Engine.chooseQuestion(room, questions, () => 0);
  assert.notEqual(Engine.chooseQuestion(room, questions, () => 0).tags[0], room.currentQuestion.tags[0]);
});

test('safe normalization handles presentation variants without semantic guessing', () => {
  assert.equal(Engine.normalizeAnswer('  The APPLES!! '), 'apple');
  assert.equal(Engine.normalizeAnswer('Berries'), 'berry');
  assert.equal(Engine.normalizeAnswer("Rock ’n’ Roll"), 'rock n roll');
  assert.equal(Engine.normalizeAnswer('Class'), 'class');
  assert.notEqual(Engine.normalizeAnswer('couch'), Engine.normalizeAnswer('sofa'));
});

test('local grouping keeps distinct clean words separate without host review metadata', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  Engine.openAnswering(room);
  ['Apples', 'orange', 'Pear', 'pizza'].forEach((answer, index) => Engine.submitAnswer(room, `p${index + 1}`, answer));
  Engine.beginReview(room);
  assert.equal(Engine.needsHostReview(room), false);
  assert.deepEqual(room.reviewIssues, []);
  assert.equal(room.groups.length, 4);
});

test('local grouping keeps the original spellings of a corrected typo', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  Engine.openAnswering(room);
  ['Apple', 'apples', 'The apple', 'appple'].forEach((answer, index) => Engine.submitAnswer(room, `p${index + 1}`, answer));
  Engine.beginReview(room);
  assert.equal(room.groups.length, 1);
  assert.equal(room.groups[0].canonical, 'apple');
  assert.deepEqual(room.groups[0].answers.map(a => a.rawAnswer), ['Apple', 'apples', 'The apple', 'appple']);
});

test('match requires 4 players and supports a full 12-player room', () => {
  assert.throws(() => Engine.startMatch(roomWithPlayers(3), questions), /needs 4 players/);
  const full = roomWithPlayers(12);
  Engine.startMatch(full, questions, () => 0);
  assert.equal(full.phase, Engine.PHASES.QUESTION_OPEN);
  assert.equal(Object.keys(full.scores).length, 12);
  assert.equal(full.targetScore, 8);
});

test('the unique majority earns cows and the sole odd answer takes the Pink Cow', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  const result = answerRound(room, ['Apple', 'apple', 'The apples', 'Orange']);
  assert.deepEqual(result.awardedPlayerIds, ['p1', 'p2', 'p3']);
  assert.equal(result.oddPlayerId, 'p4');
  assert.equal(room.pinkCowHolderId, 'p4');
  assert.deepEqual(room.scores, { p1: 1, p2: 1, p3: 1, p4: 0 });
  assert.equal(room.phase, Engine.PHASES.REVEAL);
});

test('multiple unique answers do not move the Pink Cow', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  room.pinkCowHolderId = 'p1';
  const result = answerRound(room, ['Apple', 'Apple', 'Orange', 'Pear']);
  assert.deepEqual(result.awardedPlayerIds, ['p1', 'p2']);
  assert.equal(result.oddPlayerId, null);
  assert.equal(room.pinkCowHolderId, 'p1');
});

test('an evenly split top answer awards no cows and does not move the Pink Cow', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  room.pinkCowHolderId = 'p4';
  const result = answerRound(room, ['Apple', 'Apple', 'Pear', 'Pear']);
  assert.equal(result.tied, true);
  assert.deepEqual(result.awardedPlayerIds, []);
  assert.equal(result.oddPlayerId, null);
  assert.equal(room.pinkCowHolderId, 'p4');
  assert.deepEqual(room.scores, { p1: 0, p2: 0, p3: 0, p4: 0 });
});

test('when everyone agrees, everyone earns a cow and nobody takes the Pink Cow', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  const result = answerRound(room, ['Pizza', 'pizza', 'The pizza', 'pizzas']);
  assert.deepEqual(result.awardedPlayerIds, ['p1', 'p2', 'p3', 'p4']);
  assert.equal(result.oddPlayerId, null);
  assert.equal(room.pinkCowHolderId, null);
});

test('revealed groups can be merged and split after automatic scoring', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  Engine.openAnswering(room);
  ['Couch', 'Settee', 'Settees', 'Chair'].forEach((answer, index) => Engine.submitAnswer(room, `p${index + 1}`, answer));
  Engine.beginReview(room);
  assert.equal(room.groups.length, 3);
  const couch = room.groups.find((group) => group.canonical === 'couch');
  const settee = room.groups.find((group) => group.canonical === 'settee');
  Engine.mergeGroups(room, [couch.id, settee.id]);
  assert.equal(room.groups.length, 2);
  assert.equal(room.groups.find((group) => group.id === couch.id).answers.length, 3);
  Engine.scoreRound(room);
  Engine.splitAnswer(room, 'p3');
  assert.equal(room.groups.length, 3);
  assert.equal(room.groups.find((group) => group.answers[0].playerId === 'p3').answers.length, 1);
});

test('a reveal merge recalculates scores while preserving every submitted answer', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  const result = answerRound(room, ['Driving', 'Learning to drive', 'Driving', 'Pizza']);
  assert.deepEqual(result.awardedPlayerIds, ['p1', 'p3']);
  const driving = room.groups.find((group) => group.answers.some((answer) => answer.rawAnswer === 'Driving'));
  const learning = room.groups.find((group) => group.answers.some((answer) => answer.rawAnswer === 'Learning to drive'));
  Engine.mergeGroups(room, [driving.id, learning.id]);
  const rescored = Engine.rescoreRevealedRound(room);
  assert.deepEqual(rescored.awardedPlayerIds.slice().sort(), ['p1', 'p2', 'p3']);
  assert.equal(room.groups.find((group) => group.id === driving.id).answers.map((answer) => answer.rawAnswer).join(', '), 'Driving, Driving, Learning to drive');
  assert.deepEqual(room.scores, { p1: 1, p2: 1, p3: 1, p4: 0 });
});

test('a Pink Cow holder can earn cows but cannot win', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  room.scores = { p1: 7, p2: 0, p3: 0, p4: 0 };
  room.pinkCowHolderId = 'p1';
  answerRound(room, ['Apple', 'Apple', 'Pear', 'Orange']);
  assert.equal(room.scores.p1, 8);
  assert.deepEqual(room.winnerIds, []);
  assert.equal(room.pinkCowHolderId, 'p1');

  Engine.startRound(room, questions, () => 0);
  answerRound(room, ['Apple', 'Apple', 'Apple', 'Pear']);
  assert.equal(room.pinkCowHolderId, 'p4');
  assert.deepEqual(room.winnerIds, ['p1']);
  assert.equal(room.phase, Engine.PHASES.REVEAL);
});

test('players tied at the winning score push the target up until one leads', () => {
  const room = roomWithPlayers();
  Engine.startMatch(room, questions, () => 0);
  room.scores = { p1: 7, p2: 7, p3: 0, p4: 0 };
  answerRound(room, ['Apple', 'Apple', 'Pear', 'Orange']);
  assert.deepEqual(room.winnerIds, []);
  assert.equal(room.targetScore, 9);
  assert.equal(room.phase, Engine.PHASES.REVEAL);

  Engine.startRound(room, questions, () => 0);
  answerRound(room, ['Apple', 'Pear', 'Apple', 'Orange']);
  assert.deepEqual(room.winnerIds, ['p1']);
  assert.equal(room.scores.p1, 9);
  assert.equal(room.phase, Engine.PHASES.REVEAL);
});

test('high-player-count scoring handles 12 answers and a single odd player', () => {
  const room = roomWithPlayers(12);
  Engine.startMatch(room, questions, () => 0);
  const answers = Array.from({ length: 12 }, (_, index) => index === 11 ? 'Pear' : 'Apple');
  const result = answerRound(room, answers);
  assert.equal(result.awardedPlayerIds.length, 11);
  assert.equal(result.oddPlayerId, 'p12');
  assert.equal(room.pinkCowHolderId, 'p12');
});

test('review can close with missing players for host recovery', () => {
  const room = roomWithPlayers(5);
  Engine.startMatch(room, questions, () => 0);
  Engine.openAnswering(room);
  Engine.submitAnswer(room, 'p1', 'Apple');
  Engine.submitAnswer(room, 'p2', 'Apple');
  Engine.submitAnswer(room, 'p3', 'Pear');
  assert.doesNotThrow(() => Engine.beginReview(room));
  const result = Engine.scoreRound(room);
  assert.deepEqual(result.answeredPlayerIds, ['p1', 'p2', 'p3']);
  assert.deepEqual(result.awardedPlayerIds, ['p1', 'p2']);
});

function partition(questionId, answers) {
  const currentQuestion = questions.find(q => q.id === questionId);
  assert.ok(currentQuestion);
  const submissions = new Map(answers.map((text, i) => [i, text]));
  return Engine.buildGroups({ currentQuestion, submissions }).map(group => group.answers.map(a => a.playerId));
}

test('context distinguishes pizza toppings, specific flavors and seasons', () => {
  assert.deepEqual(partition('q005', ['Pepperoni', 'Pepperoni pizza', 'Cheese', 'Cheese and pepperoni']), [[0,1],[2],[3]]);
  assert.deepEqual(partition('q009', ['Pizza', 'Pepperoni pizza', 'Pepperoni']), [[0],[1],[2]]);
  assert.deepEqual(partition('q008', ['Cookies & cream', 'cookies and cream ice cream', 'cookie dough', 'vanilla']), [[0,1],[2],[3]]);
  assert.deepEqual(partition('q087', ['autumn', 'Fall', 'winter', 'summer']), [[0,1],[2],[3]]);
});

test('a typo needs one clear target, independent of submission order', () => {
  assert.deepEqual(partition('q009', ['piza', 'pizza', 'pasta', 'past']), [[0,1],[2],[3]]);
  assert.deepEqual(partition('q009', ['dessert', 'desert', 'desssert', 'desserts']), [[0,2,3],[1]]);
  assert.deepEqual(partition('q009', ['stoe', 'stone', 'store', 'stove']), [[0],[1],[2],[3]]);
  assert.deepEqual(partition('q009', ['store', 'stone', 'stoe', 'stove']), [[0],[1],[2],[3]]);
  assert.deepEqual(partition('q011', ['cat', 'car', 'cats', 'kitten']), [[0,2],[1],[3]]);
});

test('numeric rounds accept written numbers without collapsing different values', () => {
  assert.deepEqual(partition('q094', ['Seven', '7', '07', 'number 7', '8', 'seven or eight']), [[0,1,2,3],[4],[5]]);
  assert.deepEqual(partition('q038', ['two pillows', '2', '1.5', '15', '-2']), [[0,1],[2],[3],[4]]);
  assert.deepEqual(partition('q039', ['6 pm', '6pm', '6am', '7pm']), [[0,1],[2],[3]]);
});

test('preserves distinct emoji, non-English letters and plural exceptions', () => {
  assert.deepEqual(partition('q103', ['😂 face', '😭 face', '😂 face', '❤️']), [[0,2],[1],[3]]);
  assert.deepEqual(partition('q048', ['東京 1', '京都 1', 'Tokyo', '東京 1']), [[0,3],[1],[2]]);
  assert.deepEqual(partition('q021', ['glass', 'glasses', 'cookies', 'cookie']), [[0],[1],[2,3]]);
});

test('local review skips numeric and unanimous rounds and defers mixed answers', () => {
  function needsReview(answers) {
    return Engine.needsSemanticReview(Engine.buildGroups({
      currentQuestion: questions.find(q => q.id === 'q094'),
      submissions: new Map(answers.entries()),
    }));
  }
  assert.equal(needsReview(['two', '2', 'three', '4']), false);
  assert.equal(needsReview(['Couches', 'Couch', 'sofa', 'The sofa']), false);
  assert.equal(needsReview(['tomatoes', 'tomato', 'Tomato', 'a tomato']), false);
  assert.equal(needsReview(['two', '2', 'a pair', '4']), true);
});
