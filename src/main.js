import {
  getCurrentWindow,
  listen,
  PhysicalPosition,
  PhysicalSize,
  invoke,
  openUrl,
  enableAutostart,
  disableAutostart,
  isAutostartEnabled,
} from "./tauri.js";

import * as storage from "./storage.js";
import * as notes from "./notes.js";
import * as ui from "./ui.js";
import { startScheduler } from "./scheduler.js";
import * as spotify from "./spotify.js";

const appWindow = getCurrentWindow();

const state = {
  data: storage.defaultData(),
  quickType: "note",
  editingDueId: null,
};

let isCollapsed = false;
let expandedSizeBeforeCollapse = null;

function pad(n) {
  return String(n).padStart(2, "0");
}

function toLocalInputValue(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function commit() {
  ui.renderNotes(notes.getActiveNotes(state.data));
  ui.updateTitlebarCount(notes.getPendingCount(state.data));
  storage.scheduleSave(state.data);
}

function saveSettings() {
  storage.scheduleSave(state.data);
}

/* ---------- Input de la siguiente nota (línea al final de la lista) ---------- */

function wireQuickInput() {
  const input = document.getElementById("quick-input");
  const typeBtn = document.getElementById("btn-type");
  const typeMenu = document.getElementById("type-menu");
  const typeLabels = { note: "N", task: "T", idea: "I" };

  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    let value = input.value;
    let type = state.quickType;
    if (value.startsWith("!")) {
      type = "task";
      value = value.slice(1);
    }
    const note = notes.createNote(state.data, { content: value, type });
    if (note) {
      input.value = "";
      commit();
    }
  });

  typeBtn.addEventListener("click", () => {
    typeMenu.classList.toggle("hidden");
  });

  typeMenu.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.quickType = btn.dataset.type;
      typeBtn.textContent = typeLabels[state.quickType];
      typeMenu.classList.add("hidden");
      input.focus();
    });
  });

  document.addEventListener("click", (e) => {
    if (!typeMenu.classList.contains("hidden") && !e.target.closest(".new-note-row")) {
      typeMenu.classList.add("hidden");
    }
  });
}

/* ---------- Lista de notas: edición y acciones ---------- */

function startEditing(span) {
  span.contentEditable = "true";
  span.focus();
  const range = document.createRange();
  range.selectNodeContents(span);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  function finish() {
    span.contentEditable = "false";
    notes.updateContent(state.data, span.dataset.id, span.textContent);
    span.removeEventListener("blur", finish);
    span.removeEventListener("keydown", onKeydown);
    commit();
  }
  function onKeydown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      span.blur();
    } else if (e.key === "Escape") {
      span.textContent = notes.getActiveNotes(state.data).find((n) => n.id === span.dataset.id)?.content ?? span.textContent;
      span.blur();
    }
  }
  span.addEventListener("blur", finish);
  span.addEventListener("keydown", onKeydown);
}

function openDuePicker(id) {
  state.editingDueId = id;
  const picker = document.getElementById("due-picker");
  const note = state.data.notes.find((n) => n.id === id);
  const input = document.getElementById("due-custom-input");
  input.value = note?.dueAt ? toLocalInputValue(new Date(note.dueAt)) : "";
  picker.classList.remove("hidden");
}

function closeDuePicker() {
  state.editingDueId = null;
  document.getElementById("due-picker").classList.add("hidden");
}

function wireDuePicker() {
  const picker = document.getElementById("due-picker");

  picker.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.editingDueId) return;
      const preset = btn.dataset.preset;
      let due = null;
      const now = new Date();
      if (preset === "1h") {
        due = new Date(now.getTime() + 60 * 60 * 1000);
      } else if (preset === "tonight") {
        due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18, 0, 0);
        if (due <= now) due.setDate(due.getDate() + 1);
      } else if (preset === "tomorrow") {
        due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0);
      } else if (preset === "clear") {
        due = null;
      }
      notes.setDueAt(state.data, state.editingDueId, due ? due.toISOString() : null);
      closeDuePicker();
      commit();
    });
  });

  document.getElementById("due-confirm").addEventListener("click", () => {
    if (!state.editingDueId) return;
    const value = document.getElementById("due-custom-input").value;
    const iso = value ? new Date(value).toISOString() : null;
    notes.setDueAt(state.data, state.editingDueId, iso);
    closeDuePicker();
    commit();
  });

  document.getElementById("due-cancel").addEventListener("click", closeDuePicker);
}

let draggedId = null;

