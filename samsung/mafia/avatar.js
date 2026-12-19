/* Colour-coded fedora silhouettes: readable at TV distance, discreet on a phone. */
window.MafiaAvatar = (() => {
  const escapeHtml = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const mix = (a, b, amount) => {
    const hex = (value) => Number.parseInt(value.replace('#', ''), 16);
    const left = hex(a); const right = hex(b);
    const channel = (shift) => Math.round(((left >> shift) & 255) * (1 - amount) + ((right >> shift) & 255) * amount)
      .toString(16).padStart(2, '0');
    return `#${channel(16)}${channel(8)}${channel(0)}`;
  };
  const lighten = (hex, amount) => mix(hex, '#ffffff', amount);
  const darken = (hex, amount) => mix(hex, '#100b09', amount);
  const drain = (hex) => mix(hex, '#82766a', 0.72);

  function svg({ hex = '#8E1B22', size = 64, state = 'alive', idle = false } = {}) {
    const dead = state === 'dead';
    const cloth = dead ? drain(hex) : hex;
    const shadow = darken(cloth, 0.46);
    const ribbon = dead ? '#6d6258' : '#1a1110';
    const tilt = dead ? 'rotate(-9 64 67)' : (idle ? 'rotate(-1.5 64 67)' : '');
    return `<svg class="fedora${dead ? ' is-dead' : ''}${idle ? ' is-idle' : ''}" width="${size}" height="${size}" viewBox="0 0 128 128" aria-hidden="true">
      <g transform="${tilt}">
        <path fill="${shadow}" d="M10 113l6-18 27-12 7-23h28l7 23 27 12 6 18-23 6H33Z"/>
        <path fill="${cloth}" d="M10 113l6-18 30-15 17 39H32Zm108 0-6-18-30-15-17 39h31Z"/>
        <path fill="${ribbon}" d="M36 48h56l-7 28-21 18-21-18Z"/>
        <path fill="#ffdda0" d="m45 61 12 1 1 4-10-1Zm38 0-12 1-1 4 10-1ZM46 78l18 16 18-16-18 38Z"/>
        <path fill="${ribbon}" d="m57 91 7 3 7-3-4 9 2 13-5 5-5-5 2-13Z"/>
        <path fill="${shadow}" d="m28 85 16-11 18 45-24-17 5-6Zm72 0L84 74l-18 45 24-17-5-6Z"/>
        <path fill="${cloth}" d="m29 48 7-28 6-5 22 4 22-4 6 5 7 28 19 5-5 5-56 2-46-5-2-4Z"/>
        <path fill="${lighten(cloth,.44)}" d="M34 31 39 19l24 5 22-5-18 9-18-1-11 13Z"/>
        <path fill="${shadow}" d="M79 29l8-9 4 4 8 24 19 5-32-2Z"/>
        <path fill="${ribbon}" d="M31 39q33 6 66 0l2 9q-30 6-70 0Z"/>
        <path stroke="${lighten(cloth,.45)}" stroke-width="2" fill="none" d="M10 51q52 10 106 2"/>
        ${dead ? '<path d="M36 103 L91 49" stroke="#8E1B22" stroke-width="5" stroke-linecap="round"/>' : ''}
      </g>
    </svg>`;
  }

  function chip(player, { size = 34, showColourName = true, state } = {}) {
    const colour = player.colour || { hex: '#8A9AA2', name: '—' };
    const dead = state === 'dead' || player.alive === false;
    return `<span class="town${dead ? ' is-dead' : ''}">${svg({ hex: colour.hex, size, state: dead ? 'dead' : 'alive' })}<span class="town__text"><span class="town__name">${escapeHtml(player.name)}</span>${showColourName ? `<span class="town__colour">${escapeHtml(colour.name)}</span>` : ''}</span></span>`;
  }

  return { svg, chip, mix, lighten, darken, drain, escapeHtml };
})();
