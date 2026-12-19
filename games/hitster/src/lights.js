// Ribbons follow playback time, so a pause or a seek is deterministic.
// Keep the middle of the TV clear for the timeline.
export function createLights(canvas) {
  const ctx = canvas.getContext('2d');
  let width, height, lastTime, lastLevel, lastPhase;
  const palette = ['#ffd04b', '#ff9b18', '#ff5a10', '#ff3512', '#c71b0d'];
  const stars = Array.from({length: 130}, (_, i) => ({
    x: (i * .61803399) % 1, y: (i * i * .46911) % 1, radius: .45 + (i % 7) * .17,
  }));
  return (t, level, phase) => {
    if (!ctx) return;
    const scale = Math.min(window.devicePixelRatio, 1600 / innerWidth, 1080 / innerHeight);
    const w = Math.round(innerWidth * scale), h = Math.round(innerHeight * scale);
    if (w === width && h === height && lastTime === t && lastLevel === level && lastPhase === phase) return;
    if (w !== width || h !== height) {
      width = canvas.width = w;
      height = canvas.height = h;
    }
    lastTime = t;
    lastLevel = level;
    lastPhase = phase;
    const onStage = phase === 'playing' || phase === 'steal_placing';
    const intensity = onStage || phase === 'game_over' ? .94 : phase === 'lobby' ? .64 : .79;
    const kick = (onStage ? 1 : .64) * level;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff1e0';
    for (const star of stars) {
      ctx.globalAlpha = intensity * (.28 + .17 * Math.cos(t * .6 + star.y * 30));
      ctx.beginPath();
      ctx.arc(star.x*w + 8*Math.sin(t*.22 + star.y*12), star.y*h + 6*Math.cos(t*.28 + star.x*11), star.radius, 0, Math.PI*2);
      ctx.fill();
    }
    for (let side = 0; side < 2; side++) {
      ctx.save();
      if (side) {
        ctx.translate(w,h);
        ctx.rotate(Math.PI);
      }
      const drift = t * .63 + side * 2.6;
      const origin = w*(.1 + .055*Math.sin(drift*.6));
      const glow = ctx.createRadialGradient(origin, h, 0, origin, h, .51*w);
      glow.addColorStop(0, side ? '#c02e06' : '#d74805');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.globalAlpha = intensity * .58;
      ctx.fillRect(0,0,w,h);
      // Small amber flecks float out from the grooves at the edge of the stage.
      ctx.fillStyle = '#ffd573';
      for (let i = 0; i < 38; i++) {
        const life = (i*.618 + t*(.045 + (i%4)*.012)) % 1;
        const x = (.015 + .43*((i*.347)%1) + .016*Math.sin(drift+i)) * w;
        const y = h*(1.02 - life*(.53-x/w) - kick*.038);
        const r = 1 + (i%5)*.48;
        ctx.globalAlpha = intensity * Math.sin(life*Math.PI) * .68;
        ctx.beginPath();
        ctx.ellipse(x,y,r,r*1.6,.5,0,Math.PI*2);
        ctx.fill();
      }
      // The beat bends the grooves without changing their brightness.
      // Normal compositing keeps overlapping strokes from flaring white.
      for (let i = 0; i < 36; i++) {
        const k = i / 35;
        const ripple = Math.sin(drift * 2 + k * 5);
        const rise = .09 * Math.sin(drift + 2*k) + kick * (.135 - .08*k);
        ctx.beginPath();
        ctx.moveTo(0,h * (.63 + .41*k - rise));
        ctx.bezierCurveTo(.21*w,h*(1.14-.5*k + rise),.34*w,h*(.72+.54*k - rise),.56*w,h*(.955+.105*k + .052*ripple));
        ctx.bezierCurveTo(.68*w,h*(1.09-.13*k - .095*kick),.79*w,h*(.94+.23*k),w,h*1.12);
        ctx.strokeStyle = palette[Math.floor(4.99*k)];
        ctx.lineWidth = Math.max(1.15, w / 1000) * (i % 9 === 0 ? 1.8 : 1);
        ctx.globalAlpha = intensity * (.23 + .27*(1-k));
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  };
}

// Spotify exposes position only. An optional local analyser follows bass
// transients in the room. The input is never routed to speakers or stored.
export function roomPulse(button, onError) {
  let context, stream, analyser, spectrum, baseline = 0, envelope = 0;
  let generation = 0;
  function stop() {
    generation++;
    stream?.getTracks().forEach(track => track.stop());
    context?.close().catch(() => {});
    context = stream = analyser = null;
    baseline = envelope = 0;
    button.textContent = 'React to mic · Off';
    button.setAttribute('aria-pressed', 'false');
  }
  button.addEventListener('click', async () => {
    if (context) return stop();
    const ticket = ++generation;
    try {
      context = new AudioContext();
      button.textContent = 'Cancel microphone';
      await context.resume();
      if (ticket !== generation) return;
      const input = await navigator.mediaDevices.getUserMedia({audio: true});
      if (ticket !== generation) {
        input.getTracks().forEach(track => track.stop());
        return;
      }
      stream = input;
      stream.getAudioTracks()[0].addEventListener('ended', stop);
      analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = .32;
      context.createMediaStreamSource(stream).connect(analyser);
      spectrum = new Uint8Array(analyser.frequencyBinCount);
      button.textContent = 'React to mic · On';
      button.setAttribute('aria-pressed', 'true');
    } catch {
      if (ticket !== generation) return;
      stop();
      onError('Microphone unavailable. Lights will follow playback.');
    }
  });
  window.addEventListener('pagehide', stop);
  return {
    stop,
    read() {
      if (!analyser) return null;
      analyser.getByteFrequencyData(spectrum);
      const bins = Math.ceil(200 * analyser.fftSize / context.sampleRate);
      let energy = 0;
      for (let i = 1; i <= bins; i++) energy += spectrum[i] / (255 * bins);
      baseline += (energy - baseline) * .06;
      envelope = Math.max(envelope * .83, Math.min(1, (energy - baseline - .025) * 4));
      return envelope;
    },
  };
}
