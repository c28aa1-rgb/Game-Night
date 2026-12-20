import { useEffect, useState } from 'react';

// A phone joining the room cannot grant the browser on the TV audio permission.
export function useScreenSound(audio, enabled, setEnabled, preference) {
  const [running, setRunning] = useState(Boolean(audio?.running));
  useEffect(() => {
    const sync = () => setRunning(Boolean(audio?.running));
    const unlock = event => {
      // The sound button handles its own gesture. Unlocking on pointerdown
      // would turn the following click into a mute.
      if (event.target.closest?.('[data-screen-sound]')) return;
      if (enabled && !audio?.running) audio?.unlock();
    };
    sync();
    window.addEventListener('screen-audio-state', sync);
    for (const key of ['pointerdown', 'keydown', 'click']) window.addEventListener(key, unlock);
    return () => {
      window.removeEventListener('screen-audio-state', sync);
      for (const key of ['pointerdown', 'keydown', 'click']) window.removeEventListener(key, unlock);
    };
  }, [audio, enabled]);

  const active = enabled && running;
  function toggle() {
    if (!audio) return;
    const next = !active;
    audio.setEnabled(next);
    setEnabled(next);
    if (preference) localStorage.setItem(preference, next ? 'on' : 'off');
    if (next) audio.unlock().then(() => audio.preview());
  }
  return { active, toggle, label: active ? 'Sound on' : enabled ? 'Enable sound' : 'Sound off' };
}
