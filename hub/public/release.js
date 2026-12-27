(() => {
  const roomServer = document.documentElement.dataset.backend || '';

  async function readRevision(url, timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, {
        cache: 'no-store', credentials: 'omit', keepalive: true, signal: controller.signal,
      });
      if (!response.ok) return null;
      const { revision } = await response.json();
      return /^[a-f0-9]{40}$/.test(revision) ? revision : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Reuse the early health check that wakes Render while the library loads.
  const serverVersion = () => readRevision(roomServer + '/healthz', 65000);
  const firstCheck = serverVersion();

  function setup() {
    const footer = document.querySelector('.release');
    const site = footer.dataset.revision;
    const serverLabel = document.getElementById('server-revision');
    const status = document.getElementById('release-status');
    const button = document.getElementById('check-release');
    const buttonLabel = button.querySelector('span');

    async function check(server = serverVersion()) {
      button.disabled = true;
      buttonLabel.textContent = 'Check again';
      status.dataset.state = 'checking';
      status.textContent = 'Checking versions…';
      serverLabel.textContent = '…';
      // An open tab can still show the previous Pages build after a release.
      const [running, published] = await Promise.all([
        server, roomServer ? readRevision('./version.json?check=' + Date.now(), 8000) : server,
      ]);
      serverLabel.textContent = running ? running.slice(0, 7) : 'Unknown';
      if (site && published && site !== published) {
        status.dataset.state = 'stale';
        status.textContent = 'Site update available';
        buttonLabel.textContent = 'Reload site';
      } else if (!site || !running) {
        status.dataset.state = 'unknown';
        status.textContent = !running ? 'Server version unavailable' : 'Site version unavailable';
      } else if (site !== running) {
        status.dataset.state = 'different';
        status.textContent = 'Versions differ';
      } else {
        status.dataset.state = 'match';
        status.textContent = 'Versions match';
      }
      button.disabled = false;
    }

    button.addEventListener('click', () => {
      if (status.dataset.state === 'stale') location.reload();
      else check();
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted && !button.disabled) check();
    });
    check(firstCheck);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
})();
