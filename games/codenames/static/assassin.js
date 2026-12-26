// The assassin's entrance, as one timeline in seconds. The picked card turns
// over where it lies and pretends to be an agent. His last bullet turns it again.
const FLIP = [.15, .75];     // one honest-looking turn, to the team's color
const SPIN = [1.85, 3.5];    // and on it goes, back to the same color
const DARK = SPIN[1];
const ZOOM = [3.65, 4.7];
const ARRIVE = 5.5;
const AIM = [5.55, 6.1];     // he looks at the card first, then the arm comes up
const SHOTS = [
  // On the card, in halves of its width and height; then where the blood lands
  { at: 6.4, u: -.74, v: -.5, to: [.75, -.62] }, { at: 6.72, u: .7, v: .56, to: [.95, .5] },
  { at: 6.92, u: .76, v: -.52, to: [.35, .95] }, { at: 7.1, u: -.7, v: .6, to: [.4, -1.05] },
  { at: 7.85, u: .06, v: -.72, to: [1.1, -.1], last: true }
];
const HIT = SHOTS[SHOTS.length - 1].at;
const LOWER = [8.5, 8.9];
const waveStep = 120;

/* He is a 3D model, rendered ahead of time in Blender (scripts/codenames-assassin.py)
   so that any TV can play him. Sizes below are in metres of that studio. */
const FPS = 24;
const TALL = 2.08, FLOOR = .05;                    // a frame, and the floor inside it
const WALK = { file: "walk", frames: 24, across: 6, left: .98, wide: 1.6 };
const TAKE_AIM = { file: "aim", frames: 13, across: 5, left: .8, wide: 1.9, raised: 9 };
const CYCLE = 1.05;                                // ground covered by one walk cycle
const PITCHES = [0, 8, 16, 24, 32];                // degrees down, one sheet each
const SHOULDER = 1.44;
const MUZZLES = [[[.91, .256], [.848, .182], [.873, .208], [.898, .238]], [[.91, .314], [.859, .236], [.881, .264], [.901, .296]], [[.902, .371], [.863, .29], [.88, .32], [.895, .353]], [[.885, .428], [.858, .345], [.871, .376], [.881, .409]], [[.86, .481], [.846, .398], [.854, .429], [.859, .463]]];

const clamp = n => Math.max(0, Math.min(1, n));
const span = (t, [from, to]) => clamp((t - from) / (to - from));
const smooth = p => p * p * (3 - 2 * p);
const out = p => 1 - (1 - p) ** 3;
const mix = (a, b, p) => a + (b - a) * p;

const sheets = {};
/** Fetches his pictures while the board is still quiet. Safe to call often. */
export function preloadAssassin() {
  for (const name of [WALK.file, ...PITCHES.map((_, i) => TAKE_AIM.file + i)]) {
    if (sheets[name]) continue;
    const image = sheets[name] = new Image();
    image.onerror = () => delete sheets[name];
    image.src = new URL(`./assassin/${name}.webp?v=1`, import.meta.url).href;
  }
}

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
  const brake = .87, run = q => q ** 2.4 / 2.4, top = brake ** 1.4, tail = 1 - brake;
  const whole = run(brake) + top * tail / 2;
  if (p < brake) return run(p) / whole;
  const q = (p - brake) / tail;
  return (run(brake) + top * tail * (q - q * q / 2)) / whole;
}
const TURNS = 9; // whole turns after the first half, so it ends on its back again
const spin = t => 180 * smooth(span(t, FLIP)) + 360 * TURNS * wind(span(t, SPIN)) + 360 * out(span(t, [HIT, HIT + .6]));

/* ── Blood ── */

