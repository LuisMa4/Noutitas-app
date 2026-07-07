use std::time::Duration;
use tiny_http::{Response, Server};

/// Levanta un listener HTTP local temporal en 127.0.0.1:8888, espera una única
/// petición (la redirección de Spotify tras el login OAuth PKCE), responde con
/// una página simple de confirmación y devuelve la URL completa recibida
/// (incluyendo query string) para que el frontend extraiga `code` y `state`.
#[tauri::command]
pub async fn spotify_auth_listen() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let server = Server::http("127.0.0.1:8888").map_err(|e| e.to_string())?;
        match server.recv_timeout(Duration::from_secs(180)) {
            Ok(Some(request)) => {
                let url = request.url().to_string();
                let body = "<html><body style=\"font-family:Segoe UI,sans-serif;background:#1a1a1f;color:#eee;text-align:center;padding-top:80px\"><h2>Noutitas</h2><p>Conectado con Spotify. Puedes cerrar esta pestaña.</p></body></html>";
                let header = tiny_http::Header::from_bytes(
                    &b"Content-Type"[..],
                    &b"text/html; charset=utf-8"[..],
                )
                .unwrap();
                let response = Response::from_string(body).with_header(header);
                let _ = request.respond(response);
                Ok(url)
            }
            Ok(None) => Err("Tiempo de espera agotado esperando la autorización de Spotify".to_string()),
            Err(e) => Err(e.to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}
