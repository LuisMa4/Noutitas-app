function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatRemaining(dueAtIso) {
  const diffMs = new Date(dueAtIso).getTime() - Date.now();
  if (diffMs <= 0) return { text: "vencida", overdue: true };

  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return { text: "ahora", overdue: false };
  if (minutes < 60) return { text: `en ${minutes} min`, overdue: false };

  const hours = Math.round(diffMs / 3_600_000);
  if (hours < 24) return { text: `en ${hours} h`, overdue: false };

  const due = new Date(dueAtIso);
  const now = new Date();
  const tomorrowRef = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isTomorrow =
    due.getFullYear() === tomorrowRef.getFullYear() &&
    due.getMonth() === tomorrowRef.getMonth() &&
    due.getDate() === tomorrowRef.getDate();
  if (isTomorrow) {
    return { text: `mañana ${due.getHours()}:${String(due.getMinutes()).padStart(2, "0")}`, overdue: false };
  }

  const days = Math.round(diffMs / 86_400_000);
  return { text: `en ${days} días`, overdue: false };
}

let toastTimer = null;
export function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2200);
}

function leadingControlHtml(note) {
  if (note.type === "task") {
    return `<input type="checkbox" class="note-check" ${note.status === "done" ? "checked" : ""} />`;
  }
  if (note.type === "idea") {
    return `<button class="note-toggle act-toggle-done" title="Marcar hecha">✓</button>`;
  }
  // note: una "X" para tacharla
  return `<button class="note-toggle act-toggle-done" title="Tachar">×</button>`;
}

function noteItemHtml(note) {
  const dueChip = note.dueAt
    ? (() => {
        const { text, overdue } = formatRemaining(note.dueAt);
        return `<span class="note-due${overdue ? " overdue" : ""}" data-due-chip>${text}</span>`;
      })()
    : "";

  const colorDot = note.color ? `<span class="note-color-dot" data-color="${note.color}"></span>` : "";
  const ideaClass = note.type === "idea" ? " idea-tint" : "";

  return `
    <li class="note-item status-${note.status} type-${note.type}${ideaClass}" data-id="${note.id}" data-color="${note.color || ""}" data-due="${note.dueAt || ""}">
      <span class="note-handle" draggable="true" title="Arrastrar para reordenar"></span>
      ${leadingControlHtml(note)}
      <span class="note-content" data-id="${note.id}">${escapeHtml(note.content)}</span>
      ${colorDot}
      ${dueChip}
      <div class="note-actions">
        <button class="act-time" title="Definir fecha límite">⏰</button>
        <button class="act-color" title="Color"><span class="color-swatch" data-color="${note.color || ""}"></span></button>
        <button class="act-discard" title="Descartar">✕</button>
      </div>
    </li>`;
}

export function renderNotes(activeNotes) {
  const list = document.getElementById("notes-list");
  const emptyHint = activeNotes.length === 0
    ? `<div class="empty-hint">Sin notas activas. Escribe abajo para crear la primera.</div>`
    : "";
  list.innerHTML = emptyHint + activeNotes.map(noteItemHtml).join("");
}

/** Actualiza solo los chips de tiempo restante sin re-renderizar toda la lista. */
export function updateDueChips() {
  document.querySelectorAll("#notes-list .note-item").forEach((li) => {
    const due = li.getAttribute("data-due");
    const chip = li.querySelector("[data-due-chip]");
    if (!due || !chip) return;
    const { text, overdue } = formatRemaining(due);
    chip.textContent = text;
    chip.classList.toggle("overdue", overdue);
  });
}

export function updateTitlebarCount(count) {
  const el = document.getElementById("titlebar-title");
  el.textContent = `Noutitas (${count})`;
}

const HISTORY_STATUS_LABEL = { done: "Hecha", discarded: "Descartada" };

function historyItemHtml(note) {
  return `
    <li class="history-item" data-id="${note.id}">
      <span class="history-content">${escapeHtml(note.content)}</span>
      <span class="history-status">${HISTORY_STATUS_LABEL[note.status] || note.status}</span>
      <button class="history-restore" data-id="${note.id}">Restaurar</button>
    </li>`;
}

export function renderHistory(historyNotes) {
  const list = document.getElementById("history-list");
  if (historyNotes.length === 0) {
    list.innerHTML = `<div class="history-empty">Todavía no hay notas hechas ni descartadas.</div>`;
    return;
  }
  list.innerHTML = historyNotes.map(historyItemHtml).join("");
}