/** A burst: a lumpy pool, a few thin arms thrown out of it, and spray beyond. */
function splat(rand, size, fine = 1) {
  const shape = new Path2D(), n = 72, bumps = [2, 3, 5, 8].map(k => [k, rand() * 7, .13 / Math.sqrt(k)]);
  const arms = Array.from({ length: 9 }, () => [rand() * 2 * Math.PI, .04 + rand() * .05, .3 + rand() ** 2 * 1]);
  const points = Array.from({ length: n }, (_, i) => {
    const a = i / n * 2 * Math.PI;
    let r = .58; for (const [k, at, high] of bumps) r += Math.sin(a * k + at) * high;
    for (const [at, wide, long] of arms) { const d = Math.atan2(Math.sin(a - at), Math.cos(a - at)); r += long * Math.exp(-d * d / wide / wide); }
    return [Math.cos(a) * r * size, Math.sin(a) * r * size];
  });
  const middle = i => { const [a, b] = [points[i % n], points[(i + 1) % n]]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  shape.moveTo(...middle(n - 1));
  points.forEach((p, i) => shape.quadraticCurveTo(...p, ...middle(i)));
  shape.closePath();
  for (let i = 0; i < 60; i++) { // spray: half of it follows the arms
    const [at, , long] = arms[i % 9], a = i % 2 ? at + (rand() - .5) * .25 : rand() * 2 * Math.PI;
    const d = size * (i % 2 ? .75 + long + rand() * .8 : .9 + rand() ** 1.5 * 2), r = size * fine * (.01 + rand() ** 3 * .07);
    shape.moveTo(Math.cos(a) * d + r * 2, Math.sin(a) * d);
    shape.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * (1.2 + rand() * 1.8), r, a, 0, 2 * Math.PI);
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

/* ── The scene ── */

/**
 * Plays over the board, which stays mounted underneath. `disguise` is the
 * identity the card pretends to have. `onReveal` runs once, when the rest of
 * the board should turn over.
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
  preloadAssassin();

  const W = table.width, H = table.height;
  // Capped, so a 4K TV isn't filling eight million pixels a frame.
  const ratio = Math.min(window.devicePixelRatio || 1, 1920 / W);
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);

  // The card grows out of its own place, moving only as far as the edge makes it
  const hero = scene.querySelector(".hero-card");
  const inner = scene.querySelector(".card-inner");
  const badge = scene.querySelector(".card-identity");
  const lights = scene.querySelector(".scene-dark");
  hero.style.width = cell.width + "px";
  hero.style.height = cell.height + "px";
  hero.dataset.length = String(word.length);
  scene.querySelectorAll(".card-word").forEach(node => { node.textContent = word; });
  const home = { x: cell.left + cell.width / 2 - table.left, y: cell.top + cell.height / 2 - table.top };
  const big = Math.min(1.9, W * .4 / cell.width, H * .46 / cell.height);
  const half = { w: cell.width * big / 2, h: cell.height * big / 2 }, edge = H * .02;
  const spot = { x: Math.max(half.w + edge, Math.min(W - half.w - edge, home.x)), y: Math.max(half.h + edge, Math.min(H - half.h - edge, home.y)) };

  // He stands on the roomier side of it, close enough to miss nothing
  const M = Math.min(H * 1.03, W * .62) / TALL; // pixels in a metre
  const face = home.x >= W * .45 ? 1 : -1, ground = H;
  const across = (n) => face > 0 ? n : W - n;
  const cardEdge = across(spot.x) - half.w;
  const stand = cardEdge - H * .035 - .87 * M;
  const pitch = Math.atan2(spot.y - (ground - SHOULDER * M), across(spot.x) - stand) * 180 / Math.PI;
  const level = PITCHES.reduce((best, p, i) => Math.abs(p - pitch) < Math.abs(PITCHES[best] - pitch) ? i : best, 0);
  sheets[TAKE_AIM.file + level]?.decode?.().catch(() => {});
  const inFrom = -.75 * M, outTo = W + 1.05 * M;
  const enter = [ARRIVE - Math.min(1.95, Math.max(1.1, (stand - inFrom) / (1.35 * M))), ARRIVE];
  const leave = [LOWER[1], LOWER[1] + Math.min(2.5, (outTo - stand) / (1.75 * M))];
  const HOME = [leave[1] - .35, leave[1] + .25], REVEAL = leave[1], END = leave[1] + .9;

  const cardAt = t => {
    const p = smooth(span(t, ZOOM)) - smooth(span(t, HOME)), scale = mix(1, big, p);
    const live = shots.find(shot => t >= shot.at && t < shot.at + .34);
    const k = live ? (1 - (t - live.at) / .34) ** 2 * (live.last ? 1.7 : 1) : 0;
    const shove = live ? k * Math.cos((t - live.at) * 38) : 0;
    return { x: mix(home.x, spot.x, p) + face * k * H * .012, y: mix(home.y, spot.y, p), scale: scale * (1 - k * .03), shove, live };
  };
  let worn;
  function wear(owner) {
    if (worn === owner) return;
    worn = hero.dataset.owner = owner;
    badge.textContent = names[owner];
  }

  const rand = random(index * 97 + word.length);
  const shots = SHOTS.map(shot => {
    const big = shot.last ? 1.7 : 1, size = H * (.085 + rand() * .03) * big, runs = shot.last ? 8 : 5;
    const land = way => ({ x: Math.max(size, Math.min(W - size, spot.x + face * way * shot.to[0] * (half.w + size * .9))),
      y: Math.max(size * .7, Math.min(H - size, spot.y + way * shot.to[1] * (half.h + size * .75))) });
    const hidden = at => Math.abs(at.x - spot.x) < half.w && Math.abs(at.y - spot.y) < half.h;
    const { x, y } = hidden(land(1)) ? land(-1) : land(1); // no room past the card, so it goes back the other way
    const hx = spot.x + shot.u * half.w, hy = spot.y + shot.v * half.h;
    return { ...shot, x, y, hx, hy, shape: splat(rand, size),
      drips: Array.from({ length: runs }, (_, i) => ({ x: x + (i / (runs - 1) - .5) * size * (.7 + rand() * .3), y,
        w: H * (.004 + rand() * .007), length: H * (.12 + rand() * .5), slow: 1.1 + rand() * 1.8 })),
      // Around the hole itself, in pixels of the full-size card
      wound: splat(rand, half.h * (shot.last ? .26 : .13), .8),
      weep: Array.from({ length: shot.last ? 4 : 2 }, () => ({ x: (rand() - .5) * half.h * .16, y: 0, w: half.h * (.012 + rand() * .014),
        length: half.h * (shot.last ? .1 + rand() * .22 : (1 - shot.v) * (.35 + rand() * .7)), slow: 1 + rand() * 1.4 })),
      cracks: Array.from({ length: shot.last ? 13 : 8 }, () => { const a = rand() * 7, l = half.h * (shot.last ? .2 + rand() * .5 : .1 + rand() * .16); return [a, l, a + (rand() - .5) * .7, l * (.4 + rand() * .3)]; }),
      drops: Array.from({ length: shot.last ? 46 : 24 }, () => { const a = (rand() - .5) * 2.5, v = H * (.5 + rand() * 1.5);
        return { vx: Math.cos(a) * v * face * (rand() < .8 ? 1 : -.5), vy: Math.sin(a) * v - H * .25, r: H * (.0022 + rand() ** 2 * .008), life: .35 + rand() * .4 }; }) };
  });
  // After the last shot it comes down from the top of the table too.
  const curtain = Array.from({ length: 34 }, (_, i) => ({ x: (i + rand() * .8) / 34 * W, y: -4, w: H * (.005 + rand() * .01),
    length: H * (.06 + rand() ** 2 * .7), slow: 1 + rand() * 1.2 }));

  /** Which picture of him to show, and where. Everything assumes he faces right. */
  function poseAt(t) {
    if (t < enter[0] || t > leave[1]) return null;
    const walking = t < ARRIVE || t >= leave[0];
    if (walking) {
      const x = t < ARRIVE ? mix(inFrom, stand, span(t, enter)) : mix(stand, outTo, span(t, leave));
      const cycle = (x - stand) / (CYCLE * M); // tied to the ground he covers, so his feet don't slide
      return { x, cycle, sheet: WALK, name: WALK.file, frame: Math.floor((cycle - Math.floor(cycle)) * WALK.frames) % WALK.frames };
    }
    let frame = Math.round((span(t, AIM) - span(t, LOWER)) * TAKE_AIM.raised);
    const live = shots.find(shot => t >= shot.at && t < shot.at + 3.4 / FPS);
    if (live) frame = TAKE_AIM.raised + 1 + Math.min(2, Math.floor((t - live.at) * FPS * .88));
    return { x: stand, cycle: 0, sheet: TAKE_AIM, name: TAKE_AIM.file + level, frame, live };
  }

  const layer = () => { const c = document.createElement("canvas"); c.width = canvas.width; c.height = canvas.height; return c; };
  const pool = layer(), wet = pool.getContext("2d"), rims = layer(), rim = rims.getContext("2d");
  const ghost = document.createElement("canvas"), dim = ghost.getContext("2d");
  function drawHim(pose) {
    const image = sheets[pose.name], { sheet, frame } = pose;
    if (!image || !image.complete || !image.naturalWidth) return;
    const sw = image.naturalWidth / sheet.across, sh = image.naturalHeight / Math.ceil(sheet.frames / sheet.across);
    const source = [image, frame % sheet.across * sw, Math.floor(frame / sheet.across) * sh, sw, sh];
    const w = sheet.wide * M, h = TALL * M, x = pose.x - sheet.left * M, y = ground - h + FLOOR * M * .5;
    ctx.save();
    if (face < 0) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    // His shadow on the table behind: a small black copy, blurred by blowing it up
    ghost.width = Math.round(sw / 9); ghost.height = Math.round(sh / 9);
    dim.drawImage(...source, 0, 0, ghost.width, ghost.height);
    dim.globalCompositeOperation = "source-in"; dim.fillStyle = "#000"; dim.fillRect(0, 0, ghost.width, ghost.height);
    ctx.globalAlpha = .6; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(ghost, x - M * .16, y + M * .03, w * 1.03, h * 1.03);
    ctx.globalAlpha = 1;
    ctx.drawImage(...source, x, y, w, h);
    ctx.restore();
  }

  function paint(t, card) {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (t < DARK) return;
    const fade = 1 - smooth(span(t, [REVEAL - .2, END - .1]));
    const pose = poseAt(t), live = shots.find(shot => t >= shot.at && t < shot.at + .09);

    // Low light on the table around him, so his dark coat stands off it
    if (pose) {
      const x = across(pose.x), y = ground - M * 1.05;
      const light = ctx.createRadialGradient(x, y, 0, x, y, M * 1.5);
      light.addColorStop(0, "rgba(150,52,34,.42)"); light.addColorStop(.5, "rgba(84,22,22,.24)"); light.addColorStop(1, "rgba(40,6,10,0)");
      ctx.fillStyle = light; ctx.fillRect(0, 0, W, H);
    }

    if (t >= shots[0].at && fade > 0) {
      const w = cell.width * card.scale / 2, h = cell.height * card.scale / 2;
      // On the table: thrown past the card, then running down. Drawn flat on its
      // own layer, then lit from the upper left so it sits up wet.
      const landed = shot => t - shot.at - .09;
      wet.setTransform(1, 0, 0, 1, 0, 0); wet.globalCompositeOperation = "source-over"; wet.clearRect(0, 0, pool.width, pool.height);
      wet.setTransform(pool.width / W, 0, 0, pool.height / H, 0, 0); wet.fillStyle = "#8f0a13";
      for (const shot of shots) if (landed(shot) > 0) {
        const grow = mix(.25, 1, out(clamp(landed(shot) / .14)));
        wet.save(); wet.translate(shot.x, shot.y); wet.scale(grow, grow); wet.fill(shot.shape); wet.restore();
        wet.beginPath(); for (const d of shot.drips) drip(wet, d, out(clamp((landed(shot) - .1) / d.slow / 1.5))); wet.fill();
      }
      wet.beginPath(); for (const d of curtain) drip(wet, d, smooth(clamp((t - HIT - .1) / d.slow / 1.35))); wet.fill();
      // Kept off the card so its word can be read
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(card.x - w, card.y - h, w * 2, h * 2); ctx.clip("evenodd");
      const lip = H * .0032;
      for (const [color, shift] of [["#ff8d7c", -1], ["#2b0206", 1]]) { // a bright rim one side, a dark one the other
        rim.globalCompositeOperation = "source-over"; rim.clearRect(0, 0, rims.width, rims.height); rim.drawImage(pool, 0, 0);
        rim.globalCompositeOperation = "destination-out"; rim.drawImage(pool, -shift * lip * pool.width / W, -shift * lip * 1.3 * pool.height / H);
        rim.globalCompositeOperation = "source-in"; rim.fillStyle = color; rim.fillRect(0, 0, rims.width, rims.height);
        wet.setTransform(1, 0, 0, 1, 0, 0); wet.globalCompositeOperation = "source-atop"; wet.globalAlpha = shift < 0 ? .55 : .8;
        wet.drawImage(rims, 0, 0); wet.globalAlpha = 1;
      }
      ctx.drawImage(pool, 0, 0, W, H);
      ctx.restore();

      // On the card: holes, cracks and what comes out of them, moving with it
      ctx.save();
      ctx.globalAlpha = 1 - smooth(span(t, [HOME[0], HOME[1]]));
      ctx.translate(card.x, card.y); ctx.scale(card.scale / big * -Math.cos(spin(t) * Math.PI / 180), card.scale / big); // the holes turn with it
      ctx.beginPath(); ctx.rect(-half.w, -half.h, half.w * 2, half.h * 2); ctx.clip();
      for (const shot of shots) if (t >= shot.at) {
        const age = t - shot.at;
        ctx.save(); ctx.translate(shot.u * half.w, shot.v * half.h);
        ctx.fillStyle = "#9c0b14"; const grow = out(clamp(age / .12)); ctx.save(); ctx.scale(grow, grow); ctx.fill(shot.wound); ctx.restore();
        ctx.beginPath(); for (const d of shot.weep) drip(ctx, d, out(clamp((age - .1) / d.slow / 1.6))); ctx.fill();
        for (const [color, shift] of [["#ffd9a066", half.h * .008], ["#020104", 0]]) {
          ctx.strokeStyle = color; ctx.lineWidth = half.h * (shot.last ? .018 : .012);
          ctx.beginPath(); for (const [a, l, b, k] of shot.cracks) { ctx.moveTo(shift, shift); ctx.lineTo(Math.cos(a) * k + shift, Math.sin(a) * k + shift); ctx.lineTo(Math.cos(b) * l + shift, Math.sin(b) * l + shift); } ctx.stroke();
        }
        const r = half.h * (shot.last ? .075 : .05);
        ctx.fillStyle = "#c89a62"; ctx.beginPath(); ctx.arc(0, 0, r * 1.22, 0, 7); ctx.fill();
        ctx.fillStyle = "#020104"; ctx.beginPath(); ctx.arc(-r * .08, -r * .08, r, 0, 7); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // The flash lights the table behind him
    if (live) { ctx.fillStyle = "rgba(255,170,90,.24)"; ctx.fillRect(0, 0, W, H); }
    if (pose) drawHim(pose);

    // In the air: drops off the card
    for (const shot of shots) { const age = t - shot.at; if (age < 0 || age > .8) continue;
      ctx.fillStyle = "#b80f19";
      for (const d of shot.drops) if (age < d.life) {
        const x = shot.hx + d.vx * age, y = shot.hy + d.vy * age + H * 1.5 * age * age, a = Math.atan2(d.vy + H * 3 * age, d.vx);
        ctx.beginPath(); ctx.ellipse(x, y, d.r * 2.1, d.r, a, 0, 7); ctx.fill();
      }
    }
    if (!pose || pose.sheet !== TAKE_AIM) return;

    const [mx, my] = MUZZLES[level][Math.max(0, pose.frame - TAKE_AIM.raised)];
    const tip = [across(pose.x + (mx * TAKE_AIM.wide - TAKE_AIM.left) * M), ground + FLOOR * M * .5 - (1 - my) * TALL * M];
    if (live) {
      const to = Math.atan2(live.hy - tip[1], live.hx - tip[0]), far = Math.hypot(live.hy - tip[1], live.hx - tip[0]);
      ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.translate(...tip);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, M * .62);
      glow.addColorStop(0, "rgba(255,214,140,.95)"); glow.addColorStop(.16, "rgba(255,150,60,.55)"); glow.addColorStop(1, "rgba(255,90,20,0)");
      ctx.fillStyle = glow; ctx.fillRect(-M, -M, M * 2, M * 2);
      ctx.rotate(to);
      const trail = ctx.createLinearGradient(0, 0, far, 0); trail.addColorStop(0, "rgba(255,226,150,.15)"); trail.addColorStop(1, "rgba(255,236,190,.95)");
      ctx.fillStyle = trail; ctx.beginPath(); ctx.moveTo(0, -M * .002); ctx.lineTo(far, -M * .007); ctx.lineTo(far, M * .007); ctx.lineTo(0, M * .002); ctx.fill();
      // One long tongue of fire and a few short ones
      for (const [a, l, w] of [[0, .36, .05], [.5, .17, .03], [-.55, .19, .03], [1.25, .1, .022], [-1.3, .11, .022]]) {
        ctx.save(); ctx.rotate(a); const fire = ctx.createLinearGradient(0, 0, l * M, 0); fire.addColorStop(0, "#fff6d8"); fire.addColorStop(.35, "#ffc65c"); fire.addColorStop(1, "rgba(255,90,20,0)");
        ctx.fillStyle = fire; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(l * M * .3, -w * M, l * M, 0); ctx.quadraticCurveTo(l * M * .3, w * M, 0, 0); ctx.fill(); ctx.restore();
      }
      ctx.restore();
    }
    for (const shot of shots) if (t > shot.at + .06 && t < shot.at + 1) { // smoke
      const p = span(t, [shot.at + .06, shot.at + 1]);
      for (let i = 0; i < 3; i++) {
        const x = tip[0] + face * M * (.05 + i * .05) * (1 + p), y = tip[1] - M * (.05 + .22 * p) * (.6 + i * .3), r = M * (.03 + .1 * p);
        const puff = ctx.createRadialGradient(x, y, 0, x, y, r); puff.addColorStop(0, `rgba(214,204,204,${.2 * (1 - p)})`); puff.addColorStop(1, "rgba(214,204,204,0)");
        ctx.fillStyle = puff; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  }

  function render(t) {
    const card = cardAt(t), turned = spin(t);
    // The back changes identity each time the front hides it.
    const lap = Math.floor((turned + 90) / 360);
    wear(lap > TURNS ? "assassin" : lap <= 0 || lap === TURNS ? disguise : ["red", "blue", "neutral"][(lap + (disguise === "red" ? 0 : 1)) % 3]);
    const hop = Math.sin(span(t, FLIP) * Math.PI) * .1 + smooth(span(t, [SPIN[0], SPIN[0] + .5])) * (1 - smooth(span(t, [SPIN[1] - .1, SPIN[1] + .15]))) * .14;
    const tilt = card.live ? card.shove * 13 : 0;
    hero.style.transform = `translate(${card.x - cell.width / 2}px,${card.y - cell.height / 2}px) scale(${card.scale * (1 + hop)}) rotate(${card.shove * 1.6}deg)`;
    inner.style.transform = card.live ? `rotateX(${-card.live.v * tilt}deg) rotateY(${turned + card.live.u * tilt}deg)` : `rotateY(${turned}deg)`;
    hero.classList.toggle("is-cheering", t >= FLIP[1] - .1 && t < SPIN[0]);
    // The room dims as it spins, flickers when it lands, then goes dark
    const since = t - DARK;
    const cut = since < 0 ? .22 * span(t, [0, .3]) + .3 * span(t, SPIN) : since < .07 ? .92 : since < .14 ? .4 : since < .21 ? .92 : since < .28 ? .62 : .87;
    lights.style.opacity = cut * (1 - smooth(span(t, [REVEAL - .3, END - .2])));
    const recent = shots.find(shot => t >= shot.at && t < shot.at + .2);
    const shake = recent ? (1 - (t - recent.at) / .2) * (recent.last ? 12 : 6) : 0;
    plane.style.transform = shake ? `translate(${Math.sin(t * 170) * shake}px,${Math.cos(t * 210) * shake}px)` : "";
    paint(t, card);
  }

  const cards = Array.from(board.children);
  cards.forEach((card, i) => {
    const distance = Math.hypot(i % columns - index % columns, Math.floor(i / columns) - Math.floor(index / columns));
    card.style.setProperty("--wave-delay", Math.round(distance * waveStep) + "ms");
  });

  // Every sound comes from the same timeline as the picture.
  const ticks = [];
  for (let t = SPIN[0], last = 0; t < SPIN[1]; t += 1 / 240) {
    const n = Math.floor((spin(t) - 90) / 180);
    if (n > last) { last = n; if (!ticks.length || t - ticks[ticks.length - 1] > .045) ticks.push(t); }
  }
  const steps = [];
  for (let t = enter[0], last = null; t < leave[1]; t += 1 / 120) {
    const pose = poseAt(t), n = Math.floor(pose.cycle * 2 + 1e-6);
    if (last !== null && n !== last) steps.push({ at: t, pan: clamp(across(pose.x) / W) * 1.4 - .7 });
    last = n;
  }
  const pan = x => x / W * 1.2 - .6;
  const stopSound = sfx.playAssassin({ flip: FLIP, team: disguise, ticks, dark: DARK, steps, cock: AIM[0] + .2,
    shots: shots.map(shot => ({ at: shot.at, pan: pan(shot.hx), last: !!shot.last })) });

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

  function hide() {
    cancelAnimationFrame(frame);
    [revealTimer, cleanTimer].forEach(clearTimeout);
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
