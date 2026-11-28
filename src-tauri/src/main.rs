// Extuder Desktop — núcleo em Rust.
// Responsável por: achar a pasta do .exe (modo portátil), fazer o backup na abertura,
// abrir o banco SQLite (extuder.db) e expor comandos simples de leitura/escrita.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde::Serialize;
use serde_json::{Map, Number, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const NOME_BANCO: &str = "extuder.db";
const PASTA_BACKUPS: &str = "backups";
const MAX_BACKUPS: usize = 10;

struct Estado {
    conn: Mutex<Connection>,
    info: InfoApp,
}

#[derive(Serialize, Clone)]
struct InfoApp {
    pasta: String,
    banco: String,
    ultimo_backup: Option<String>,
    total_backups: usize,
    erro_backup: Option<String>,
}

/// Pasta onde está o Extuder.exe — tudo fica ao lado dele (modo portátil).
fn pasta_do_app() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn listar_backups(pasta: &Path) -> Vec<PathBuf> {
    let mut lista: Vec<PathBuf> = fs::read_dir(pasta)
        .map(|it| {
            it.filter_map(|e| e.ok())
                .map(|e| e.path())
                .filter(|p| {
                    p.file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n.starts_with("extuder-") && n.ends_with(".db"))
                        .unwrap_or(false)
                })
                .collect()
        })
        .unwrap_or_default();
    lista.sort(); // nome tem data/hora (aaaammdd-hhmmss), então ordem alfabética = cronológica
    lista
}

/// Copia o banco para backups/extuder-aaaammdd-hhmmss.db e mantém só as últimas 10 cópias.
fn fazer_backup(banco: &Path, pasta_app: &Path) -> Result<(Option<String>, usize), String> {
    let pasta = pasta_app.join(PASTA_BACKUPS);
    if banco.exists() {
        fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
        let carimbo = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
        let destino = pasta.join(format!("extuder-{carimbo}.db"));
        fs::copy(banco, &destino).map_err(|e| e.to_string())?;
    }
    let mut lista = listar_backups(&pasta);
    while lista.len() > MAX_BACKUPS {
        let velho = lista.remove(0);
        let _ = fs::remove_file(velho);
    }
    let ultimo = lista.last().and_then(|p| p.file_name()).and_then(|n| n.to_str()).map(String::from);
    Ok((ultimo, lista.len()))
}

fn json_para_sql(v: &Value) -> SqlValue {
    match v {
        Value::Null => SqlValue::Null,
        Value::Bool(b) => SqlValue::Integer(*b as i64),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                SqlValue::Integer(i)
            } else {
                SqlValue::Real(n.as_f64().unwrap_or(0.0))
            }
        }
        Value::String(s) => SqlValue::Text(s.clone()),
        outro => SqlValue::Text(outro.to_string()),
    }
}

fn sql_para_json(v: ValueRef) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::Number(i.into()),
        ValueRef::Real(f) => Number::from_f64(f).map(Value::Number).unwrap_or(Value::Null),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(_) => Value::Null,
    }
}

#[derive(Serialize)]
struct ResultadoExec {
    linhas: usize,
    ultimo_id: i64,
}

#[tauri::command]
fn db_executar(
    estado: tauri::State<Estado>,
    sql: String,
    params: Vec<Value>,
) -> Result<ResultadoExec, String> {
    let conn = estado.conn.lock().map_err(|e| e.to_string())?;
    let p: Vec<SqlValue> = params.iter().map(json_para_sql).collect();
    let linhas = conn.execute(&sql, params_from_iter(p)).map_err(|e| e.to_string())?;
    Ok(ResultadoExec { linhas, ultimo_id: conn.last_insert_rowid() })
}

#[tauri::command]
fn db_lote(estado: tauri::State<Estado>, sql: String) -> Result<(), String> {
    let conn = estado.conn.lock().map_err(|e| e.to_string())?;
    conn.execute_batch(&sql).map_err(|e| e.to_string())
}

#[tauri::command]
fn db_consultar(
    estado: tauri::State<Estado>,
    sql: String,
    params: Vec<Value>,
) -> Result<Vec<Map<String, Value>>, String> {
    let conn = estado.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let nomes: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let p: Vec<SqlValue> = params.iter().map(json_para_sql).collect();
    let mut linhas = stmt.query(params_from_iter(p)).map_err(|e| e.to_string())?;
    let mut saida = Vec::new();
    while let Some(linha) = linhas.next().map_err(|e| e.to_string())? {
        let mut obj = Map::new();
        for (i, nome) in nomes.iter().enumerate() {
            let v = linha.get_ref(i).map_err(|e| e.to_string())?;
            obj.insert(nome.clone(), sql_para_json(v));
        }
        saida.push(obj);
    }
    Ok(saida)
}

#[tauri::command]
fn info_app(estado: tauri::State<Estado>) -> InfoApp {
    estado.info.clone()
}

fn main() {
    let pasta = pasta_do_app();
    let banco = pasta.join(NOME_BANCO);

    let (ultimo_backup, total_backups, erro_backup) = match fazer_backup(&banco, &pasta) {
        Ok((u, t)) => (u, t, None),
        Err(e) => (None, 0, Some(e)),
    };

    let conn = Connection::open(&banco).expect("Não foi possível abrir o extuder.db. A pasta do Extuder permite gravar arquivos?");
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE;")
        .expect("Falha ao configurar o banco");

    let info = InfoApp {
        pasta: pasta.to_string_lossy().into_owned(),
        banco: banco.to_string_lossy().into_owned(),
        ultimo_backup,
        total_backups,
        erro_backup,
    };

    tauri::Builder::default()
        .manage(Estado { conn: Mutex::new(conn), info })
        .invoke_handler(tauri::generate_handler![db_executar, db_lote, db_consultar, info_app])
        .run(tauri::generate_context!())
        .expect("Erro ao iniciar o Extuder");
}
