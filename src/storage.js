import { invoke } from "./tauri.js";

const NOTES_FILE = "notes.json";
const SAVE_DEBOUNCE_MS = 500;

let saveTimer = null;
let pendingData = null;

export function defaultData() {
  return {
    version: 1,
    settings: {
      windowPosition: null,
      windowSize: null,
      theme: "dark",
      autostart: false,
      spotifyClientId: null,
    },
    notes: [],
  };
}

function isValidData(data) {
  return (
    data &&
    typeof data === "object" &&
    typeof data.version === "number" &&
    data.settings &&
    Array.isArray(data.notes)
  );
}

export async function loadData() {
  let raw = null;
  try {
    raw = await invoke("read_data_file", { filename: NOTES_FILE });
  } catch (err) {
    console.error("No se pudo leer notes.json:", err);
    return defaultData();
  }

  if (raw == null) {
    return defaultData();
  }

  try {
    const parsed = JSON.parse(raw);
    if (!isValidData(parsed)) {
      throw new Error("Estructura de datos inválida");
    }
    // Completa settings faltantes por si el schema creció entre versiones.
    parsed.settings = { ...defaultData().settings, ...parsed.settings };
    return parsed;
  } catch (err) {
    console.error("notes.json corrupto, se respalda y se reinicia:", err);
    try {
      await invoke("backup_corrupt_file", { filename: NOTES_FILE });
    } catch (backupErr) {
      console.error("No se pudo respaldar notes.json corrupto:", backupErr);
    }
    return defaultData();
  }
}

async function persist(data) {
  try {
    await invoke("write_data_file", {
      filename: NOTES_FILE,
      content: JSON.stringify(data, null, 2),
    });
  } catch (err) {
    console.error("No se pudo guardar notes.json:", err);
  }
}

/** Programa un guardado con debounce (~500ms) tras cada cambio. */
export function scheduleSave(data) {
  pendingData = data;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const toSave = pendingData;
    pendingData = null;
    persist(toSave);
  }, SAVE_DEBOUNCE_MS);
}

/** Fuerza el guardado inmediato de cualquier cambio pendiente (ej. antes de salir). */
export async function flushSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (pendingData) {
    const toSave = pendingData;
    pendingData = null;
    await persist(toSave);
  }
}
