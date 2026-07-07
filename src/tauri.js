/**
 * Puente hacia la API de Tauri sin depender de un bundler.
 *
 * El template vanilla no tiene paso de build para el frontend, así que los
 * imports "desnudos" de paquetes npm (ej. `@tauri-apps/api/core`) no se
 * resuelven en el navegador. `withGlobalTauri: true` en tauri.conf.json sí
 * inyecta el core de la API como `window.__TAURI__`, pero los paquetes de
 * plugins (notification, autostart, opener) no forman parte de ese global,
 * así que sus comandos se invocan aquí directamente por su nombre de plugin.
 */
const T = window.__TAURI__;

export const invoke = T.core.invoke;
export const listen = T.event.listen;
export const getCurrentWindow = T.window.getCurrentWindow;
export const PhysicalPosition = T.dpi.PhysicalPosition;
export const PhysicalSize = T.dpi.PhysicalSize;

export async function openUrl(url) {
  await invoke("plugin:opener|open_url", { url: url.toString(), with: undefined });
}

export async function enableAutostart() {
  await invoke("plugin:autostart|enable");
}

export async function disableAutostart() {
  await invoke("plugin:autostart|disable");
}

export async function isAutostartEnabled() {
  return invoke("plugin:autostart|is_enabled");
}
