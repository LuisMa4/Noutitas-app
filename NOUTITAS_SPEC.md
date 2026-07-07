# Notitas — Especificación del proyecto

Documento de especificación para construir **Notitas**, una app de escritorio de notas flotantes, minimalista y ligera, con integración a Spotify. Este documento está pensado para ser ejecutado por Claude Code de forma incremental, fase por fase.

---

## 1. Resumen

App de escritorio para **Windows** construida con **Tauri v2** (backend Rust mínimo + frontend vanilla HTML/CSS/JS). Es una ventanita flotante siempre visible (always-on-top) donde el usuario crea notas rápidas, ideas y tareas; puede editarlas, marcarlas como hechas, descartarlas y asignarles fecha/hora límite con notificación. Incluye un mini reproductor de Spotify que muestra la carátula de lo que suena y permite cambiar de canción.

Principios de diseño:
- **Ligera**: binario pequeño, bajo consumo de RAM. Nada de frameworks pesados de frontend; vanilla JS.
- **Minimalista**: ventana pequeña (~300×450 px por defecto), sin decoraciones del sistema, esquinas redondeadas, UI limpia.
- **Siempre a mano**: always-on-top, minimizable al system tray, atajo global para mostrar/ocultar.

---

## 2. Stack técnico

| Capa | Tecnología |
|---|---|
| Shell de escritorio | Tauri v2 (Rust) |
| Frontend | HTML + CSS + JavaScript vanilla (sin framework) |
| Persistencia | JSON local en el directorio de datos de la app (`@tauri-apps/plugin-fs` + `appDataDir`) |
| Notificaciones | `@tauri-apps/plugin-notification` |
| Atajo global | `@tauri-apps/plugin-global-shortcut` |
| System tray | API de tray de Tauri v2 |
| Spotify | Spotify Web API con OAuth Authorization Code + PKCE |
| SO objetivo | Windows 10/11 (WebView2) |

