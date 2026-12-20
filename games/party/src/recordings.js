import { base } from './common';

// Generated from the same deck as the server. Private prompts can be played
// on their owner's phone without sending a list of assignments to the TV.
export const readingFor = prompt => QUIP_RECORDINGS[prompt];
export const clipUrl = name => base + 'hub/party/audio/' + name + '.mp3' +
  (name === 'late-set' ? '' : '?host=heart1');
