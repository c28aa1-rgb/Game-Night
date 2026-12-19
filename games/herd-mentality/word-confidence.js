'use strict';

const fs = require('fs');
const path = require('path');
const englishWords = new Set(require('word-list-json'));
let lexicalConcepts;

// The round matcher only looks up single words. Load WordNet only for
// callers that need to look up a complete phrase.
function loadPhrases() {
  const wordNet = require('wordnet-db');
  const phrases = new Set();
  for (const file of ['index.noun', 'index.verb', 'index.adj', 'index.adv']) {
    const entries = fs.readFileSync(path.join(wordNet.path, file), 'utf8').split(/\r?\n/);
    for (const entry of entries) {
      if (!entry || /^\s/.test(entry)) continue;
      const lemma = entry.slice(0, entry.indexOf(' '));
      if (lemma.includes('_')) phrases.add(lemma.replaceAll('_', ' ').toLocaleLowerCase('en-US'));
    }
  }
  return phrases;
}

function isKnownAnswer(value) {
  if (/^[a-z]+$/.test(value)) return englishWords.has(value);
  lexicalConcepts ??= loadPhrases();
  return lexicalConcepts.has(value);
}

module.exports = { isKnownAnswer };