Antes de escribir código, **verifica la documentación actual de Tauri v2** (https://v2.tauri.app) porque las APIs de plugins y la configuración cambian entre versiones. Usa `npm create tauri-app@latest` con template `vanilla` para el scaffold inicial.

---

## 3. Modelo de datos

Archivo `notes.json` en el directorio de datos de la app:

```json
{
  "version": 1,
  "settings": {
    "windowPosition": { "x": 100, "y": 100 },
    "windowSize": { "width": 300, "height": 450 },
    "theme": "dark",
    "hideCompleted": false
  },
  "notes": [
    {
      "id": "uuid-v4",
      "type": "note",            // "note" | "task" | "idea"
      "content": "Texto de la nota",
      "createdAt": "2026-07-06T12:00:00Z",
      "updatedAt": "2026-07-06T12:00:00Z",
      "dueAt": null,             // ISO string o null
      "status": "active",        // "active" | "done" | "discarded"
      "color": null,             // acento opcional: "red" | "yellow" | "green" | "blue" | null
      "pinned": false
    }
  ]
}
```

Reglas:
- Escritura con debounce (~500 ms) tras cada cambio; escritura atómica (escribir a temp + rename) para no corromper el archivo.
- Al iniciar, si el JSON no existe o está corrupto, crear uno nuevo vacío (respaldando el corrupto como `notes.bak.json`).
- Las notas "discarded" se conservan 7 días (papelera) y luego se purgan al iniciar la app.

---

## 4. Ventana y comportamiento

Configuración en `tauri.conf.json`:

```json
"app": {
  "windows": [{
    "title": "Notitas",
    "width": 300,
    "height": 450,
    "minWidth": 250,
    "minHeight": 300,
    "alwaysOnTop": true,
    "decorations": false,
    "transparent": true,
    "resizable": true,
    "skipTaskbar": false
  }]
}
```

Comportamiento:
- **Barra de título propia** (CSS): área con `data-tauri-drag-region` para arrastrar; botones propios de minimizar y cerrar (cerrar = ocultar al tray, no salir).
- **Recordar posición y tamaño** entre sesiones (guardar en `settings` al mover/redimensionar, con debounce).
- **System tray**: ícono con menú (Mostrar/Ocultar, Nueva nota, Salir). Clic izquierdo alterna visibilidad.
- **Atajo global** `Ctrl+Shift+N`: mostrar/ocultar la ventana desde cualquier app.
- Botón/toggle en la UI para activar/desactivar always-on-top (por si el usuario lo quiere temporalmente desactivado).

---

## 5. UI / UX

Estética: minimalista, tema oscuro por defecto (fondo #1a1a1f aprox., acentos suaves), tipografía del sistema (Segoe UI), esquinas redondeadas (12px) en la ventana, transiciones sutiles (≤150 ms). Nada de scroll horizontal. Toda la UI en **español**.

Layout (de arriba a abajo):
1. **Barra superior** (drag region): título pequeño "notitas", botón always-on-top (📌), minimizar, cerrar.
2. **Input rápido**: un campo de texto de una línea; Enter crea nota tipo "note". Un botoncito al lado permite elegir tipo (nota/tarea/idea) antes de crear. Escribir `!` al inicio podría crear tarea directamente (nice to have).
3. **Lista de notas** (scroll vertical):
   - Cada nota: contenido (editable inline con doble clic), tipo indicado con un ícono pequeño, checkbox si es tarea.
   - Acciones al hover: marcar hecha ✓, asignar tiempo ⏰, color, descartar ✕.
   - Notas con `dueAt`: mostrar chip con tiempo restante ("en 2 h", "mañana", "vencida" en rojo).
   - Notas `done`: texto tachado y atenuado; se pueden ocultar con el filtro.
   - Notas `pinned` van arriba.
   - Orden: pinned → activas (más reciente primero) → hechas.
4. **Barra inferior**: filtro (todas / pendientes / hechas), contador de pendientes, y el **mini reproductor de Spotify** (fase 5): carátula pequeña (~40px), título y artista en una línea con ellipsis, botones ⏮ ⏯ ⏭.

Selector de fecha/hora: algo simple — presets rápidos ("en 1 hora", "esta tarde", "mañana 9am") + input datetime-local para personalizado.

---

## 6. Notificaciones y tiempos

- Un scheduler en el frontend (setInterval cada 30 s) revisa notas activas con `dueAt` vencido y no notificado.
- Al vencer: notificación nativa de Windows con el contenido de la nota. Marcar la nota con flag interno `notified: true` para no repetir.
- Si la app estaba cerrada cuando venció, notificar al abrir (una sola notificación resumen si son varias).

---

## 7. Integración con Spotify (fase 5)

- **Flujo**: Authorization Code con **PKCE** (sin client secret). El usuario registra su propia app en https://developer.spotify.com/dashboard y pone su Client ID en la pantalla de configuración de Notitas (guardarlo en settings). Redirect URI: `http://127.0.0.1:8888/callback` — Tauri levanta un mini listener local temporal (plugin o comando Rust con `tiny_http`) solo durante el login.
- **Scopes**: `user-read-currently-playing user-read-playback-state user-modify-playback-state`.
- **Tokens**: guardar access + refresh token en el directorio de datos (archivo separado `spotify.json`). Refrescar automáticamente al expirar.
- **Polling**: `GET /v1/me/player/currently-playing` cada 5 s solo cuando la ventana está visible (pausar polling si está oculta, para ahorrar recursos).
- **Controles**: `POST /v1/me/player/next`, `POST /v1/me/player/previous`, `PUT /v1/me/player/play|pause`.
- Manejar con gracia: sin sesión iniciada (mostrar botón "Conectar Spotify"), nada reproduciéndose (estado vacío discreto), errores 403 por cuenta no Premium al controlar (mostrar solo la carátula/info sin controles).
- El mini reproductor debe ser **completamente opcional**: si no está conectado, esa zona simplemente no aparece.

---

## 8. Fases de implementación

Implementar en este orden. **Cada fase debe dejar la app compilando y usable** (`npm run tauri dev`).

### Fase 1 — MVP
- Scaffold Tauri v2 vanilla + configuración de ventana (always-on-top, sin decoraciones, transparente).
- Barra de título propia con drag y botones.
- CRUD de notas: crear con input rápido, editar inline, eliminar (descartar).
- Persistencia JSON con escritura atómica y debounce.
- Estilos base del tema oscuro minimalista.

### Fase 2 — Tareas y estados
- Tipos de nota (note/task/idea) con íconos.
- Checkbox y estado done/discarded; papelera de 7 días.
- Filtros (todas/pendientes/hechas), contador, pinned, colores de acento.

### Fase 3 — Tiempos
- Selector de fecha/hora con presets.
- Chips de tiempo restante.
- Notificaciones nativas al vencer + resumen al abrir.

### Fase 4 — Tray y pulido
- System tray con menú; cerrar = ocultar al tray.
- Atajo global Ctrl+Shift+N.
- Recordar posición/tamaño de ventana.
- Toggle de always-on-top. Transiciones y microdetalles de UI.
- Autostart opcional con Windows (`tauri-plugin-autostart`), desactivado por defecto, activable en settings.

### Fase 5 — Spotify
- Pantalla mínima de configuración (Client ID + botón conectar).
- OAuth PKCE con listener local.
- Mini reproductor con polling inteligente y controles.

### Fase 6 — Build final
- Ícono de la app, `npm run tauri build` generando instalador MSI/NSIS para Windows.
- README con instrucciones de instalación y de configuración de Spotify.

---

## 9. Criterios de aceptación (checklist)

- [ ] La ventana flota sobre todas las apps y se puede arrastrar desde su barra.
- [ ] Crear una nota toma un solo Enter; editarla, un doble clic.
- [ ] Las notas persisten al cerrar y reabrir la app.
- [ ] Una tarea con hora límite dispara una notificación de Windows.
- [ ] La app vive en el system tray y responde a Ctrl+Shift+N.
- [ ] Con Spotify conectado, se ve la carátula de la canción actual y los botones prev/next funcionan.
- [ ] El binario final pesa menos de ~15 MB y la app usa < ~100 MB de RAM en reposo.

---

## 10. Notas para Claude Code

- Trabaja fase por fase; al terminar cada fase, verifica que `npm run tauri dev` corre sin errores antes de continuar.
- No introduzcas frameworks de frontend (React, Vue, etc.) ni librerías de UI pesadas; CSS a mano.
- Mantén el JS organizado en módulos: `main.js`, `notes.js`, `storage.js`, `ui.js`, `scheduler.js`, `spotify.js`.
- Consulta la documentación oficial de Tauri v2 y de los plugins ante cualquier duda de API, en vez de asumir sintaxis de Tauri v1.
- Nunca incluyas client secrets ni tokens en el código fuente.
