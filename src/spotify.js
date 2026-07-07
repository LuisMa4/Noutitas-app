import { invoke, openUrl } from "./tauri.js";

const REDIRECT_URI = "http://127.0.0.1:8888/callback";
const SCOPES =
  "user-read-currently-playing user-read-playback-state user-modify-playback-state";
const SPOTIFY_FILE = "spotify.json";
const POLL_INTERVAL_MS = 5000;

function base64UrlEncode(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function randomString(length) {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return base64UrlEncode(arr.buffer).slice(0, length);
}

async function sha256(input) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
}

async function loadTokens() {
  try {
    const raw = await invoke("read_data_file", { filename: SPOTIFY_FILE });
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.refreshToken ? parsed : null;
  } catch {
    return null;
  }
}

async function saveTokens(tokens) {
  await invoke("write_data_file", {
    filename: SPOTIFY_FILE,
    content: JSON.stringify(tokens, null, 2),
  });
}

export async function isConnected() {
  return !!(await loadTokens());
}

/** Lanza el flujo OAuth Authorization Code + PKCE contra Spotify. */
export async function connect(clientId) {
  const verifier = randomString(64);
  const challenge = base64UrlEncode(await sha256(verifier));
  const state = randomString(16);

  const authUrl = new URL("https://accounts.spotify.com/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("scope", SCOPES);
  authUrl.searchParams.set("state", state);

  // El listener debe arrancar antes de abrir el navegador para no perder el callback.
  const listenPromise = invoke("spotify_auth_listen");
  await openUrl(authUrl.toString());
  const callbackUrl = await listenPromise;

  const query = new URLSearchParams(callbackUrl.split("?")[1] || "");
  if (query.get("state") !== state) {
    throw new Error("El parámetro state no coincide con el esperado");
  }
  const oauthError = query.get("error");
  if (oauthError) throw new Error(`Spotify rechazó la conexión: ${oauthError}`);
  const code = query.get("code");
  if (!code) throw new Error("No se recibió el código de autorización");

  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    }),
  });
  if (!tokenRes.ok) throw new Error("No se pudo intercambiar el código por tokens");
  const data = await tokenRes.json();

  await saveTokens({
    clientId,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  });
}

export async function disconnect() {
  await invoke("write_data_file", {
    filename: SPOTIFY_FILE,
    content: JSON.stringify({}, null, 2),
  });
}

async function refreshAccessToken(tokens) {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
      client_id: tokens.clientId,
    }),
  });
  if (!res.ok) throw new Error("No se pudo refrescar el token de Spotify");
  const data = await res.json();
  const updated = {
    ...tokens,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || tokens.refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  await saveTokens(updated);
  return updated;
}

async function getValidAccessToken() {
  let tokens = await loadTokens();
  if (!tokens) return null;
  if (!tokens.expiresAt || Date.now() > tokens.expiresAt - 30_000) {
    tokens = await refreshAccessToken(tokens);
  }
  return tokens.accessToken;
}

async function spotifyFetch(path, options = {}) {
  const token = await getValidAccessToken();
  if (!token) throw new Error("No conectado a Spotify");
  return fetch(`https://api.spotify.com/v1${path}`, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
  });
}

/** null = nada reproduciendo. { error } = fallo (ej. 403 sin cuenta Premium). */
export async function getCurrentlyPlaying() {
  try {
    const res = await spotifyFetch("/me/player/currently-playing");
    if (res.status === 204 || res.status === 401) return null;
    if (!res.ok) return { error: res.status };
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Devuelve { ok, status }. status 403 típicamente indica cuenta sin Premium. */
async function control(path, method) {
  try {
    const res = await spotifyFetch(path, { method });
    return { ok: res.ok || res.status === 204, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export const next = () => control("/me/player/next", "POST");
export const previous = () => control("/me/player/previous", "POST");
export const play = () => control("/me/player/play", "PUT");
export const pause = () => control("/me/player/pause", "PUT");

/** Sondea la reproducción actual cada 5s, solo mientras el documento esté visible. */
export function startPolling(onUpdate) {
  let stopped = false;
  async function tick() {
    if (stopped) return;
    if (document.visibilityState === "visible" && (await isConnected())) {
      const data = await getCurrentlyPlaying();
      onUpdate(data);
    }
  }
  const interval = setInterval(tick, POLL_INTERVAL_MS);
  tick();
  return () => {
    stopped = true;
    clearInterval(interval);
  };
}
