// The assassin's entrance, as one timeline in seconds. The picked card spins
// up, pretends to be an agent, and then the lights go out.
const LIFT = .45;
const SPIN = [.3, 2.35];
const DARK = 3;
const ENTER = [3.15, 4.75];
const TURN = [4.7, 5];
const SHOTS = [
  { at: 5.4, x: .87, y: .2 }, { at: 5.6, x: .81, y: .8 }, { at: 5.78, x: .47, y: .85 },
  { at: 5.96, x: .62, y: .1 }, { at: 6.3, x: .94, y: .52 }, { at: 6.95, hero: true }
];
const HIT = SHOTS[SHOTS.length - 1].at;
const LOWER = [7.55, 7.85];
const LEAVE = [7.95, 9.2];
const HOME = [8.75, 9.3];
const REVEAL = 9.1;
const END = 10;
const waveStep = 120;
const STAND = .22; // where he stops, across the table
const STEP = .3; // a stride, as a share of his height

const clamp = n => Math.max(0, Math.min(1, n));
const span = (t, [from, to]) => clamp((t - from) / (to - from));
const smooth = p => p * p * (3 - 2 * p);
const out = p => 1 - (1 - p) ** 3;
const mix = (a, b, p) => a + (b - a) * p;
const rad = Math.PI / 180;

// Same scatter on every screen and every frame.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

// Faster and faster, then a dead stop: 0 to 1 across the spin.
function wind(p) {
  const brake = .87, run = q => q ** 3.2 / 3.2, top = brake ** 2.2, tail = 1 - brake;
  const whole = run(brake) + top * tail / 2;
  if (p < brake) return run(p) / whole;
  const q = (p - brake) / tail;
  return (run(brake) + top * tail * (q - q * q / 2)) / whole;
}
const TURNS = 11.5; // ends on the back of the card
const spin = t => 360 * TURNS * wind(span(t, SPIN)) + 360 * out(span(t, [HIT, HIT + .5]));

/* ── Blood ── */

function splat(rand, size, fine = 1) {
  const shape = new Path2D();
  const points = Array.from({ length: 18 }, (_, i) => {
    const r = size * (i % 2 ? .5 + rand() * .18 : .62 + rand() * .62);
    return [Math.cos(i / 18 * 2 * Math.PI) * r, Math.sin(i / 18 * 2 * Math.PI) * r];
  });
  const middle = i => { const [a, b] = [points[i % 18], points[(i + 1) % 18]]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  shape.moveTo(...middle(17));
  points.forEach((p, i) => shape.quadraticCurveTo(...p, ...middle(i)));
  shape.closePath();
  for (let i = 0; i < 44; i++) { // spray, thrown outward
    const a = rand() * 2 * Math.PI, d = size * (1 + rand() ** 1.5 * 2), r = size * fine * (.014 + rand() ** 2 * .07);
    shape.moveTo(Math.cos(a) * d + r * 2, Math.sin(a) * d);
    shape.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * (1.2 + rand() * 1.6), r, a, 0, 2 * Math.PI);
  }
  return shape;
}
function drip(ctx, { x, y, w, length }, grown) {
  const l = length * grown;
  if (l < 1) return;
  ctx.moveTo(x - w * 1.7, y);
  ctx.quadraticCurveTo(x - w * .7, y + Math.min(w * 3, l * .4), x - w * .6, y + l);
  ctx.arc(x, y + l, w, Math.PI * .85, Math.PI * .15, true);
  ctx.quadraticCurveTo(x + w * .7, y + Math.min(w * 3, l * .4), x + w * 1.7, y);
  ctx.closePath();
}

/* ── The assassin: one flat shape, drawn from joints. turn 0 is side-on, 1 faces the room. ── */

