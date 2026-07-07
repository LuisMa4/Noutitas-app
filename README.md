# Noutitas

App de escritorio para Windows: una ventanita flotante, siempre a mano, para notas rápidas, ideas y tareas — con mini reproductor de Spotify opcional.

Construida con [Tauri v2](https://v2.tauri.app) (backend Rust mínimo) + HTML/CSS/JavaScript vanilla, sin frameworks de frontend.

## Características

- Ventana flotante *siempre visible* (always-on-top fijo), sin decoraciones del sistema.
- Notas de tres tipos: nota (se tacha con ×), tarea (checkbox) e idea (check + tinte cálido sutil).
- Escribes en una línea que siempre está lista al final de la lista; cada nota nueva aparece justo arriba de esa línea.
- Reordena las notas arrastrándolas desde la manija (⣿) a la izquierda de cada una.
- Colores de acento como puntos junto al texto. Edición inline (doble clic).
- Fecha/hora límite con presets rápidos y notificaciones nativas de Windows al vencer.
- Contador de pendientes junto al nombre de la app, en la barra superior.
- Historial (hechas / descartadas) accesible desde Configuración, con opción de restaurar. Las descartadas se purgan solas a los 7 días.
- Botón de minimizar colapsa la ventana a solo la barra superior ("modo persiana"); nunca se oculta del todo salvo por el tray.
- Ícono en la bandeja del sistema (system tray) y atajo global `Ctrl+Shift+N` para mostrar/ocultar.
- Recuerda posición y tamaño de ventana entre sesiones. Autostart con Windows opcional.
- Mini reproductor de Spotify (opcional): carátula, título/artista y controles ⏮ ⏯ ⏭.

## Requisitos para desarrollar

- [Node.js](https://nodejs.org/) 18+
- [Rust](https://www.rust-lang.org/tools/install) (toolchain estable `stable-x86_64-pc-windows-msvc`)
- [Visual Studio Build Tools](https://visualstudio.microsoft.com/downloads/) con el workload "Desktop development with C++"
- WebView2 Runtime (viene preinstalado en Windows 11 y en la mayoría de Windows 10 actualizados)

## Desarrollo

```bash
npm install
npm run tauri dev
```

## Build de producción

```bash
npm run tauri build
```

Genera los instaladores (MSI y NSIS) en `src-tauri/target/release/bundle/`.

## Dónde se guardan los datos

Las notas se guardan en `notes.json` dentro del directorio de datos de la app (`%APPDATA%\com.noutitas.app\`), con escritura atómica (archivo temporal + rename) y respaldo automático (`notes.bak.json`) si el archivo llegara a corromperse.

## Configurar la integración con Spotify

El mini reproductor es completamente opcional. Para conectarlo:

1. Entra a [Spotify for Developers → Dashboard](https://developer.spotify.com/dashboard) y crea una app.
2. En la configuración de la app, agrega esta Redirect URI exacta:
   ```
   http://127.0.0.1:8888/callback
   ```
3. Copia el **Client ID** de tu app.
4. En Noutitas, abre el ⚙ (configuración) → sección Spotify, pega el Client ID y presiona **Conectar Spotify**.
5. Se abrirá tu navegador para iniciar sesión y autorizar. Noutitas levanta un servidor local temporal en el puerto 8888 solo durante el login (flujo OAuth Authorization Code + PKCE, sin client secret).
6. Los tokens se guardan localmente en `spotify.json` (mismo directorio que `notes.json`) y se refrescan automáticamente.

Si tu cuenta de Spotify no es Premium, verás la carátula y la información de la canción, pero sin los controles de reproducción (Spotify no permite controlar la reproducción sin Premium).

## Notas de uso

- `Enter` en la línea de abajo crea una nota. Escribir `!` al inicio del texto crea una tarea directamente, sin cambiar el tipo seleccionado.
- Doble clic sobre el texto de una nota para editarla; `Enter` confirma, `Escape` cancela.
- Al vaciar por completo el texto de una nota se descarta automáticamente.
- Arrastra la manija de puntos a la izquierda de una nota para reordenarla.
- Las notas hechas o descartadas desaparecen de la lista principal pero quedan en el Historial (⚙ Configuración), donde se pueden restaurar. Las descartadas se purgan definitivamente a los 7 días.

## Estructura del frontend

```
src/
  index.html    UI
  styles.css    Tema oscuro minimalista
  tauri.js      Puente hacia window.__TAURI__ y comandos de plugins (sin bundler)
  main.js       Orquestación / wiring de eventos
  notes.js      Modelo de datos y lógica de notas
  storage.js    Persistencia (debounce + escritura atómica)
  ui.js         Renderizado de la lista y utilidades de UI
  scheduler.js  Revisión periódica de vencimientos + notificaciones
  spotify.js    OAuth PKCE + polling del reproductor
```
