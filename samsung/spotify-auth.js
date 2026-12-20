/**
 * Spotify OAuth 2.0 with PKCE.
 *
 * Both direct and phone-assisted login exchange the grant on the TV.
 * Only a short-lived pairing ticket and OAuth state travel with the phone.
 */
(function () {
  const STATE = 'hitster.spotify.state';
  const PAIR = 'hitster.spotify.pair';
  let memory;
  const STORE = 'hitster.spotify';
  const VERIFIER = 'hitster.spotify.verifier';
  const RETURN_TO = 'hitster.spotify.returnTo';
  // Bump whenever the requested permissions change. A refresh token cannot
  // gain a new scope, so an older saved session needs one deliberate reconnect.
  const GRANT_VERSION = '2';

  const SCOPES = [
    'streaming',
    'user-read-email',
    'user-read-private',
    'user-modify-playback-state',
    'user-read-playback-state',
    // The TV creates one small private lobby playlist in the signed-in
    // account, then reuses it. Keeping it private avoids filling a player's
    // public profile with game-night plumbing.
    'playlist-modify-private',
  ].join(' ');

  // Keep the registered Spotify callback on Render even when the TV runs on Pages.
  const redirectUri = `${document.documentElement.dataset.backend || location.origin}/callback`;

  function readStore() {
    if (memory) return memory;
    try {
      return JSON.parse(localStorage.getItem(STORE) || 'null');
    } catch {
      return null;
    }
  }

  function writeStore(token) {
    memory = token;
    try { localStorage.setItem(STORE, JSON.stringify(token)); } catch { /* Session only. */ }
  }

  function randomString(length) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  }

  async function challengeFor(verifier) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  async function clientId() {
    const res = await fetch('https://game-night-qnpb.onrender.com/api/config');
    const config = await res.json();
    if (!config.clientId) throw new Error('SPOTIFY_CLIENT_ID is not set on the server. Copy .env.example to .env and add it.');
    return config.clientId;
  }

  async function createProof() {
    const verifier = randomString(96);
    return { verifier, challenge: await challengeFor(verifier) };
  }

  function authorize(id, challenge) {
    const state = randomString(48);
    sessionStorage.setItem(STATE, state);
    const params = new URLSearchParams({
      client_id: id, response_type: 'code', state, redirect_uri: redirectUri,
      code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES,
    });
    location.assign('https://accounts.spotify.com/authorize?' + params);
  }

  async function login(returnTo) {
    const id = await clientId();
    const { verifier, challenge } = await createProof();
    sessionStorage.removeItem(PAIR);
    sessionStorage.setItem(VERIFIER, verifier);
    sessionStorage.setItem(RETURN_TO, returnTo || location.pathname);
    authorize(id, challenge);
  }

  async function post(url, data) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Could not reach the TV.');
    return result;
  }

  async function pairPhone(id, pin) {
    const appId = await clientId();
    const { ticket, challenge } = await post('https://game-night-qnpb.onrender.com/api/spotify/pair', { id, pin });
    sessionStorage.setItem(PAIR, JSON.stringify({ id, ticket }));
    authorize(appId, challenge);
  }

  async function completeLogin() {
    const params = new URLSearchParams(location.search);
    history.replaceState(null, '', location.pathname);
    const expected = sessionStorage.getItem(STATE);
    if (!expected || params.get('state') !== expected) throw new Error('Sign-in expired. Start again from the TV.');
    sessionStorage.removeItem(STATE);
    const code = params.get('code');
    const denied = params.get('error');
    const pair = sessionStorage.getItem(PAIR);
    if (pair) {
      sessionStorage.removeItem(PAIR);
      const result = await post('https://game-night-qnpb.onrender.com/api/spotify/complete', { ...JSON.parse(pair), code: denied ? '' : code || '' });
      if (!result.ok) throw new Error('Sign-in cancelled. You can close this tab.');
      return null;
    }
    if (denied) throw new Error('Spotify sign-in was cancelled.');
    if (!code) throw new Error('Spotify did not return an authorization code.');
    const verifier = sessionStorage.getItem(VERIFIER);
    if (!verifier) throw new Error('This login attempt expired. Start again from the TV screen.');
    sessionStorage.removeItem(VERIFIER);
    await exchange(code, verifier);
    return sessionStorage.getItem(RETURN_TO) || '/Game-Night/samsung/hitster/tv/';
  }

  async function exchange(code, verifier) {
    const id = await clientId();
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: id,
        code_verifier: verifier,
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error_description || data.error || 'Token exchange failed.');

    writeStore({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
      scopeVersion: GRANT_VERSION,
    });
    return data.access_token;
  }

  async function refresh(token) {
    const id = await clientId();
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: token.refreshToken,
        client_id: id,
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error_description || 'Could not refresh the Spotify session.');

    const next = {
      accessToken: data.access_token,
      // Spotify rotates refresh tokens; keep the old one if none comes back.
      refreshToken: data.refresh_token || token.refreshToken,
      expiresAt: Date.now() + data.expires_in * 1000,
      scopeVersion: GRANT_VERSION,
    };
    writeStore(next);
    return next;
  }

  /** A valid access token, refreshed if it is close to expiry. Null if signed out. */
  async function getToken() {
    const token = readStore();
    if (!token) return null;
    if (token.scopeVersion !== GRANT_VERSION) {
      logout();
      return null;
    }
    if (Date.now() < token.expiresAt - 60_000) return token.accessToken;
    if (!token.refreshToken) return null;
    try {
      return (await refresh(token)).accessToken;
    } catch {
      logout();
      return null;
    }
  }

  function logout() {
    memory = null;
    try { localStorage.removeItem(STORE); } catch { /* No persistent storage. */ }
  }

  window.SpotifyAuth = { login, createProof, pairPhone, exchange, completeLogin, getToken, logout, isSignedIn: () => Boolean(readStore()) };
})();
