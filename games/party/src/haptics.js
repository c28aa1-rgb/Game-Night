// iPhone: Safari ignores navigator.vibrate, but since iOS 18 toggling a
// switch control gives a light tap. Tap rapidly through each shake.
let haptic = null;
function tapHaptic() {
  if (!haptic) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.append(input);
    document.body.append(label);
    haptic = label;
  }
  haptic.click();
}

// `pattern` is Android's list of buzzes and gaps; `taps` are the iPhone's
// tap times in milliseconds.
export function buzz(pattern, taps) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch { /* not supported */ }
  if (/iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) {
    taps.forEach(at => setTimeout(tapHaptic, at));
  }
}
