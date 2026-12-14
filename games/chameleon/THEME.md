# Chameleon

## Palette and type

The launcher and lobby use the Game Night cover from `/hub/art/chameleon.webp`. A faint ring pattern carries its colors onto the table. Word cards use dark ink on warm paper. Reserve bright green for primary actions, points earned and the revealed word. Each player keeps their own color across turns and roles.

Use Bricolage Grotesque for headings and DM Sans for names, words, scores and controls. The local font files live under `/hub/fonts`. Shared colors and typography live in `public/theme.css`.

## Shared screen

The TV shows a 5×5 grid with permanent coordinates. Keep the grid still as speakers change. The current speaker and next player appear above and below the grid. During the reveal, dim the other cards and highlight the answer. The score strip ranks individuals, shows the round’s gains and wraps to two rows for larger groups.

## Phone

Keep the role and word behind a tap. Hide the card after six seconds, on pause or when the player leaves the screen. A selected vote or guess needs a separate confirmation. Once the vote is locked, hide the selection. The final guess uses fewer columns on small screens and retains the TV coordinates.

## Motion

Use a short stagger when the grid appears and a single lift on the revealed word. With reduced motion enabled, keep the word grid and speaker changes immediate. No game transition depends on a browser animation finishing.