function figure(ctx, pose, U, ground, color) {
  const { x, face, turn, gait, stride, aim, raise, kick, time } = pose;
  const X = n => x + n * U * face, Y = n => ground - n * U;
  const limb = (points, widths) => {
    for (let i = 0; i < points.length - 1; i++) {
      ctx.lineWidth = widths[i] * U;
      ctx.beginPath(); ctx.moveTo(...points[i]); ctx.lineTo(...points[i + 1]); ctx.stroke();
    }
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = ctx.strokeStyle = color.body;
  const bob = Math.abs(Math.cos(gait)) * .012 * stride;
  const sway = Math.sin(gait) * stride;

  // The scarf trails behind him and settles when he stands.
  const back = mix(-1, -.75, turn), blow = mix(.36, .32, stride);
  ctx.save();
  ctx.fillStyle = color.scarf;
  ctx.beginPath();
  for (const side of [0, 1]) for (let i = 0; i <= 10; i++) {
    const p = (side ? 10 - i : i) / 10;
    const wave = Math.sin(time * 7 - p * 5) * .028 * p;
    ctx.lineTo(X(back * p * blow - .02 * turn), Y(.845 + bob - p * p * .1 + wave - (side ? .035 + .02 * p : 0)));
  }
  ctx.closePath(); ctx.fill(); ctx.restore();

  // Legs
  for (const side of [-1, 1]) {
    const swing = Math.sin(gait + (side > 0 ? Math.PI : 0)) * stride;
    const lift = Math.max(0, Math.cos(gait + (side > 0 ? Math.PI : 0))) * stride;
    const hip = [side * .048 * turn, .5 + bob];
    const thigh = swing * 27 * rad;
    const shin = thigh - lift * 42 * rad;
    const spread = side * .035 * turn;
    const knee = [hip[0] + Math.sin(thigh) * .24 + spread, hip[1] - Math.cos(thigh) * .24];
    const foot = [knee[0] + Math.sin(shin) * .235 + spread * .5, knee[1] - Math.cos(shin) * .235];
    limb([hip, knee, foot].map(([a, b]) => [X(a), Y(b)]), [.08, .056]);
    ctx.beginPath();
    ctx.ellipse(X(foot[0] + mix(.03, side * .018, turn)), Y(foot[1] - .008), mix(.06, .04, turn) * U, .022 * U, -shin * .6 * face * (1 - turn), 0, 7);
    ctx.fill();
  }

  // Coat: broad shoulders, a pinched waist and a hem that swings
  const sh = mix(.068, .128, turn), waist = mix(.058, .08, turn), hem = mix(.105, .152, turn) + Math.abs(sway) * .035;
  const lag = -.035 * stride + sway * .02, low = .27 + bob;
  ctx.beginPath();
  ctx.moveTo(X(-.03), Y(.86 + bob));
  ctx.quadraticCurveTo(X(-sh), Y(.835 + bob), X(-sh - .008), Y(.76 + bob));
  ctx.quadraticCurveTo(X(-waist - .01), Y(.66), X(-waist), Y(.57 + bob));
  ctx.quadraticCurveTo(X(-hem * .8), Y(.42), X(-hem + lag * 1.6), Y(low - .025));
  ctx.lineTo(X(-.018 + lag), Y(low + .01));
  ctx.lineTo(X(lag * .4), Y(mix(low + .02, .43, turn)));
  ctx.lineTo(X(.022 + lag), Y(low + .01));
  ctx.lineTo(X(hem + lag * .5), Y(low - .015));
  ctx.quadraticCurveTo(X(hem * .8), Y(.42), X(waist), Y(.57 + bob));
  ctx.quadraticCurveTo(X(waist + .01), Y(.66), X(sh + .008), Y(.76 + bob));
  ctx.quadraticCurveTo(X(sh), Y(.835 + bob), X(.03), Y(.86 + bob));
  ctx.closePath(); ctx.fill();

  // Head, turned-up collar and a wide, tipped hat
  const hx = mix(.02, 0, turn), hy = .905 + bob;
  ctx.beginPath(); ctx.ellipse(X(hx), Y(hy), .044 * U, .057 * U, 0, 0, 7); ctx.fill();
  ctx.beginPath(); // nose and chin, side-on only
  ctx.moveTo(X(hx + .03), Y(hy + .022)); ctx.lineTo(X(hx + .03 + .034 * (1 - turn)), Y(hy - .006));
  ctx.lineTo(X(hx + .03), Y(hy - .018)); ctx.lineTo(X(hx + .022 + .016 * (1 - turn)), Y(hy - .046)); ctx.lineTo(X(hx), Y(hy - .06)); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(X(-.066), Y(.83 + bob)); ctx.lineTo(X(-.07 + hx), Y(.905 + bob)); ctx.lineTo(X(-.01 + hx), Y(.853 + bob));
  ctx.lineTo(X(mix(.05, .07, turn) + hx), Y(mix(.88, .905, turn) + bob)); ctx.lineTo(X(.066), Y(.83 + bob)); ctx.fill();
  ctx.save();
  ctx.translate(X(hx + .004), Y(.944 + bob)); ctx.rotate(mix(5, -7, turn) * rad * face);
  ctx.beginPath(); ctx.ellipse(0, 0, mix(.108, .125, turn) * U, .0155 * U, 0, 0, 7); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-.062 * U, 0); ctx.quadraticCurveTo(-.066 * U, -.05 * U, -.045 * U, -.075 * U);
  ctx.quadraticCurveTo(-.012 * U, -.09 * U, 0, -.072 * U); ctx.quadraticCurveTo(.02 * U, -.088 * U, .048 * U, -.07 * U);
  ctx.quadraticCurveTo(.064 * U, -.045 * U, .062 * U, 0); ctx.fill();
  ctx.restore();
  if (color.eyes && turn > .7) {
    ctx.fillStyle = color.eyes; ctx.globalAlpha = (turn - .7) / .3;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(X(side * .008), Y(hy + .008)); ctx.lineTo(X(side * .03), Y(hy + .02)); ctx.lineTo(X(side * .026), Y(hy + .006)); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = color.body;
  }

  // Arms. The gun arm swings from his side up to wherever he is aiming.
  const reach = Math.cos(aim) < 0 ? -1 : 1;
  const arm = (side, angle, bend, length = 1) => {
    const from = [x + side * sh * .86 * U, Y(.79 + bob)];
    const elbow = [from[0] + Math.cos(angle - bend) * .165 * U, from[1] + Math.sin(angle - bend) * .165 * U];
    const hand = [elbow[0] + Math.cos(angle + bend * .4) * .165 * U * length, elbow[1] + Math.sin(angle + bend * .4) * .165 * U * length];
    limb([from, elbow, hand], [.066, .05]);
    return hand;
  };
  const down = Math.PI / 2;
  arm(-reach, down + (sway * 22 * face - reach * -8 * turn) * rad, -.12 * reach);
  const rest = down - sway * 22 * rad * face - reach * 8 * turn * rad;
  let to = aim; if (to < down - Math.PI) to += 2 * Math.PI;
  const angle = mix(rest, to, raise) - kick * .3 * reach;
  const hand = arm(reach, angle, .16 * reach * (1 - raise), 1 - kick * .15);
  if (raise > .02) {
    ctx.save();
    ctx.translate(...hand); ctx.rotate(angle); ctx.scale(1, reach);
    ctx.fillRect(-.02 * U, -.03 * U, .135 * U, .028 * U);
    ctx.fillRect(.1 * U, -.037 * U, .008 * U, .01 * U);
    ctx.beginPath(); ctx.moveTo(-.02 * U, -.01 * U); ctx.lineTo(.022 * U, -.01 * U); ctx.lineTo(.01 * U, .05 * U); ctx.lineTo(-.026 * U, .05 * U); ctx.fill();
    ctx.restore();
  }
  return [hand[0] + Math.cos(angle) * .125 * U + Math.sin(angle) * .016 * U * reach, hand[1] + Math.sin(angle) * .125 * U - Math.cos(angle) * .016 * U * reach];
}

