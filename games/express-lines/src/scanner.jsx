import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

// Pull a room code out of whatever the TV's QR holds: a join link with
// ?room= or ?join=, a short /j/CODE link, or just the code itself.
export function roomFromScan(text) {
  const raw = String(text || '').trim();
  if (/^[A-Za-z]{2,8}$/.test(raw)) return raw.toUpperCase();
  try {
    const url = new URL(raw);
    const param = url.searchParams.get('room') || url.searchParams.get('join');
    if (param && /^[A-Za-z]{2,8}$/.test(param)) return param.toUpperCase();
    const short = url.pathname.match(/\/j\/([A-Za-z]{2,8})\/?$/);
    if (short) return short[1].toUpperCase();
  } catch { /* not a link */ }
  return null;
}

// A full-screen camera view that reads the QR code on the TV. Phones that
// opened this as a home-screen app use it in place of the Camera app, which
// would open the link in the browser instead.
export function Scanner({ onCode, onClose }) {
  const video = useRef(null);
  const [problem, setProblem] = useState(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    let stream = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });

    function tick() {
      if (stopped) return;
      const v = video.current;
      if (v && v.readyState >= 2 && v.videoWidth) {
        const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        context.drawImage(v, 0, 0, canvas.width, canvas.height);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
        if (found?.data) {
          const room = roomFromScan(found.data);
          if (room) { stopped = true; onCode(room); return; }
          setSeen(true);
        }
      }
      frame = requestAnimationFrame(tick);
    }

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play().catch(() => {});
        frame = requestAnimationFrame(tick);
      } catch (error) {
        setProblem(error?.name === 'NotAllowedError'
          ? 'Camera access is off for this app. Allow it in Settings, or type the code from the TV.'
          : 'The camera could not start. Type the code from the TV instead.');
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="ph-scan" role="dialog" aria-label="Scan the QR code on the TV">
      <video ref={video} playsInline muted autoPlay />
      <div className="ph-scan__frame" aria-hidden="true"><i /><i /><i /><i /></div>
      <p className="ph-scan__hint" role="status">
        {problem || (seen ? 'That QR code is not an Express Lines room. Point at the one on the TV.' : 'Point your camera at the QR code on the TV.')}
      </p>
      <button type="button" className="ph-btn" onClick={onClose}>{problem ? 'Type the code' : 'Cancel'}</button>
    </div>
  );
}
