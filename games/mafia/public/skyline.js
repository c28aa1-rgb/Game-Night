// A fixed skyline for every screen in a room. Only the sky and lights move.
(() => {
  const scene = document.querySelector('.skyline');
  if (!scene) return;
  let seed = 1931;
  const random = limit => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * limit);
  };

  function avenue(level, horizon, height, unit) {
    let blocks = '', lights = '', dim = '';
    for (let x = -50; x < 1650;) {
      const w = unit * (4 + random(6));
      const y = horizon - random(height);
      const roof = random(6);
      const mid = x + Math.floor(w / 2);
      blocks += `M${x} 960V${y}h${w}V960Z`;
      if (roof === 0) {
        blocks += `M${mid - 12} ${y}v-39l14-9 14 9v39h-4v-12h-20v12ZM${mid - 14} ${y-37}h32v3h-32Z`;
      } else if (roof === 1) {
        blocks += `M${x+6} ${y}v-14h8v-15h${w-28}v15h8v14ZM${mid} ${y-28}v-39h2v39Z`;
      } else if (roof === 2) {
        blocks += `M${x+9} ${y}v-20h5v20ZM${x+19} ${y}v-20h5v20Z`;
      }
      if (level > 0) {
        for (let i = x + 6; i < x + w - 8; i += unit) {
          for (let j = y + 9; j < 870; j += unit + 4) {
            const window = `M${i} ${j}h${Math.ceil(unit*.38)}v${Math.ceil(unit*.65)}h-${Math.ceil(unit*.38)}Z`;
            const chance = random(18);
            if (chance === 0) lights += window;
            else if (chance < 7) dim += window;
          }
        }
      }
      x += w + random(8);
    }
    return `<g class="avenue avenue--${level}"><path d="${blocks}"/><path class="windows" opacity=".23" d="${dim}"/><path class="windows lamps" d="${lights}"/></g>`;
  }
  function spire(x, y, scale) {
    return `<g transform="translate(${x} ${y}) scale(${scale})">
      <path fill="#180f1b" d="M-55 650V225h12V121h10V84h6V69h8V43h9V12h7V-55h6V12h7V43h9V69h8v15h6v37h10v104h12v425Z"/>
      <path fill="#803134" d="M-55 650V225h12V121h10V84h6V69h8V43h9V12h8V650Z"/>
      <path fill="none" stroke="#ffbe61" stroke-width="3" d="M0-31V4M-6 18v20M5 18v20M-14 48v17M-8 48v17M-2 48v17M4 48v17M10 48v17M-25 73h49M-30 88h60M-41 126h82"/>
      <path fill="none" stroke="#f0a34e" stroke-width="4" stroke-dasharray="7 5" d="${Array.from({length:9},(_,i)=>'M'+(i*8-32)+' 135v400').join('')}"/>
      <circle cy="-55" r="3" fill="#ff472b" class="lamps"/>
    </g>`;
  }
  const stars = Array.from({length:110}, () => `M${random(1600)} ${random(420)}h${random(3)+1}v2h-2Z`).join('');
  scene.innerHTML = `<svg viewBox="0 0 1600 940" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
    <defs>
      <linearGradient id="dusk" x2="0" y2="1">
        <stop stop-color="#120e1b"/><stop offset=".42" stop-color="#862330"/><stop offset=".74" stop-color="#f85831"/><stop offset="1" stop-color="#a32220"/>
      </linearGradient>
      <linearGradient id="dawn" x2="0" y2="1">
        <stop stop-color="#344464"/><stop offset=".38" stop-color="#b76253"/><stop offset=".68" stop-color="#ffca73"/><stop offset="1" stop-color="#d05337"/>
      </linearGradient>
      <linearGradient id="marigold" x2=".12" y2="1">
        <stop stop-color="#fff2b9"/><stop offset="1" stop-color="#ff943d"/>
      </linearGradient>
      <radialGradient id="haze"><stop stop-color="#ff953f" stop-opacity=".8"/><stop offset="1" stop-color="#ff3e21" stop-opacity="0"/></radialGradient>
      <linearGradient id="beam" x2="0" y2="1"><stop stop-color="#ffdf88" stop-opacity="0"/><stop offset="1" stop-color="#ffd786" stop-opacity=".35"/></linearGradient>
      <pattern id="screenprint" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><circle r="1.25" cx="2" cy="2" fill="#240d20"/></pattern>
    </defs>
    <path fill="url(#dusk)" d="M0 0h1600v940H0z"/>
    <path class="dawn" fill="url(#dawn)" d="M0 0h1600v940H0z"/>
    <path fill="#ffd685" opacity=".62" d="${stars}"/>
    <g class="moon">
      <circle cx="1148" cy="385" r="523" fill="url(#haze)"/>
      <circle cx="1148" cy="385" r="260" fill="url(#marigold)"/>
      <circle cx="1148" cy="385" r="270" fill="none" stroke="#fca357" opacity=".35"/>
    </g>
    <g fill="#6f202a" opacity=".42" class="clouds">
      <path d="M720 256l245-14 16 5 187 4-316 8Zm122 13 205-6-87 8ZM1218 343l125-9 24-9 205 2 38 24-199 1Zm-47 17 392-3-98 12Zm-470 49 310-12 43 8 25 6-398 4Z"/>
    </g>
    <path fill="url(#screenprint)" opacity=".42" d="M0 0h1600v940H0z"/>
    <g fill="url(#beam)">
      <path class="beam one" d="M406 740L62 67l174-64Z"/>
      <path class="beam two" d="M1330 690L1451 -20l180 50Z"/>
    </g>
    ${avenue(0,670,215,8)}
    ${spire(247,355,.97)}${spire(828,389,.82)}${spire(1455,240,1.24)}
    ${avenue(1,765,235,10)}
    ${avenue(2,888,214,15)}
    <path fill="#090811" d="M0 920l380-57 390 57 670-92 160 12v100H0Z"/>
  </svg>`;
})();
