use std::fs;
use std::io::Write;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn validated_path(app: &AppHandle, filename: &str) -> Result<PathBuf, String> {
    if filename != "notes.json" && filename != "spotify.json" {
        return Err(format!("Nombre de archivo no permitido: {filename}"));
    }
    Ok(data_dir(app)?.join(filename))
}

#[tauri::command]
pub fn read_data_file(app: AppHandle, filename: String) -> Result<Option<String>, String> {
    let path = validated_path(&app, &filename)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path).map(Some).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_data_file(app: AppHandle, filename: String, content: String) -> Result<(), String> {
    let path = validated_path(&app, &filename)?;
    let tmp_path = path.with_extension("tmp");
    {
        let mut f = fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        f.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp_path, &path).map_err(|e| e.to_string())?;
    Ok(())
}

/// Copia el archivo actual (si existe) a `<nombre>.bak.json` antes de que el
/// llamador lo sobrescriba con uno nuevo. Se usa cuando el JSON no pudo parsearse.
#[tauri::command]
pub fn backup_corrupt_file(app: AppHandle, filename: String) -> Result<(), String> {
    let path = validated_path(&app, &filename)?;
    if path.exists() {
        let bak_name = filename.replace(".json", ".bak.json");
        let bak_path = data_dir(&app)?.join(bak_name);
        fs::copy(&path, &bak_path).map_err(|e| e.to_string())?;
    }
    Ok(())
}
