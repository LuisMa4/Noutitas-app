const TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function uid() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

function nextOrder(state) {
  return state.notes.reduce((max, n) => Math.max(max, n.order ?? 0), 0) + 1;
}

export function createNote(state, { content, type = "note" }) {
  const trimmed = content.trim();
  if (!trimmed) return null;
  const note = {
    id: uid(),
    type,
    content: trimmed,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    dueAt: null,
    status: "active",
    color: null,
    order: nextOrder(state),
    notified: false,
  };
  state.notes.push(note);
  return note;
}

function findNote(state, id) {
  return state.notes.find((n) => n.id === id) || null;
}

export function updateContent(state, id, content) {
  const note = findNote(state, id);
  if (!note) return;
  const trimmed = content.trim();
  if (!trimmed) {
    discardNote(state, id);
    return;
  }
  note.content = trimmed;
  note.updatedAt = nowIso();
}

export function setStatus(state, id, status) {
  const note = findNote(state, id);
  if (!note) return;
  note.status = status;
  note.updatedAt = nowIso();
  if (status === "discarded") {
    note.discardedAt = nowIso();
  }
}

export function discardNote(state, id) {
  setStatus(state, id, "discarded");
}

export function toggleDone(state, id) {
  const note = findNote(state, id);
  if (!note) return;
  setStatus(state, id, note.status === "done" ? "active" : "done");
}

/** Devuelve una nota del historial (hecha/descartada) a la lista activa. */
export function restoreNote(state, id) {
  const note = findNote(state, id);
  if (!note) return;
  note.status = "active";
  note.order = nextOrder(state);
  note.updatedAt = nowIso();
}

export function setDueAt(state, id, isoOrNull) {
  const note = findNote(state, id);
  if (!note) return;
  note.dueAt = isoOrNull;
  note.notified = false;
  note.updatedAt = nowIso();
}

const COLOR_CYCLE = [null, "red", "yellow", "green", "blue"];

export function cycleColor(state, id) {
  const note = findNote(state, id);
  if (!note) return;
  const idx = COLOR_CYCLE.indexOf(note.color);
  note.color = COLOR_CYCLE[(idx + 1) % COLOR_CYCLE.length];
  note.updatedAt = nowIso();
}

export function markNotified(state, id) {
  const note = findNote(state, id);
  if (!note) return;
  note.notified = true;
}

/** Reordena manualmente las notas activas: mueve `draggedId` a la posición de `targetId`. */
export function reorderNotes(state, draggedId, targetId) {
  const active = getActiveNotes(state);
  const fromIndex = active.findIndex((n) => n.id === draggedId);
  const toIndex = active.findIndex((n) => n.id === targetId);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;
  const [moved] = active.splice(fromIndex, 1);
  active.splice(toIndex, 0, moved);
  active.forEach((n, i) => {
    n.order = i;
  });
}

/** Elimina definitivamente las notas descartadas hace más de 7 días. */
export function purgeOldDiscarded(state) {
  const cutoff = Date.now() - TRASH_RETENTION_MS;
  const before = state.notes.length;
  state.notes = state.notes.filter((n) => {
    if (n.status !== "discarded") return true;
    const discardedAt = n.discardedAt ? new Date(n.discardedAt).getTime() : 0;
    return discardedAt > cutoff;
  });
  return before !== state.notes.length;
}

/** Notas activas vencidas y aún no notificadas. */
export function getOverdueUnnotified(state) {
  const now = Date.now();
  return state.notes.filter(
    (n) =>
      n.status === "active" &&
      n.dueAt &&
      !n.notified &&
      new Date(n.dueAt).getTime() <= now
  );
}

/** Notas activas, en el orden manual definido por el usuario. */
export function getActiveNotes(state) {
  return state.notes
    .filter((n) => n.status === "active")
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Notas hechas o descartadas, más recientes primero (para el historial). */
export function getHistory(state) {
  return state.notes
    .filter((n) => n.status === "done" || n.status === "discarded")
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

export function getPendingCount(state) {
  return state.notes.filter((n) => n.status === "active").length;
}
