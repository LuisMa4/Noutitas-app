import { invoke } from "./tauri.js";
import { getOverdueUnnotified, markNotified } from "./notes.js";

const CHECK_INTERVAL_MS = 30_000;

// Replica la lógica de @tauri-apps/plugin-notification (isPermissionGranted /
// requestPermission / sendNotification), que en el fondo usa la Web
// Notification API estándar del webview. Se reimplementa aquí para no
// depender del import ESM del paquete del plugin, que el template vanilla
// (sin bundler) no puede resolver en tiempo de ejecución.
async function isPermissionGranted() {
  if (window.Notification.permission !== "default") {
    return window.Notification.permission === "granted";
  }
  return invoke("plugin:notification|is_permission_granted");
}

async function requestNotificationPermission() {
  return window.Notification.requestPermission();
}

function sendNotification(options) {
  new window.Notification(options.title, options);
}

async function ensurePermission() {
  let granted = await isPermissionGranted();
  if (!granted) {
    const permission = await requestNotificationPermission();
    granted = permission === "granted";
  }
  return granted;
}

function notifyOverdue(notes) {
  if (notes.length === 0) return;
  if (notes.length === 1) {
    sendNotification({ title: "Noutitas", body: notes[0].content });
  } else {
    sendNotification({
      title: "Noutitas",
      body: `Tienes ${notes.length} notas vencidas`,
    });
  }
}

/**
 * Arranca el scheduler: revisa cada 30s si hay notas activas con `dueAt`
 * vencido y sin notificar. Al iniciar, si ya había notas vencidas mientras la
 * app estaba cerrada, dispara un único resumen.
 */
export function startScheduler(getState, onChange) {
  ensurePermission().then((granted) => {
    if (!granted) return;

    const startupOverdue = getOverdueUnnotified(getState());
    if (startupOverdue.length > 0) {
      notifyOverdue(startupOverdue);
      startupOverdue.forEach((n) => markNotified(getState(), n.id));
      onChange();
    }

    setInterval(async () => {
      const state = getState();
      const overdue = getOverdueUnnotified(state);
      if (overdue.length === 0) return;
      const stillGranted = await isPermissionGranted();
      if (stillGranted) {
        overdue.forEach((n) => sendNotification({ title: "Noutitas", body: n.content }));
      }
      overdue.forEach((n) => markNotified(state, n.id));
      onChange();
    }, CHECK_INTERVAL_MS);
  });
}
