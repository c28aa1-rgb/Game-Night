import { useEffect, useRef, useState } from "react";

const preference = "karaoke.effects";

export function notesFor(before, next) {
  if (!before || next.phase === "playing") return [];
  if (next.phase === "score" && before.phase !== "score") return [392, 494, 587, 784, 988];
  if (next.phase === "upnext" && (before.phase !== next.phase || before.current?.id !== next.current?.id)) return [440, 659, 880];
  if (next.queue.length > before.queue.length) return [523, 784];
  if (next.phones > before.phones) return [659];
  return [];
}

// Keep effects separate from the mic graph and silent during performances.
function ring(bus, notes) {
  if (!bus || bus.context.state !== "running") return;
  const ctx = bus.context;
  notes.forEach((hz, index) => {
    const start = ctx.currentTime + index * .09;
    const voice = ctx.createOscillator();
    const gain = ctx.createGain();
    voice.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(.12, start + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .48);
    voice.connect(gain);
    gain.connect(bus);
    voice.start(start);
    voice.stop(start + .5);
  });
}

export default function ShowSounds({ state }) {
  const bus = useRef(null);
  const last = useRef(null);
  const [enabled, setEnabled] = useState(() => localStorage.getItem(preference) !== "off");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    const ctx = new Audio();
    bus.current = ctx.createGain();
    bus.current.connect(ctx.destination);
    ctx.onstatechange = () => setRunning(ctx.state === "running");
    ctx.onstatechange();
    const resume = event => {
      if (ctx.state !== "running" && !event.target.closest?.(".show-sounds")) ctx.resume().catch(() => {});
    };
    window.addEventListener("click", resume);
    window.addEventListener("keydown", resume);
    return () => {
      window.removeEventListener("click", resume);
      window.removeEventListener("keydown", resume);
      ctx.onstatechange = null;
      ctx.close();
    };
  }, []);

  useEffect(() => {
    const output = bus.current;
    if (output) {
      const audible = enabled && state.phase !== "playing";
      output.gain.setTargetAtTime(audible ? 1 : 0, output.context.currentTime, .01);
      if (audible) ring(output, notesFor(last.current, state));
    }
    last.current = state;
  }, [state, enabled]);

  const active = enabled && running;
  function toggle() {
    setEnabled(!active);
    localStorage.setItem(preference, active ? "off" : "on");
    if (!active && bus.current) {
      bus.current.context.resume().then(() => ring(bus.current, [523, 784])).catch(() => {});
    }
  }
  return <button className="btn btn--ghost show-sounds" aria-pressed={active} onClick={toggle}>
    {active ? "Effects on" : enabled ? "Enable effects" : "Effects off"}
  </button>;
}
