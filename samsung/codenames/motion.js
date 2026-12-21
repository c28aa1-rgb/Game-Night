// The entire deal uses the real board. Moving each root leaves its inner
// transform free to turn the paper over independently during the flight.
const easeOut = "cubic-bezier(.19,.8,.23,1)";
const easeInOut = "cubic-bezier(.62,.02,.36,1)";
const riffleStart = 480;
const riffleStep = 16;
const squareAt = 1120;
const firstThrow = 1230;
const throwStep = 32;
const flight = 470;

export function deal(board, nodes, columns, sfx, onComplete) {
  const table = board.getBoundingClientRect();
  if (!table.width || !table.height || !board.animate) return;

  const cells = nodes.map(({ root }) => root.getBoundingClientRect());
  const animations = [];
  const beats = [];
  const last = nodes.length - 1;
  let lastFlight;
  board.classList.add("is-dealing");

  nodes.forEach(({ root }, i) => {
    const cell = cells[i];
    const row = Math.floor(i / columns);
    const col = i % columns;
    // Sweep back across alternate rows so consecutive throws are neighbours.
    const order = row * columns + (row % 2 ? columns - 1 - col : col);
    const side = order % 2 ? 1 : -1;
    const depth = (last - order) / last;
    const riffle = riffleStart + (last - order) * riffleStep;
    const launch = firstThrow + order * throwStep;
    const end = launch + flight;
    const x = table.left + table.width / 2 - cell.left - cell.width / 2;
    const y = table.top + table.height / 2 - cell.top - cell.height / 2;
    const lift = Math.min(16, cell.height * .12) * depth;
    const spread = cell.width * side * (.78 + depth * .22);
    const arc = Math.min(cell.height * .45, 64);
    const lean = side * (4 + depth * 8);
    const pose = (dx, dy, angle, scale) =>
      `translate(${dx}px,${dy}px) rotate(${angle}deg) scale(${scale})`;
    const frame = (time, transform, easing = easeOut) => ({ offset: time / end, transform, easing });
    const split = pose(x + spread, y - lift * 2, lean, 1.14);
    const stack = pose(x, y - lift, 0, 1.14);

    root.style.zIndex = String(last - order + 1);
    const travel = root.animate([
      { ...frame(0, pose(x, y + arc, -7, .86)), opacity: 0 },
      { ...frame(155, stack, easeInOut), opacity: 1 },
      frame(440, split),
      frame(riffle, split, easeInOut),
      frame(riffle + 190, pose(x + .16 * spread, y - lift, side * 3, 1.14)),
      frame(squareAt, stack),
      frame(launch, stack, "cubic-bezier(.35,.02,.52,.87)"),
      frame(launch + flight * .54, pose(x * .34, y * .34 - arc, -lean * .68, 1.09)),
      frame(end - 65, pose(0, 2, 0, .99)),
      frame(end, pose(0, 0, 0, 1))
    ], { duration: end, fill: "backwards" });
    const turn = root.querySelector(".card-inner").animate(
      [{ transform: "rotateY(180deg)" }, { transform: "rotateY(0deg)" }],
      { delay: launch + 45, duration: flight - 100, easing: easeInOut, fill: "backwards" }
    );
    if (order === last) lastFlight = travel;
    animations.push(travel, turn);
    beats.push({ riffle, side, land: end - 65, pan: (col / (columns - 1) - .5) * 1.4 });
  });

  const stopSound = sfx.playShuffle(beats, squareAt);
  lastFlight.onfinish = onComplete;
  return () => {
    lastFlight.onfinish = null;
    animations.forEach(animation => animation.cancel());
    nodes.forEach(({ root }) => root.style.removeProperty("z-index"));
    board.classList.remove("is-dealing");
    stopSound?.();
  };
}

// One timeline for the stamp impact, exit and subsequent card wave.
export const assassinDuration = 3100;
const waveStep = 120;
const stampAt = assassinDuration * .36;

// The dossier takes off from the chosen card and folds back onto it. The
// board stays mounted and its controls stay usable throughout the sequence.
export function showAssassin(board, index, word, columns, sfx) {
  const scene = document.getElementById("assassinScene");
  const origin = board.children[index].getBoundingClientRect();
  const table = board.getBoundingClientRect();
  if (!table.width || !table.height) return;
  const dx = origin.left + origin.width / 2 - table.left - table.width / 2;
  const dy = origin.top + origin.height / 2 - table.top - table.height / 2;
  scene.style.setProperty("--case-time", assassinDuration + "ms");
  scene.style.setProperty("--stamp-delay", (stampAt - 150) + "ms");
  scene.style.setProperty("--from-x", dx + "px");
  scene.style.setProperty("--from-y", dy + "px");
  scene.style.setProperty("--lean", dx > 0 ? "8deg" : "-8deg");
  scene.querySelector(".case-word").textContent = word;
  scene.querySelector(".case-number").textContent = String(index + 1).padStart(2, "0");
  scene.hidden = false;

  const cards = Array.from(board.children);
  let lastDelay = 0;
  cards.forEach((card, i) => {
    const distance = Math.hypot(i % columns - index % columns,
      Math.floor(i / columns) - Math.floor(index / columns));
    const delay = Math.round(distance * waveStep);
    lastDelay = Math.max(lastDelay, delay);
    card.style.setProperty("--wave-delay", delay + "ms");
  });
  const stopSound = sfx.playAssassin(dx / table.width, stampAt / 1000);
  // Keep the stagger until the last 480ms flip has finished.
  const cleanup = setTimeout(() => stop(), assassinDuration + lastDelay + 600);
  function stop() {
    clearTimeout(cleanup);
    scene.hidden = true;
    cards.forEach(card => card.style.removeProperty("--wave-delay"));
    stopSound?.();
  }
  return stop;
}