function wireNotesList() {
  const list = document.getElementById("notes-list");

  list.addEventListener("click", (e) => {
    const li = e.target.closest(".note-item");
    if (!li) return;
    const id = li.dataset.id;

    if (e.target.closest(".note-check") || e.target.closest(".act-toggle-done")) {
      notes.toggleDone(state.data, id);
      commit();
    } else if (e.target.closest(".act-time")) {
      openDuePicker(id);
    } else if (e.target.closest(".act-color")) {
      notes.cycleColor(state.data, id);
      commit();
    } else if (e.target.closest(".act-discard")) {
      notes.discardNote(state.data, id);
      commit();
      ui.showToast("Nota descartada");
    }
  });

  list.addEventListener("dblclick", (e) => {
    const span = e.target.closest(".note-content");
    if (span) startEditing(span);
  });

  list.addEventListener("dragstart", (e) => {
    const li = e.target.closest(".note-item");
    if (!li || !e.target.closest(".note-handle")) return;
    draggedId = li.dataset.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", draggedId);
  });

  list.addEventListener("dragover", (e) => {
    const li = e.target.closest(".note-item");
    if (!li || !draggedId || li.dataset.id === draggedId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  });

  list.addEventListener("dragenter", (e) => {
    const li = e.target.closest(".note-item");
    if (li && draggedId && li.dataset.id !== draggedId) {
      li.classList.add("drag-over");
    }
  });

  list.addEventListener("dragleave", (e) => {
    const li = e.target.closest(".note-item");
    if (li) li.classList.remove("drag-over");
  });

  list.addEventListener("drop", (e) => {
    const li = e.target.closest(".note-item");
    list.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
    if (!li || !draggedId || li.dataset.id === draggedId) return;
    e.preventDefault();
    notes.reorderNotes(state.data, draggedId, li.dataset.id);
    draggedId = null;
    commit();
  });

  list.addEventListener("dragend", () => {
    draggedId = null;
    list.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
  });
}

/* ---------- Barra de título / ventana ---------- */

async function toggleCollapse() {
  const appEl = document.getElementById("app");
  const scale = await appWindow.scaleFactor();
  if (!isCollapsed) {
    expandedSizeBeforeCollapse = await appWindow.innerSize();
    // La bandera se fija ANTES de redimensionar: el evento onResized es
    // asíncrono e independiente del await de setSize, así que si se fijara
    // después podría llegar a tiempo de guardar el tamaño colapsado como si
    // fuera el tamaño normal de la ventana.
    isCollapsed = true;
    appEl.classList.add("collapsed");
    const collapsedHeight = Math.round(35 * scale);
    await appWindow.setMinSize(new PhysicalSize(200, collapsedHeight));
    await appWindow.setSize(new PhysicalSize(expandedSizeBeforeCollapse.width, collapsedHeight));
    await appWindow.setResizable(false);
  } else {
    isCollapsed = false;
    appEl.classList.remove("collapsed");
    await appWindow.setMinSize(new PhysicalSize(Math.round(250 * scale), Math.round(300 * scale)));
    if (expandedSizeBeforeCollapse) {
      await appWindow.setSize(expandedSizeBeforeCollapse);
    }
    await appWindow.setResizable(true);
  }
}

async function wireTitlebar() {
  document.getElementById("btn-min").addEventListener("click", () => toggleCollapse());
  document.getElementById("btn-close").addEventListener("click", () => appWindow.close());
  await appWindow.setAlwaysOnTop(true);
}

function wireWindowPersistence() {
  appWindow.onMoved(({ payload }) => {
    if (isCollapsed) return;
    state.data.settings.windowPosition = { x: payload.x, y: payload.y };
    saveSettings();
  });
  appWindow.onResized(({ payload }) => {
    if (isCollapsed) return;
    state.data.settings.windowSize = { width: payload.width, height: payload.height };
    saveSettings();
  });
}

async function restoreWindowGeometry() {
  const { windowPosition, windowSize } = state.data.settings;
  if (windowPosition) {
    await appWindow.setPosition(new PhysicalPosition(windowPosition.x, windowPosition.y));
  }
  // Ignora tamaños guardados sospechosamente chicos (ej. restos de un
  // colapso mal guardado) en vez de arrancar con una ventana rota.
  if (windowSize && windowSize.height > 100) {
    await appWindow.setSize(new PhysicalSize(windowSize.width, windowSize.height));
  }
}

/* ---------- Panel de configuración ---------- */

function wireSettingsPanel() {
  const panel = document.getElementById("settings-panel");
  document.getElementById("btn-settings").addEventListener("click", () => {
    ui.renderHistory(notes.getHistory(state.data));
    panel.classList.remove("hidden");
  });
  document.getElementById("settings-close").addEventListener("click", () => {
    panel.classList.add("hidden");
  });

  const autostartToggle = document.getElementById("toggle-autostart");
  isAutostartEnabled()
    .then((enabled) => (autostartToggle.checked = enabled))
    .catch(() => {});
  autostartToggle.addEventListener("change", async () => {
    try {
      if (autostartToggle.checked) {
        await enableAutostart();
      } else {
        await disableAutostart();
      }
      state.data.settings.autostart = autostartToggle.checked;
      saveSettings();
    } catch (err) {
      console.error("Error al cambiar autostart:", err);
      autostartToggle.checked = !autostartToggle.checked;
    }
  });

  document.getElementById("spotify-dashboard-link").addEventListener("click", (e) => {
    e.preventDefault();
    openUrl("https://developer.spotify.com/dashboard");
  });

  document.getElementById("history-list").addEventListener("click", (e) => {
    const btn = e.target.closest(".history-restore");
    if (!btn) return;
    notes.restoreNote(state.data, btn.dataset.id);
    ui.renderHistory(notes.getHistory(state.data));
    commit();
    ui.showToast("Nota restaurada");
  });
}

/* ---------- Spotify ---------- */

async function refreshSpotifyConnectionUI() {
  const connected = await spotify.isConnected();
  document.getElementById("spotify-connect-btn").classList.toggle("hidden", connected);
  document.getElementById("spotify-disconnect-btn").classList.toggle("hidden", !connected);
  document.getElementById("spotify-status").textContent = connected ? "Conectado a Spotify." : "";
  if (!connected) {
    document.getElementById("spotify-player").classList.add("hidden");
  }
  return connected;
}

let lastIsPlaying = false;

async function handleControl(action) {
  const result = await action();
  if (!result.ok && result.status === 403) {
    ui.showToast("Tu cuenta de Spotify necesita Premium para controlar la reproducción");
  }
}

function wireSpotify() {
  const clientIdInput = document.getElementById("spotify-client-id");
  clientIdInput.value = state.data.settings.spotifyClientId || "";

  document.getElementById("spotify-connect-btn").addEventListener("click", async () => {
    const clientId = clientIdInput.value.trim();
    if (!clientId) {
      ui.showToast("Ingresa tu Spotify Client ID");
      return;
    }
    state.data.settings.spotifyClientId = clientId;
    saveSettings();
    document.getElementById("spotify-status").textContent = "Abriendo navegador para autorizar…";
    try {
      await spotify.connect(clientId);
      await refreshSpotifyConnectionUI();
      ui.showToast("Spotify conectado");
    } catch (err) {
      console.error(err);
      document.getElementById("spotify-status").textContent = `Error: ${err.message || err}`;
    }
  });

  document.getElementById("spotify-disconnect-btn").addEventListener("click", async () => {
    await spotify.disconnect();
    await refreshSpotifyConnectionUI();
    ui.showToast("Spotify desconectado");
  });

  document.getElementById("spotify-prev").addEventListener("click", () => handleControl(spotify.previous));
  document.getElementById("spotify-next").addEventListener("click", () => handleControl(spotify.next));
  document.getElementById("spotify-play").addEventListener("click", () => {
    handleControl(lastIsPlaying ? spotify.pause : spotify.play);
  });

  refreshSpotifyConnectionUI();

  spotify.startPolling((data) => {
    const player = document.getElementById("spotify-player");
    if (!data || data.error) {
      player.classList.add("hidden");
      return;
    }
    const item = data.item;
    if (!item) {
      player.classList.add("hidden");
      return;
    }
    player.classList.remove("hidden");
    lastIsPlaying = !!data.is_playing;
    document.getElementById("spotify-cover").src = item.album?.images?.[2]?.url || item.album?.images?.[0]?.url || "";
    document.getElementById("spotify-title").textContent = item.name || "";
    document.getElementById("spotify-artist").textContent = (item.artists || []).map((a) => a.name).join(", ");
    document.getElementById("spotify-play").textContent = lastIsPlaying ? "⏸" : "▶";
  });
}

/* ---------- Bootstrap ---------- */

async function main() {
  state.data = await storage.loadData();

  const purged = notes.purgeOldDiscarded(state.data);
  if (purged) storage.scheduleSave(state.data);

  wireQuickInput();
  wireDuePicker();
  wireNotesList();
  wireSettingsPanel();
  wireSpotify();
  await wireTitlebar();
  wireWindowPersistence();
  await restoreWindowGeometry();

  commit();

  startScheduler(
    () => state.data,
    () => commit()
  );
  setInterval(() => ui.updateDueChips(), 30_000);

  await listen("tray-new-note", () => {
    document.getElementById("quick-input").focus();
  });

  await listen("request-quit", async () => {
    await storage.flushSave();
    await invoke("confirm_quit");
  });
}

window.addEventListener("DOMContentLoaded", main);