/* ── The scene ── */

/**
 * Plays over the board, which stays mounted underneath. `disguise` is the
 * identity the card pretends to have. `onReveal` runs once, when the rest of
 * the board should turn over, or right away if someone taps to skip.
 * Returns a function that cancels everything.
 */
export function showAssassin({ board, index, word, disguise, names, columns, sfx, onReveal }) {
  const scene = document.getElementById("assassinScene");
  const picked = board.children[index];
  const cell = picked.getBoundingClientRect();
  const table = board.getBoundingClientRect();
  const plane = scene.parentElement;
  const canvas = scene.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!table.width || !table.height || !ctx) return null;

  const W = table.width, H = table.height;
  // Capped, so a 4K TV isn't filling eight million pixels a frame.
  const ratio = Math.min(window.devicePixelRatio || 1, 1600 / W);
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  const U = Math.min(H * .94, W * .62), ground = H * .995;

  const hero = scene.querySelector(".hero-card");
  const inner = scene.querySelector(".card-inner");
  const badge = scene.querySelector(".card-identity");
  const lights = scene.querySelector(".scene-dark");
  hero.style.width = cell.width + "px";
  hero.style.height = cell.height + "px";
  hero.dataset.length = String(word.length);
  scene.querySelectorAll(".card-word").forEach(node => { node.textContent = word; });
  const from = { x: cell.left + cell.width / 2 - table.left, y: cell.top + cell.height / 2 - table.top };
  const spot = { x: W * .62, y: H * .45, scale: Math.min(W * .4 / cell.width, H * .42 / cell.height) };
  const heroAt = t => {
    const p = smooth(span(t, [0, LIFT])) - smooth(span(t, HOME));
    return { x: mix(from.x, spot.x, p), y: mix(from.y, spot.y, p), scale: mix(1, spot.scale, p) };
  };
  let worn;
  function wear(owner) {
    if (worn === owner) return;
    worn = hero.dataset.owner = owner;
    badge.textContent = names[owner];
  }

  const rand = random(index * 97 + word.length);
  const shots = SHOTS.map(shot => {
    const x = shot.hero ? spot.x : shot.x * W, y = shot.hero ? spot.y : shot.y * H;
    const runs = shot.hero ? 9 : 5;
    const size = H * (shot.hero ? .3 : .085 + rand() * .035);
    const drips = Array.from({ length: runs }, (_, i) => ({
      x: x + (i / (runs - 1) - .5) * (shot.hero ? cell.width * spot.scale * .94 : size * (.7 + rand() * .3)), y, w: H * (.004 + rand() * .008),
      length: H * (shot.hero ? .3 : .1) + H * rand() * (shot.hero ? .25 : .5), slow: 1.1 + rand() * 1.8
    }));
    return { ...shot, x, y, drips, shape: splat(rand, size, shot.hero ? .4 : 1),
      aim: Math.atan2(y - (ground - .79 * U), x - STAND * W),
      cracks: Array.from({ length: 9 }, () => [rand() * 7, .012 + rand() * .03]) };
  });
  // After the last shot it comes down from the top of the table too.
  const curtain = Array.from({ length: 34 }, (_, i) => ({ x: (i + rand() * .8) / 34 * W, y: -4, w: H * (.006 + rand() * .011),
    length: H * (.08 + rand() ** 2 * .8), slow: 1 + rand() * 1.2 }));

  const travel = p => mix(1.25, STAND, p); // in from the right, out to the left
  function poseAt(t) {
    const leaving = t >= LEAVE[0];
    const walked = leaving ? mix(STAND, -.32, span(t, LEAVE)) : travel(span(t, ENTER));
    const turn = smooth(span(t, TURN)) - smooth(span(t, [LOWER[0] + .2, LEAVE[0] + .05]));
    const stride = leaving ? smooth(span(t, [LEAVE[0], LEAVE[0] + .15])) : 1 - smooth(span(t, [ENTER[1] - .15, ENTER[1]]));
    // One step per stride of ground covered, so his feet don't slide.
    const gait = (walked - STAND) * W / (STEP * U) * Math.PI;
    let aim = shots[0].aim, kick = 0;
    shots.forEach((shot, i) => {
      const before = shots[i - 1];
      if (before) aim = mix(aim, shot.aim, smooth(span(t, [before.at + .05, Math.min(shot.at - .03, before.at + .4)])));
      if (t >= shot.at) kick = Math.max(kick, 1 - span(t, [shot.at, shot.at + .16]));
    });
    return { x: walked * W, face: -1, turn, gait, stride, aim, kick, time: t,
      raise: smooth(span(t, [TURN[1], TURN[1] + .25])) - smooth(span(t, LOWER)) };
  }

  function paint(t) {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (t < DARK) return;
    const fade = 1 - smooth(span(t, [REVEAL - .3, END - .1]));

    // A low red light behind him, so black on black still reads
    const pose = poseAt(t);
    const glow = span(t, [DARK + .1, DARK + .7]) * (1 - span(t, [LEAVE[0] + .5, LEAVE[1]]));
    const light = ctx.createRadialGradient(pose.x, ground - U * .55, 0, pose.x, ground - U * .55, U * .75);
    light.addColorStop(0, `rgba(196,44,26,${.62 * glow})`); light.addColorStop(.55, `rgba(120,16,14,${.3 * glow})`); light.addColorStop(1, 'rgba(60,4,8,0)');
    ctx.fillStyle = light; ctx.fillRect(0, 0, W, H);

    // Blood stays off the card itself, so its word can always be read.
    if (t >= shots[0].at && fade > 0) {
      const card = heroAt(t), w = cell.width * card.scale / 2, h = cell.height * card.scale / 2;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(card.x - w, card.y - h, w * 2, h * 2); ctx.clip('evenodd');
      const red = ctx.createLinearGradient(0, 0, 0, H);
      red.addColorStop(0, '#a80d16'); red.addColorStop(.5, '#8d0912'); red.addColorStop(1, '#64060c');
      ctx.fillStyle = red;
      for (const shot of shots) if (t >= shot.at) {
        const grow = mix(.25, 1, out(span(t, [shot.at, shot.at + .14])));
        const blot = new Path2D(); blot.addPath(shot.shape, new DOMMatrix([grow, 0, 0, grow, shot.x, shot.y])); ctx.fill(blot);
        ctx.beginPath(); for (const d of shot.drips) drip(ctx, d, out(clamp((t - shot.at - .12) / d.slow / 1.5))); ctx.fill();
      }
      ctx.beginPath(); for (const d of curtain) drip(ctx, d, smooth(clamp((t - HIT - .1) / d.slow / 1.35))); ctx.fill();
      // A wet edge down the left of each run
      ctx.strokeStyle = 'rgba(255,120,104,.4)'; ctx.lineCap = 'round';
      const shine = (d, grown) => { const l = d.length * grown; if (l < d.w * 6) return; ctx.lineWidth = d.w * .3; ctx.beginPath(); ctx.moveTo(d.x - d.w * .3, d.y + l * .55); ctx.lineTo(d.x - d.w * .3, d.y + l); ctx.stroke(); };
      for (const shot of shots) if (t >= shot.at) for (const d of shot.drips) shine(d, out(clamp((t - shot.at - .12) / d.slow / 1.5)));
      for (const d of curtain) shine(d, smooth(clamp((t - HIT - .1) / d.slow / 1.35)));
      ctx.restore();
      for (const shot of shots) if (t >= shot.at && (!shot.hero || t < HIT + .12)) {
        ctx.save(); ctx.globalAlpha = fade; ctx.strokeStyle = ctx.fillStyle = '#050306'; ctx.lineWidth = H * .0025;
        ctx.beginPath(); for (const [a, l] of shot.cracks) { ctx.moveTo(shot.x, shot.y); ctx.lineTo(shot.x + Math.cos(a) * l * H, shot.y + Math.sin(a) * l * H); } ctx.stroke();
        ctx.beginPath(); ctx.arc(shot.x, shot.y, H * .011, 0, 7); ctx.fill(); ctx.restore();
      }
    }

    // The flash lights the table behind him, never his face
    const live = shots.find(shot => t >= shot.at && t < shot.at + .09);
    if (live) { ctx.fillStyle = 'rgba(255,170,90,.26)'; ctx.fillRect(0, 0, W, H); }

    // Him: a warm rim first, then the shadow over it
    if (t < LEAVE[1] + .05) {
      figure(ctx, { ...pose, x: pose.x + U * .006 }, U, ground - U * .004, { body: '#ff8a4a', scarf: '#ff8a4a' });
      const tip = figure(ctx, pose, U, ground, { body: '#07060b', scarf: '#c3141c', eyes: '#ffce67' });
      if (live) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(255,226,150,.85)'; ctx.lineWidth = H * .005;
        ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(live.x, live.y); ctx.stroke();
        ctx.translate(...tip); ctx.rotate(live.aim);
        ctx.fillStyle = '#ffd77a'; ctx.beginPath();
        for (let i = 0; i < 16; i++) { const r = U * (i % 2 ? .022 : i ? .075 : .16); ctx.lineTo(Math.cos(i / 8 * Math.PI) * r, Math.sin(i / 8 * Math.PI) * r); }
        ctx.fill(); ctx.restore();
      }
      for (const shot of shots) if (t > shot.at + .05 && t < shot.at + .8) { // smoke
        const p = span(t, [shot.at + .05, shot.at + .8]);
        ctx.fillStyle = `rgba(220,205,200,${.16 * (1 - p)})`;
        ctx.beginPath(); ctx.arc(tip[0], tip[1] - U * .12 * p, U * (.015 + .05 * p), 0, 7); ctx.fill();
      }
    }
  }

  function render(t) {
    const { x, y, scale } = heroAt(t);
    const turned = spin(t);
    // The back changes identity each time the front hides it.
    if (t >= HIT + .06) wear("assassin");
    else if (t >= SPIN[1] - .2) wear(disguise);
    else wear(["red", "blue", "neutral"][(Math.floor((turned + 90) / 360) + (disguise === "red" ? 1 : 0)) % 3]);
    const hold = Math.sin(clamp((t - SPIN[1]) / .35) * Math.PI) * .09;
    const jolt = t >= HIT && t < HIT + .3 ? Math.sin((t - HIT) * 90) * 6 * (1 - (t - HIT) / .3) : 0;
    hero.style.transform = `translate(${x - cell.width / 2 + jolt}px,${y - cell.height / 2}px) scale(${scale * (1 + hold)}) rotate(${jolt * .4}deg)`;
    inner.style.transform = `rotateY(${turned}deg)`;
    hero.classList.toggle("is-cheering", t >= SPIN[1] && t < DARK);
    // Two flickers, then dark
    const cut = t < DARK ? .5 * span(t, [0, LIFT]) : t < DARK + .07 ? .9 : t < DARK + .14 ? .45 : t < DARK + .2 ? .92 : t < DARK + .27 ? .6 : .88;
    lights.style.opacity = cut * (1 - smooth(span(t, [REVEAL - .4, END - .3])));
    const recent = shots.find(shot => t >= shot.at && t < shot.at + .2);
    const shake = recent ? (1 - (t - recent.at) / .2) * (recent.hero ? 11 : 6) : 0;
    plane.style.transform = shake ? `translate(${Math.sin(t * 170) * shake}px,${Math.cos(t * 210) * shake}px)` : "";
    paint(t);
  }

  const cards = Array.from(board.children);
  cards.forEach((card, i) => {
    const distance = Math.hypot(i % columns - index % columns, Math.floor(i / columns) - Math.floor(index / columns));
    card.style.setProperty("--wave-delay", Math.round(distance * waveStep) + "ms");
  });

  // Every sound comes from the same timeline as the picture.
  const ticks = [];
  for (let t = SPIN[0], half = 0; t < SPIN[1]; t += 1 / 240) {
    const n = Math.floor((spin(t) + 90) / 180);
    if (n > half) { half = n; if (!ticks.length || t - ticks[ticks.length - 1] > .04) ticks.push(t); }
  }
  const steps = [];
  for (let t = ENTER[0], last = null; t < LEAVE[1]; t += 1 / 120) {
    const pose = poseAt(t), n = Math.floor(pose.gait / Math.PI);
    if (last !== null && n !== last && pose.stride > .2) steps.push({ at: t, pan: clamp(pose.x / W) * 1.4 - .7 });
    last = n;
  }
  const stopSound = sfx.playAssassin({ ticks, steps, land: SPIN[1], team: disguise, dark: DARK, cock: TURN[1] + .1,
    shots: shots.map(shot => ({ at: shot.at, pan: shot.x / W * 1.2 - .6, last: !!shot.hero })) });

  scene.hidden = false;
  picked.style.visibility = "hidden";
  document.body.classList.add("assassin-loose");
  let revealed = false, frame, startedAt;
  function reveal() {
    if (revealed) return;
    revealed = true;
    document.body.classList.remove("assassin-loose");
    onReveal();
  }
  function tick(now) {
    if (startedAt === undefined) startedAt = now; // older TV browsers have no ??=
    const t = (now - startedAt) / 1000;
    if (t >= END) return finish();
    render(t);
    if (t >= REVEAL) reveal();
    frame = requestAnimationFrame(tick);
  }
  // Frames stop in a hidden tab; the round must still end.
  const revealTimer = setTimeout(reveal, REVEAL * 1000 + 400);
  const cleanTimer = setTimeout(finish, END * 1000 + 400);
  const waveTimer = setTimeout(() => cards.forEach(card => card.style.removeProperty("--wave-delay")), (END + 2) * 1000);
  const armed = setTimeout(() => {
    scene.addEventListener("pointerdown", skip);
    addEventListener("keydown", skip);
  }, 600);

  function skip() { stopSound?.(); finish(); }
  function hide() {
    cancelAnimationFrame(frame);
    [revealTimer, cleanTimer, armed].forEach(clearTimeout);
    scene.removeEventListener("pointerdown", skip);
    removeEventListener("keydown", skip);
    scene.hidden = true;
    picked.style.visibility = plane.style.transform = "";
    document.body.classList.remove("assassin-loose");
  }
  function finish() { hide(); reveal(); }

  render(0);
  frame = requestAnimationFrame(tick);
  const stop = () => {
    revealed = true;
    hide();
    clearTimeout(waveTimer);
    cards.forEach(card => card.style.removeProperty("--wave-delay"));
    stopSound?.();
  };
  // For stepping through the scene by hand.
  stop.render = t => { cancelAnimationFrame(frame); render(t); };
  return stop;
}
