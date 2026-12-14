// Ribbons follow playback time, so a pause or a seek is deterministic.
// Keep the middle of the TV clear for the timeline.
export function createLights(canvas) {
  const ctx = canvas.getContext('2d');
  let width, height, lastTime, lastLevel, lastPhase;
  const palette = ['#ffa67c', '#ff6f97', '#db5dcd', '#9264fe', '#6345dc'];
  const stars = Array.from({length: 130}, (_, i) => ({
    x: (i * .61803399) % 1, y: (i * i * .46911) % 1, radius: .35 + (i % 7) * .12,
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
    const quiet = ['playing','steal_placing','steal_choosing','steal_verdict'].includes(phase);
    const intensity = quiet ? .44 : phase === 'lobby' ? .58 : 1;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff1e0';
    for (const star of stars) {
      ctx.globalAlpha = intensity * (.28 + .17 * Math.cos(t * .6 + star.y * 30));
      ctx.beginPath();
      ctx.arc(star.x*w, star.y*h, star.radius, 0, Math.PI*2);
      ctx.fill();
    }
    for (let side = 0; side < 2; side++) {
      ctx.save();
      if (side) {
        ctx.translate(w,h);
        ctx.rotate(Math.PI);
      }
      const drift = t * .47 + side * 2.6;
      const glow = ctx.createRadialGradient(.13*w, h, 0, .13*w, h, .67*w);
      glow.addColorStop(0, side ? '#733bc2' : '#ce426f');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.globalAlpha = intensity * (.42 + level * .12);
      ctx.fillRect(0,0,w,h);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 44; i++) {
        const k = i / 43;
        const rise = .09 * Math.sin(drift + 2*k) + .028 * level;
        ctx.beginPath();
        ctx.moveTo(0,h * (.64 + .38*k - rise));
        ctx.bezierCurveTo(.29*w,h*(1.22-.58*k + rise),.43*w,h*(.67+.59*k - rise),.75*w,h*(1.04+.09*k));
        ctx.strokeStyle = palette[side ? 4 - Math.floor(4.99*k) : Math.floor(4.99*k)];
        ctx.lineWidth = Math.max(.65, w / 1500);
        ctx.globalAlpha = intensity * (.13 + .21*(1-k) + .1*level);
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
