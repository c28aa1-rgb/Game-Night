# Writing prompts for family game night

Pick a familiar situation and leave the funniest detail to the players.
Read the setup out loud. Can you think of two funny answers that go in
different directions? For example, a one-star restaurant review by a
toddler could complain about the food touching or the waiter taking
away the crayons. A prompt that already tells the joke is harder to play.

## Research notes

- Jackbox's [Steam description](https://store.steampowered.com/app/351510/Quiplash/)
  presents two sample setups. One asks for an unexpected action. The other
  lets the player finish a phrase. I checked the archived description for
  app 351510 in [the Steam dataset](https://github.com/aaw707/Steam-Games-Visualization/blob/d3e31b63eac2285f3bafb9de2bef7dbd6c599430/steam_description_data.csv).
- For a larger comparison I measured two independent community packs.
  [Zinger's classic deck](https://github.com/clederberg/zinger/blob/e0adfaa37e4586b1430fbd592ce685e5b22b4555/prompts.js)
  had 177 prompts with a median of 42 characters.
  [This custom starter pack](https://github.com/fleetofthemalden/quiplash/blob/87fda182237c4db854ecc447e0c21f059627a94f/prompts/default.json)
  had 60 regular prompts with a median of 39. Those counts describe the
  community writers' choices. Jackbox's public examples are too small a
  sample to infer its full deck distribution.

## Editing the deck

Keep the six piles in `prompts.json` equal in size. The room rotates
through them so each comic writes two different kinds of punchline.
Use four underscores for a blank. Keep prompts under 65 characters,
check that they make sense without the category name, and avoid relying
on a niche reference or on one person in the room being the joke.

Run `npm run test:party` from the repository root. Restart the server
to load new prompts. The browser bundle does not contain the deck.
