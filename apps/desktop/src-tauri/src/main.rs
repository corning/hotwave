// HotWave Desktop（Tauri 2）
//
// Rust 侧承担两件事：
//   1. 读取 ~/.hotwave/.env 中的运行时地址与管理员 Token（Token 不下发给 WebView）
//   2. 作为到 HotWave 运行时的 HTTP / SSE 传输层，规避 WebView 的 CORS 与 Origin 限制
//
// 前端通过 Tauri command 调用，不直接访问网络。

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use futures_util::StreamExt;
use serde::Serialize;
use serde_json::{json, Value};
use std::cmp::Ordering;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::State;
use tauri::async_runtime::JoinHandle;
use url::Url;

const DEFAULT_BASE_URL: &str = "http://127.0.0.1:8791";

/// 安装/更新 HotWave CLI 时使用的国内 npm 镜像，避免国内网络访问 npmjs 缓慢
const NPM_REGISTRY: &str = "https://registry.npmmirror.com";

/// Windows 上以 GUI 子系统启动时，创建任何控制台子进程（cmd / node / tasklist ...）默认会弹出一个
/// 黑框；这些辅助函数统一加 CREATE_NO_WINDOW，让设置页检测、CLI 查询和运行时启动全程静默。
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

#[cfg(target_os = "windows")]
fn hide_console_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(target_os = "windows"))]
fn hide_console_window(_cmd: &mut Command) {}


#[derive(Clone)]
struct Config {
    base_url: String,
    token: String,
    home: String,
    token_source: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ConfigView {
    base_url: String,
    home: String,
    has_token: bool,
    token_source: String,
}

struct AppState {
    config: Arc<Mutex<Config>>,
    streams: Arc<Mutex<HashMap<String, JoinHandle<()>>>>,
}

impl AppState {
    fn new() -> Self {
        Self {
            config: Arc::new(Mutex::new(load_config())),
            streams: Arc::new(Mutex::new(HashMap::new())),
        }
    }
}

#[derive(Clone, Serialize)]
struct SseFrame {
    event: String,
    data: String,
}

fn home_dir() -> PathBuf {
    std::env::vars()
        .find(|(k, _)| k == "HOME" || k == "USERPROFILE")
        .map(|(_, v)| PathBuf::from(v))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn hotwave_home() -> PathBuf {
    match std::env::var("HOTWAVE_HOME") {
        Ok(v) if !v.trim().is_empty() => PathBuf::from(v.trim()),
        _ => home_dir().join(".hotwave"),
    }
}

fn read_env_file(path: &PathBuf) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let Ok(text) = fs::read_to_string(path) else {
        return out;
    };
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        if let Some((k, v)) = line.split_once('=') {
            let key = k.trim().to_string();
            let mut val = v.trim().to_string();
            if val.len() >= 2
                && ((val.starts_with('"') && val.ends_with('"'))
                    || (val.starts_with('\'') && val.ends_with('\'')))
            {
                val = val[1..val.len() - 1].to_string();
            }
            out.insert(key, val);
        }
    }
    out
}

fn normalize_base_url(raw: &str) -> String {
    let s = raw.trim().trim_end_matches('/').to_string();
    if s.is_empty() {
        DEFAULT_BASE_URL.to_string()
    } else {
        s
    }
}

fn load_config() -> Config {
    let home = hotwave_home();
    let home_str = home.to_string_lossy().to_string();
    let mut base_url = DEFAULT_BASE_URL.to_string();
    let mut token = String::new();
    let mut token_source = "none".to_string();

    let env = read_env_file(&home.join(".env"));
    if let (Some(host), Some(port)) = (env.get("AGENT_RUNTIME_HOST"), env.get("AGENT_RUNTIME_PORT")) {
        let host = match host.as_str() {
            "0.0.0.0" | "::" => "127.0.0.1",
            other => other,
        };
        if !port.trim().is_empty() {
            base_url = format!("http://{}:{}", host, port.trim());
        }
    }
    if let Some(t) = env.get("HOTWAVE_GW_TOKEN").or_else(|| env.get("AGENT_RUNTIME_TOKEN")) {
        if !t.trim().is_empty() {
            token = t.trim().to_string();
            token_source = "env".to_string();
        }
    }

    // 桌面端在 UI 中保存的覆盖配置
    if let Ok(text) = fs::read_to_string(home.join("desktop.json")) {
        if let Ok(v) = serde_json::from_str::<Value>(&text) {
            if let Some(b) = v.get("baseUrl").and_then(|x| x.as_str()) {
                if !b.trim().is_empty() {
                    base_url = normalize_base_url(b);
                }
            }
            if let Some(t) = v.get("token").and_then(|x| x.as_str()) {
                if !t.trim().is_empty() {
                    token = t.trim().to_string();
                    token_source = "override".to_string();
                }
            }
        }
    }

    Config {
        base_url: normalize_base_url(&base_url),
        token,
        home: home_str,
        token_source,
    }
}

fn config_view(c: &Config) -> ConfigView {
    ConfigView {
        base_url: c.base_url.clone(),
        home: c.home.clone(),
        has_token: !c.token.is_empty(),
        token_source: c.token_source.clone(),
    }
}

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> ConfigView {
    let cfg = state.config.lock().unwrap().clone();
    config_view(&cfg)
}

#[tauri::command]
fn save_config(
    state: State<'_, AppState>,
    base_url: String,
    token: Option<String>,
) -> Result<ConfigView, String> {
    let base = normalize_base_url(&base_url);
    let parsed = Url::parse(&base).map_err(|e| format!("无效的运行时地址：{}", e))?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("运行时地址只支持 http:// 或 https://".to_string());
    }
    if parsed.host_str().is_none() {
        return Err("运行时地址缺少主机名".to_string());
    }

    let mut cfg = state.config.lock().unwrap();
    cfg.base_url = base.clone();
    let explicit_token = token.is_some();

    if let Some(t) = token {
        let t = t.trim().to_string();
        cfg.token = t.clone();
        cfg.token_source = if t.is_empty() {
            "none".to_string()
        } else {
            "override".to_string()
        };
    }

    // 持久化到 HOTWAVE_HOME/desktop.json（0600）
    let home = PathBuf::from(&cfg.home);
    let _ = fs::create_dir_all(&home);
    let mut payload = json!({ "baseUrl": cfg.base_url });
    // 只有用户显式设置过 Token（或此前就是覆盖值）才写入 desktop.json；
    // 否则保持从 ~/.hotwave/.env 读取，避免 env 里轮换 Token 后被旧覆盖值钉住。
    if explicit_token || cfg.token_source == "override" {
        payload["token"] = json!(cfg.token);
    }
    let path = home.join("desktop.json");
    let write_result = fs::write(&path, serde_json::to_string_pretty(&payload).unwrap_or_default());
    if let Err(e) = write_result {
        return Err(format!("保存配置失败：{}", e));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }

    Ok(config_view(&cfg))
}

fn build_url(base: &str, path: &str, query: Option<&Value>) -> Result<Url, String> {
    let base = base.trim_end_matches('/');
    let path = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{}", path)
    };
    let mut url = Url::parse(&format!("{}{}", base, path))
        .map_err(|e| format!("无效的请求地址：{}", e))?;
    if let Some(Value::Object(map)) = query {
        {
            let mut pairs = url.query_pairs_mut();
            for (k, v) in map {
                let s = match v {
                    Value::String(s) => s.clone(),
                    Value::Null => continue,
                    other => other.to_string(),
                };
                pairs.append_pair(k, &s);
            }
        }
    }
    Ok(url)
}

fn method_of(method: &str) -> Result<reqwest::Method, String> {
    reqwest::Method::from_bytes(method.to_uppercase().as_bytes())
        .map_err(|_| format!("不支持的 HTTP 方法：{}", method))
}

fn ok_or_error(err: String) -> Value {
    json!({ "ok": false, "error": err })
}

#[tauri::command]
async fn api_request(
    state: State<'_, AppState>,
    method: String,
    path: String,
    query: Option<Value>,
    body: Option<Value>,
) -> Result<Value, String> {
    let cfg = state.config.lock().unwrap().clone();
    let url = match build_url(&cfg.base_url, &path, query.as_ref()) {
        Ok(u) => u,
        Err(e) => return Ok(ok_or_error(e)),
    };
    let m = match method_of(&method) {
        Ok(m) => m,
        Err(e) => return Ok(ok_or_error(e)),
    };
    let client = match reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(90))
        .build()
    {
        Ok(c) => c,
        Err(e) => return Ok(ok_or_error(format!("HTTP 客户端初始化失败：{}", e))),
    };

    let mut req = client.request(m, url).header("Accept", "application/json");
    if !cfg.token.is_empty() {
        req = req.bearer_auth(&cfg.token);
    }
    if let Some(b) = body {
        req = req.json(&b);
    }

    match req.send().await {
        Err(e) => Ok(ok_or_error(format!("无法连接 HotWave 运行时：{}", e))),
        Ok(resp) => {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            match serde_json::from_str::<Value>(&text) {
                Ok(v) => Ok(v),
                Err(_) => Ok(ok_or_error(format!(
                    "运行时返回了非 JSON 响应（HTTP {}）",
                    status.as_u16()
                ))),
            }
        }
    }
}

fn parse_sse_frame(bytes: &[u8]) -> Option<SseFrame> {
    let text = String::from_utf8_lossy(bytes);
    let mut event = "message".to_string();
    let mut data_lines: Vec<String> = Vec::new();
    for raw in text.lines() {
        let line = raw.trim_end_matches('\r');
        if line.is_empty() || line.starts_with(':') {
            continue;
        }
        if let Some(v) = line.strip_prefix("event:") {
            event = v.trim().to_string();
        } else if let Some(v) = line.strip_prefix("data:") {
            data_lines.push(v.strip_prefix(' ').unwrap_or(v).to_string());
        }
    }
    if data_lines.is_empty() {
        None
    } else {
        Some(SseFrame {
            event,
            data: data_lines.join("\n"),
        })
    }
}

fn find_frame_end(buf: &[u8]) -> Option<usize> {
    buf.windows(2).position(|w| w == b"\n\n")
}

#[tauri::command]
async fn start_sse(
    state: State<'_, AppState>,
    id: String,
    method: String,
    path: String,
    body: Option<Value>,
    channel: Channel<SseFrame>,
) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().clone();
    let url = build_url(&cfg.base_url, &path, None)?;
    let m = method_of(&method)?;
    let streams = state.streams.clone();
    let stream_id = id.clone();

    let handle: JoinHandle<()> = tauri::async_runtime::spawn(async move {
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .build()
            .expect("failed to build http client");

        let mut req = client
            .request(m, url)
            .header("Accept", "text/event-stream");
        if !cfg.token.is_empty() {
            req = req.bearer_auth(&cfg.token);
        }
        if let Some(b) = body {
            req = req.json(&b);
        }

        let resp = match req.send().await {
            Ok(r) => r,
            Err(e) => {
                let data = json!({ "message": format!("无法连接 HotWave 运行时：{}", e) }).to_string();
                let _ = channel.send(SseFrame { event: "stream_error".into(), data });
                return;
            }
        };

        if !resp.status().is_success() {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            let data = json!({ "message": format!("请求失败（HTTP {}）：{}", status.as_u16(), text) }).to_string();
            let _ = channel.send(SseFrame { event: "stream_error".into(), data });
            return;
        }

        let mut buf: Vec<u8> = Vec::new();
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            match chunk {
                Ok(bytes) => {
                    buf.extend_from_slice(&bytes);
                    while let Some(pos) = find_frame_end(&buf) {
                        let frame_bytes = buf[..pos].to_vec();
                        buf.drain(..pos + 2);
                        if let Some(frame) = parse_sse_frame(&frame_bytes) {
                            if channel.send(frame).is_err() {
                                return;
                            }
                        }
                    }
                }
                Err(e) => {
                    let data = json!({ "message": format!("流式连接中断：{}", e) }).to_string();
                    let _ = channel.send(SseFrame { event: "stream_error".into(), data });
                    break;
                }
            }
        }
        if !buf.is_empty() {
            if let Some(frame) = parse_sse_frame(&buf) {
                let _ = channel.send(frame);
            }
        }
        let _ = channel.send(SseFrame { event: "stream_closed".into(), data: "{}".into() });
        streams.lock().unwrap().remove(&stream_id);
    });

    state.streams.lock().unwrap().insert(id, handle);
    Ok(())
}

#[tauri::command]
fn stop_sse(state: State<'_, AppState>, id: String) {
    if let Some(handle) = state.streams.lock().unwrap().remove(&id) {
        handle.abort();
    }
}


// ============== HotWave 运行时安装检测 ==============

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct RuntimeEnvView {
    installed: bool,
    cli_path: Option<String>,
    home_exists: bool,
    npm_path: Option<String>,
    node_version: Option<String>,
    node_supported: bool,
    runtime_online: bool,
    home: String,
    /// 已安装 hotwave CLI 的版本
    version: Option<String>,
    /// npm registry 上的最新版本
    latest_version: Option<String>,
    update_available: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct InstallResult {
    ok: bool,
    installed: bool,
    message: String,
    output: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct RuntimeActionResult {
    ok: bool,
    message: String,
    output: String,
}

fn candidate_bin_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    let home = home_dir();
    #[cfg(target_os = "macos")]
    {
        for p in ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"] {
            dirs.push(PathBuf::from(p));
        }
        dirs.push(home.join(".local/bin"));
        dirs.push(home.join(".volta/bin"));
        dirs.push(home.join(".asdf/shims"));
        dirs.push(home.join(".npm-global/bin"));
        // nvm 安装的 Node：取版本号最大的一个
        if let Ok(entries) = fs::read_dir(home.join(".nvm/versions/node")) {
            let mut versions: Vec<PathBuf> =
                entries.filter_map(|e| e.ok().map(|e| e.path())).collect();
            versions.sort();
            versions.reverse();
            for v in versions {
                dirs.push(v.join("bin"));
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            dirs.push(PathBuf::from(appdata).join("npm"));
        }
        for key in ["ProgramFiles", "ProgramFiles(x86)"] {
            if let Ok(pf) = std::env::var(key) {
                dirs.push(PathBuf::from(pf).join("nodejs"));
            }
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            dirs.push(PathBuf::from(&local).join("Programs").join("nodejs"));
            dirs.push(PathBuf::from(&local).join("pnpm"));
        }
    }
    dirs
}

fn tool_candidates(name: &str) -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        vec![
            format!("{}.cmd", name),
            format!("{}.exe", name),
            format!("{}.bat", name),
            name.to_string(),
        ]
    }
    #[cfg(not(target_os = "windows"))]
    {
        vec![name.to_string()]
    }
}

fn find_tool_in_paths(name: &str) -> Option<PathBuf> {
    for dir in candidate_bin_dirs() {
        for file in tool_candidates(name) {
            let p = dir.join(&file);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

/// GUI 应用拿不到终端的完整 PATH（尤其是 nvm / homebrew），退回用户 shell 查找。
#[cfg(target_os = "macos")]
fn find_tool_via_shell(name: &str) -> Option<PathBuf> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
    let out = std::process::Command::new(&shell)
        .args(["-ilc", &format!("command -v {} 2>/dev/null", name)])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().rev().find(|l| !l.trim().is_empty())?;
    let p = PathBuf::from(line.trim());
    if p.is_file() {
        Some(p)
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn find_tool_via_shell(name: &str) -> Option<PathBuf> {
    let mut cmd = std::process::Command::new("cmd");
    cmd.args(["/C", &format!("where {} 2>NUL", name)]);
    hide_console_window(&mut cmd);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().next()?.trim();
    let p = PathBuf::from(line);
    if p.is_file() {
        Some(p)
    } else {
        None
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn find_tool_via_shell(name: &str) -> Option<PathBuf> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_string());
    let out = std::process::Command::new(&shell)
        .args(["-lc", &format!("command -v {} 2>/dev/null", name)])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().rev().find(|l| !l.trim().is_empty())?;
    let p = PathBuf::from(line.trim());
    if p.is_file() {
        Some(p)
    } else {
        None
    }
}

fn find_tool(name: &str) -> Option<PathBuf> {
    find_tool_in_paths(name).or_else(|| find_tool_via_shell(name))
}

fn detect_node_version() -> Option<String> {
    let node = find_tool("node")?;
    let mut cmd = std::process::Command::new(node);
    cmd.arg("--version");
    hide_console_window(&mut cmd);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn node_version_parts(version: &str) -> Option<(u32, u32)> {
    let mut parts = version.trim().trim_start_matches('v').split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u32>().ok()?;
    Some((major, minor))
}

fn node_version_supported(version: Option<&str>) -> bool {
    version
        .and_then(node_version_parts)
        .map(|(major, minor)| major > 22 || (major == 22 && minor >= 12))
        .unwrap_or(false)
}

fn node_version_requirement_message(version: Option<&str>) -> String {
    match version {
        Some(v) => format!(
            "当前 Node.js 版本为 {v}，HotWave 需要 Node.js 22.12 或更高版本。\
             请安装 Node.js 22 LTS（https://nodejs.org/）或使用 nvm use 22 后重新打开桌面端再试。"
        ),
        None => "未检测到 Node.js 22.12 或更高版本。请先安装 Node.js 22 LTS 后重新打开桌面端再试。".to_string(),
    }
}

fn tail_text(s: &str, max_chars: usize) -> String {
    let chars: Vec<char> = s.chars().collect();
    if chars.len() <= max_chars {
        s.to_string()
    } else {
        chars[chars.len() - max_chars..].iter().collect()
    }
}

/// 按 cmd.exe 规则给单个参数加引号：含空白或 cmd 元字符时用双引号包裹，
/// 内部双引号写成两个双引号（cmd 不识别反斜杠转义）。
#[cfg(any(target_os = "windows", test))]
fn cmd_quote_arg(arg: &str) -> String {
    if arg.is_empty() {
        return "\"\"".to_string();
    }
    let needs_quotes = arg.chars().any(|c| {
        c.is_whitespace()
            || matches!(c, '"' | '&' | '|' | '<' | '>' | '^' | '(' | ')' | '%' | '!')
    });
    if !needs_quotes {
        return arg.to_string();
    }
    format!("\"{}\"", arg.replace('"', "\"\""))
}

/// 构造传给 `cmd /S /C` 的原始命令串（含最外层引号），例如：
///   cmd /D /S /C ""C:\Program Files\nodejs\hotwave.cmd" start"
/// /S 会剥掉最外层引号，剩下的引号仍包住带空格的工具路径。
/// 必须用 `raw_arg` 传入，避免 Rust 把内部引号转义成 `\"`——cmd.exe 不识别这种转义，
/// 否则会报“不是内部或外部命令”，日志里看起来就是命令多了一层引号。
#[cfg(any(target_os = "windows", test))]
fn windows_batch_command_line(tool: &Path, args: &[&str]) -> String {
    let mut line = cmd_quote_arg(&tool.display().to_string());
    for arg in args {
        line.push(' ');
        line.push_str(&cmd_quote_arg(arg));
    }
    format!("\"{}\"", line)
}

/// 构造执行外部工具（npm / hotwave 等）的命令，自动把工具与 node 所在目录放进 PATH，兼容 Windows 的 .cmd。
fn tool_command(tool: &Path, args: &[&str]) -> Command {
    #[cfg(target_os = "windows")]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let ext = tool
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if ext == "cmd" || ext == "bat" {
            // .cmd/.bat 不能直接被 CreateProcess 执行，必须交给 cmd.exe；
            // 直接用 raw_arg 传原始命令行，绕开 Rust 的 MSVC 规则引号转义。
            let mut c = Command::new("cmd.exe");
            c.arg("/D").arg("/S").arg("/C");
            c.raw_arg(windows_batch_command_line(tool, args));
            c
        } else {
            let mut c = Command::new(tool);
            c.args(args);
            c
        }
    };
    #[cfg(not(target_os = "windows"))]
    let mut cmd = {
        let mut c = Command::new(tool);
        c.args(args);
        c
    };

    // npm / hotwave 的 shebang 与子进程需要能找到同目录（或 node 安装目录）的 node
    let mut extra: Vec<PathBuf> = Vec::new();
    if let Some(parent) = tool.parent() {
        extra.push(parent.to_path_buf());
    }
    if let Some(node) = find_tool_in_paths("node") {
        if let Some(parent) = node.parent() {
            if !extra.iter().any(|p| p == parent) {
                extra.push(parent.to_path_buf());
            }
        }
    }
    let old = std::env::var_os("PATH").unwrap_or_default();
    let mut parts = extra;
    parts.extend(std::env::split_paths(&old));
    if let Ok(joined) = std::env::join_paths(parts) {
        cmd.env("PATH", joined);
    }
    cmd.env("NPM_CONFIG_UPDATE_NOTIFIER", "false");
    cmd.env("npm_config_update_notifier", "false");
    cmd.env("NO_UPDATE_NOTIFIER", "1");
    // 静默执行：避免 Windows 桌面端点设置/检测/重启时弹出控制台窗口
    hide_console_window(&mut cmd);
    cmd
}

fn tool_output(tool: &Path, args: &[&str]) -> Result<std::process::Output, std::io::Error> {
    tool_command(tool, args).output()
}

fn run_npm_install_global(npm: &Path) -> Result<String, (Option<i32>, String)> {
    let registry_arg = format!("--registry={}", NPM_REGISTRY);
    match tool_output(npm, &["install", "-g", "hotwave@latest", &registry_arg]) {
        Ok(out) => {
            let mut text = String::from_utf8_lossy(&out.stdout).to_string();
            let err = String::from_utf8_lossy(&out.stderr);
            if !err.trim().is_empty() {
                if !text.is_empty() {
                    text.push('\n');
                }
                text.push_str(&err);
            }
            if out.status.success() {
                Ok(tail_text(&text, 4000))
            } else {
                Err((out.status.code(), tail_text(&text, 4000)))
            }
        }
        Err(e) => Err((None, format!("无法执行 npm：{}", e))),
    }
}

fn clean_version(raw: &str) -> Option<String> {
    let line = raw.lines().rev().find(|l| !l.trim().is_empty())?.trim();
    let cleaned = line
        .trim_matches('"')
        .trim_matches('\'')
        .trim()
        .trim_start_matches('v')
        .to_string();
    if cleaned
        .chars()
        .next()
        .map(|c| c.is_ascii_digit())
        .unwrap_or(false)
    {
        Some(cleaned)
    } else {
        None
    }
}

/// 比较两个 HotWave 版本号（x.y.z[-pre]）；用于避免本地构建版本高于 npm 最新版时被“更新”降级。
fn compare_versions(a: &str, b: &str) -> Ordering {
    let split = |s: &str| {
        let s = s.trim().trim_start_matches('v');
        let (core, pre) = s.split_once('-').unwrap_or((s, ""));
        let nums: Vec<u64> = core
            .split('.')
            .map(|p| p.parse::<u64>().unwrap_or(0))
            .collect();
        (nums, pre.to_string())
    };
    let (an, ap) = split(a);
    let (bn, bp) = split(b);
    for i in 0..an.len().max(bn.len()) {
        let x = an.get(i).copied().unwrap_or(0);
        let y = bn.get(i).copied().unwrap_or(0);
        match x.cmp(&y) {
            Ordering::Equal => {}
            ord => return ord,
        }
    }
    match (ap.is_empty(), bp.is_empty()) {
        (true, true) => Ordering::Equal,
        (true, false) => Ordering::Greater,
        (false, true) => Ordering::Less,
        (false, false) => ap.cmp(&bp),
    }
}

fn cli_version(cli: &Path) -> Option<String> {
    let out = tool_output(cli, &["--version"]).ok()?;
    if !out.status.success() {
        return None;
    }
    clean_version(&String::from_utf8_lossy(&out.stdout))
}

fn npm_latest_version(npm: &Path) -> Option<String> {
    let registry_arg = format!("--registry={}", NPM_REGISTRY);
    let out = tool_output(npm, &["view", "hotwave", "version", "--json", &registry_arg]).ok()?;
    if !out.status.success() {
        return None;
    }
    clean_version(&String::from_utf8_lossy(&out.stdout))
}

async fn runtime_health(cfg: &Config) -> bool {
    let Ok(url) = build_url(&cfg.base_url, "/api/health", None) else {
        return false;
    };
    let Ok(client) = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(2))
        .timeout(Duration::from_secs(3))
        .build()
    else {
        return false;
    };
    matches!(client.get(url).send().await, Ok(r) if r.status().is_success())
}

/// 检测 HotWave 核心运行时是否已安装，并比较 CLI 版本与 npm 最新版本。
#[tauri::command]
async fn check_hotwave(state: State<'_, AppState>) -> Result<RuntimeEnvView, String> {
    let cfg = state.config.lock().unwrap().clone();
    let cli = find_tool("hotwave");
    let npm = find_tool("npm");
    let node_version = detect_node_version();
    let home = PathBuf::from(&cfg.home);
    let home_exists = home.is_dir();
    let online = runtime_health(&cfg).await;

    let version = cli.as_ref().and_then(|p| cli_version(p));
    let latest_version = if cli.is_some() {
        if let Some(npm_path) = npm.clone() {
            tauri::async_runtime::spawn_blocking(move || npm_latest_version(&npm_path))
                .await
                .ok()
                .flatten()
        } else {
            None
        }
    } else {
        None
    };
    let update_available = match (&version, &latest_version) {
        (Some(cur), Some(latest)) => compare_versions(latest, cur) == Ordering::Greater,
        _ => false,
    };

    Ok(RuntimeEnvView {
        installed: cli.is_some() || home_exists || online,
        cli_path: cli.map(|p| p.to_string_lossy().to_string()),
        home_exists,
        npm_path: npm.map(|p| p.to_string_lossy().to_string()),
        node_supported: node_version_supported(node_version.as_deref()),
        node_version,
        runtime_online: online,
        home: cfg.home.clone(),
        version,
        latest_version,
        update_available,
    })
}

/// 安装 HotWave；已安装但不是最新版本时更新到 npm 最新版（npm install -g hotwave@latest）。
#[tauri::command]
async fn install_hotwave(state: State<'_, AppState>) -> Result<InstallResult, String> {
    let cfg = state.config.lock().unwrap().clone();
    let cli = find_tool("hotwave");
    let home_exists = PathBuf::from(&cfg.home).is_dir();
    let was_installed = cli.is_some() || home_exists || runtime_health(&cfg).await;

    let node_version = detect_node_version();
    if !node_version_supported(node_version.as_deref()) {
        return Ok(InstallResult {
            ok: false,
            installed: was_installed,
            message: node_version_requirement_message(node_version.as_deref()),
            output: String::new(),
        });
    }

    if let Some(cli_path) = cli.clone() {
        if let Some(npm_path) = find_tool("npm") {
            let current = cli_version(&cli_path);
            let npm_for_version = npm_path.clone();
            let latest = tauri::async_runtime::spawn_blocking(move || npm_latest_version(&npm_for_version))
                .await
                .ok()
                .flatten();
            if let (Some(cur), Some(lat)) = (&current, &latest) {
                if compare_versions(lat, cur) != Ordering::Greater {
                    return Ok(InstallResult {
                        ok: true,
                        installed: true,
                        message: if cur == lat {
                            format!("HotWave 已是最新版本 v{}", cur)
                        } else {
                            format!("HotWave 当前版本 v{} 高于 npm 最新版 v{}，跳过降级", cur, lat)
                        },
                        output: String::new(),
                    });
                }
            }
        }
    }

    let Some(npm) = find_tool("npm") else {
        return Ok(InstallResult {
            ok: false,
            installed: was_installed,
            message: "未找到 npm：安装或更新 HotWave 需要 Node.js 22.12 或更高版本，请先安装 Node.js 后重试".to_string(),
            output: String::new(),
        });
    };

    let npm_for_task = npm.clone();
    let result = tauri::async_runtime::spawn_blocking(move || run_npm_install_global(&npm_for_task)).await;
    match result {
        Ok(Ok(output)) => {
            let new_cli = find_tool("hotwave");
            let new_version = new_cli.as_ref().and_then(|p| cli_version(p));
            let installed = new_cli.is_some() || home_exists;
            let message = match (was_installed, new_version.as_deref()) {
                (true, Some(v)) => format!("HotWave 运行时已更新至 v{}", v),
                (false, Some(v)) => format!("HotWave 运行时安装完成（v{}）", v),
                (true, None) => "HotWave 运行时已安装/更新".to_string(),
                (false, None) => "HotWave 运行时安装完成".to_string(),
            };
            Ok(InstallResult {
                ok: true,
                installed,
                message,
                output,
            })
        }
        Ok(Err((code, output))) => Ok(InstallResult {
            ok: false,
            installed: was_installed,
            message: format!(
                "HotWave 安装/更新失败（npm 退出码：{}）",
                code.map(|c| c.to_string()).unwrap_or_else(|| "未知".to_string())
            ),
            output,
        }),
        Err(e) => Ok(InstallResult {
            ok: false,
            installed: was_installed,
            message: format!("HotWave 安装任务异常：{}", e),
            output: String::new(),
        }),
    }
}

// ============== 重启本机运行时 ==============

fn read_lock_pid(path: &Path) -> Option<u32> {
    let text = fs::read_to_string(path).ok()?;
    let v: Value = serde_json::from_str(&text).ok()?;
    v.get("pid")?.as_u64().map(|n| n as u32)
}

fn pid_alive(pid: u32) -> bool {
    #[cfg(unix)]
    {
        Command::new("kill")
            .args(["-0", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }
    #[cfg(windows)]
    {
        let mut cmd = Command::new("tasklist");
        cmd.args(["/FI", &format!("PID eq {}", pid), "/NH"]);
        hide_console_window(&mut cmd);
        cmd.output()
            .map(|o| String::from_utf8_lossy(&o.stdout).contains(&pid.to_string()))
            .unwrap_or(false)
    }
}

fn terminate_pid(pid: u32) {
    #[cfg(unix)]
    {
        let _ = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(windows)]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        hide_console_window(&mut cmd);
        let _ = cmd.output();
    }
}

#[cfg(target_os = "macos")]
fn macos_uid() -> Option<String> {
    let out = Command::new("id").arg("-u").output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// 该 pid 是否由 launchd 常驻服务 com.hotwave.runtime 托管（仅 macOS）。
#[cfg(target_os = "macos")]
fn launchd_hosts_pid(pid: u32) -> bool {
    let Some(uid) = macos_uid() else {
        return false;
    };
    let label = format!("gui/{}/com.hotwave.runtime", uid);
    match Command::new("launchctl").args(["print", &label]).output() {
        Ok(out) if out.status.success() => {
            String::from_utf8_lossy(&out.stdout).contains(&format!("pid = {}", pid))
        }
        _ => false,
    }
}

#[cfg(target_os = "macos")]
fn launchd_kickstart() -> bool {
    let Some(uid) = macos_uid() else {
        return false;
    };
    let label = format!("gui/{}/com.hotwave.runtime", uid);
    Command::new("launchctl")
        .args(["kickstart", "-k", &label])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn local_health_url(cfg: &Config) -> String {
    let view = read_env_view(cfg);
    let host = view
        .values
        .get("AGENT_RUNTIME_HOST")
        .cloned()
        .unwrap_or_else(|| "127.0.0.1".to_string());
    let port = view
        .values
        .get("AGENT_RUNTIME_PORT")
        .cloned()
        .unwrap_or_else(|| "8791".to_string());
    let connect_host = match host.as_str() {
        "0.0.0.0" | "::" | "[::]" => "127.0.0.1",
        other => other,
    };
    format!("http://{}:{}/api/health", connect_host, port)
}

fn read_log_tail(path: &Path, max_chars: usize) -> String {
    fs::read_to_string(path)
        .map(|s| tail_text(&s, max_chars))
        .unwrap_or_default()
}

fn spawn_hotwave_start(cli: &Path, log_path: &Path, home: &Path) -> Result<std::process::Child, String> {
    let log = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_path)
        .map_err(|e| format!("无法打开运行时日志 {}：{}", log_path.display(), e))?;
    let log_err = log
        .try_clone()
        .map_err(|e| format!("无法打开运行时日志：{}", e))?;
    let mut cmd = tool_command(cli, &["start"]);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::from(log))
        .stderr(Stdio::from(log_err))
        .current_dir(home);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // 不用 DETACHED_PROCESS（它会在子进程里新建控制台窗口）：
        // CREATE_NO_WINDOW 给 cmd/hotwave 一个隐藏的控制台，CREATE_NEW_PROCESS_GROUP 便于管理；
        // 桌面端退出后子进程依然存活（没有挂到会随父进程终止的 job 上）。
        cmd.creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);
    }
    cmd.spawn().map_err(|e| format!("启动 hotwave start 失败：{}", e))
}

/// 重启本机 HotWave 运行时（停止旧实例 → 用最新 .env 启动新实例 → 等待健康检查）。
/// 不依赖新版 CLI 的 restart 命令，兼容旧版 `hotwave start`。
#[tauri::command]
async fn restart_hotwave_runtime(state: State<'_, AppState>) -> Result<RuntimeActionResult, String> {
    let cfg = state.config.lock().unwrap().clone();
    let home = PathBuf::from(&cfg.home);
    let _ = fs::create_dir_all(home.join("logs"));
    let log_path = home.join("logs").join("desktop-runtime.log");
    let lock_path = home.join("runtime.lock");
    let old_pid = read_lock_pid(&lock_path).filter(|p| pid_alive(*p));
    let was_running = old_pid.is_some();
    let health_url = local_health_url(&cfg);

    let client = match reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(1))
        .timeout(Duration::from_secs(2))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return Ok(RuntimeActionResult {
                ok: false,
                message: format!("HTTP 客户端初始化失败：{}", e),
                output: String::new(),
            })
        }
    };

    #[cfg(target_os = "macos")]
    if let Some(pid) = old_pid {
        if launchd_hosts_pid(pid) {
            if !launchd_kickstart() {
                return Ok(RuntimeActionResult {
                    ok: false,
                    message: "launchd 重启失败，请在终端执行 hotwave restart".to_string(),
                    output: String::new(),
                });
            }
            for _ in 0..100 {
                let healthy = client
                    .get(&health_url)
                    .send()
                    .await
                    .map(|r| r.status().is_success())
                    .unwrap_or(false);
                let new_pid = read_lock_pid(&lock_path);
                if healthy && new_pid.is_some() && new_pid != Some(pid) {
                    return Ok(RuntimeActionResult {
                        ok: true,
                        message: "运行时已重启，新配置已生效".to_string(),
                        output: String::new(),
                    });
                }
                tokio::time::sleep(Duration::from_millis(300)).await;
            }
            let tail = read_log_tail(&log_path, 800);
            return Ok(RuntimeActionResult {
                ok: false,
                message: "已触发 launchd 重启，但未等到新实例就绪，请查看日志".to_string(),
                output: tail,
            });
        }
    }

    // 先确认能启动新实例，再停止旧实例，避免“旧实例已停但新实例起不来”
    let node_version = detect_node_version();
    if !node_version_supported(node_version.as_deref()) {
        return Ok(RuntimeActionResult {
            ok: false,
            message: node_version_requirement_message(node_version.as_deref()),
            output: String::new(),
        });
    }

    let Some(cli) = find_tool("hotwave") else {
        return Ok(RuntimeActionResult {
            ok: false,
            message: "未找到 hotwave 命令，无法重启运行时。请先安装/更新 HotWave 运行时，或在终端执行 hotwave restart".to_string(),
            output: String::new(),
        });
    };

    if let Some(pid) = old_pid {
        terminate_pid(pid);
        let deadline = Instant::now() + Duration::from_secs(10);
        while pid_alive(pid) && Instant::now() < deadline {
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        if pid_alive(pid) {
            return Ok(RuntimeActionResult {
                ok: false,
                message: format!(
                    "旧运行时（pid={}）未能在 10 秒内停止，请稍后重试或手动结束该进程",
                    pid
                ),
                output: String::new(),
            });
        }
    }

    let mut child = match spawn_hotwave_start(&cli, &log_path, &home) {
        Ok(c) => c,
        Err(e) => {
            return Ok(RuntimeActionResult {
                ok: false,
                message: e,
                output: String::new(),
            })
        }
    };

    for _ in 0..110 {
        if let Ok(Some(status)) = child.try_wait() {
            let tail = read_log_tail(&log_path, 800);
            return Ok(RuntimeActionResult {
                ok: false,
                message: format!(
                    "运行时启动失败（退出码 {}），请查看日志：{}",
                    status.code().map(|c| c.to_string()).unwrap_or_else(|| "未知".to_string()),
                    log_path.display()
                ),
                output: tail,
            });
        }
        let healthy = client
            .get(&health_url)
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false);
        if healthy {
            return Ok(RuntimeActionResult {
                ok: true,
                message: if was_running {
                    "运行时已重启，新配置已生效".to_string()
                } else {
                    "运行时已启动，已连接".to_string()
                },
                output: String::new(),
            });
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
    }

    let tail = read_log_tail(&log_path, 800);
    Ok(RuntimeActionResult {
        ok: false,
        message: format!("启动运行时超时，请查看日志：{}", log_path.display()),
        output: tail,
    })
}

// ============== ~/.hotwave/.env 读写（与核心 common/env-file.ts 语义一致） ==============

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct EnvConfigView {
    file: String,
    exists: bool,
    /// 非敏感配置的生效值；敏感项不回传 WebView，只在 set_keys 里体现是否已设置
    values: HashMap<String, String>,
    set_keys: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct EnvWriteResult {
    changed: Vec<String>,
    file: String,
}

struct ParsedEnvLine {
    key: String,
    value: String,
    commented: bool,
}

/// 与核心 src/common/config-registry.ts 中 kind=secret 的项保持一致
fn is_secret_key(key: &str) -> bool {
    matches!(
        key,
        "HOTWAVE_GW_TOKEN"
            | "ANTHROPIC_API_KEY"
            | "OPENAI_API_KEY"
            | "STOCK_ACCOUNT_PASSWORD"
            | "TELEGRAM_BOT_TOKEN"
            | "FEISHU_APP_SECRET"
            | "FEISHU_VERIFICATION_TOKEN"
            | "FEISHU_ENCRYPT_KEY"
            | "DINGTALK_CLIENT_SECRET"
            | "WECHAT_BOT_TOKEN"
    )
}

fn strip_inline_comment(s: &str) -> String {
    let bytes = s.as_bytes();
    for i in 1..bytes.len() {
        if bytes[i] == b'#' && (bytes[i - 1] == b' ' || bytes[i - 1] == b'\t') {
            return s[..i - 1].to_string();
        }
    }
    s.to_string()
}

/// 去掉值后面的行内注释；引号包裹的值保留引号内的全部内容（包括 #）。
fn clean_env_raw_value(value: &str) -> String {
    let t = value.trim();
    let bytes = t.as_bytes();
    if bytes.first().map(|b| *b == b'"' || *b == b'\'').unwrap_or(false) {
        let quote = bytes[0];
        let mut escaped = false;
        for (i, b) in bytes.iter().enumerate().skip(1) {
            if quote == b'"' && *b == b'\\' && !escaped {
                escaped = true;
                continue;
            }
            if *b == quote && !escaped {
                return t[..=i].to_string();
            }
            escaped = false;
        }
        return t.to_string();
    }
    strip_inline_comment(t)
}

fn unquote_env_value(value: &str) -> String {
    let v = value.trim();
    if v.len() >= 2 {
        let bytes = v.as_bytes();
        let first = bytes[0];
        let last = bytes[v.len() - 1];
        if (first == b'"' && last == b'"') || (first == b'\'' && last == b'\'') {
            let inner = &v[1..v.len() - 1];
            return inner.replace("\\\"", "\"").replace("\\\\", "\\");
        }
    }
    v.to_string()
}

fn parse_env_line(line: &str) -> Option<ParsedEnvLine> {
    let trimmed = line.trim_start();
    let (commented, rest) = match trimmed.strip_prefix('#') {
        Some(r) => (true, r.trim_start()),
        None => (false, trimmed),
    };
    let (raw_key, raw_value) = rest.split_once('=')?;
    let key = raw_key.trim();
    if key.is_empty()
        || !key
            .chars()
            .next()
            .map(|c| c.is_ascii_alphabetic() || c == '_')
            .unwrap_or(false)
        || !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        return None;
    }
    let cleaned = clean_env_raw_value(raw_value);
    Some(ParsedEnvLine {
        key: key.to_string(),
        value: unquote_env_value(&cleaned),
        commented,
    })
}

fn escape_env_value(value: &str) -> String {
    let plain = !value.is_empty()
        && value
            .chars()
            .all(|c| !c.is_whitespace() && !matches!(c, '#' | '"' | '\'' | '`'));
    if plain {
        value.to_string()
    } else {
        format!(
            "\"{}\"",
            value.replace('\\', "\\\\").replace('"', "\\\"")
        )
    }
}

fn env_file_path(cfg: &Config) -> PathBuf {
    PathBuf::from(&cfg.home).join(".env")
}

fn read_env_view(cfg: &Config) -> EnvConfigView {
    let path = env_file_path(cfg);
    let content = fs::read_to_string(&path);
    let exists = content.is_ok();
    let content = content.unwrap_or_default();
    let mut values: HashMap<String, String> = HashMap::new();
    let mut set_keys: Vec<String> = Vec::new();
    for line in content.split('\n') {
        if let Some(parsed) = parse_env_line(line) {
            if !parsed.commented {
                if !set_keys.contains(&parsed.key) {
                    set_keys.push(parsed.key.clone());
                }
                if !is_secret_key(&parsed.key) {
                    values.insert(parsed.key, parsed.value);
                }
            }
        }
    }
    set_keys.sort();
    EnvConfigView {
        file: path.to_string_lossy().to_string(),
        exists,
        values,
        set_keys,
    }
}

fn validate_env_key(key: &str) -> Result<(), String> {
    if key.is_empty()
        || !key
            .chars()
            .next()
            .map(|c| c.is_ascii_alphabetic() || c == '_')
            .unwrap_or(false)
        || !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        return Err(format!("非法配置项名称：{}", key));
    }
    Ok(())
}

fn write_env_file(
    cfg: &Config,
    updates: HashMap<String, String>,
    removals: Vec<String>,
) -> Result<EnvWriteResult, String> {
    let path = env_file_path(cfg);
    let content = fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<String> = content.split('\n').map(|s| s.to_string()).collect();
    if lines.is_empty() {
        lines.push(String::new());
    }
    let mut changed: Vec<String> = Vec::new();

    let mut ordered_updates: Vec<(String, String)> = updates.into_iter().collect();
    ordered_updates.sort_by(|a, b| a.0.cmp(&b.0));
    for (key, value) in ordered_updates {
        validate_env_key(&key)?;
        let rendered = format!("{}={}", key, escape_env_value(&value));
        let mut active_idx: Option<usize> = None;
        let mut commented_idx: Option<usize> = None;
        for (i, line) in lines.iter().enumerate() {
            if let Some(parsed) = parse_env_line(line) {
                if parsed.key == key {
                    if parsed.commented {
                        commented_idx = Some(i);
                    } else {
                        active_idx = Some(i);
                    }
                }
            }
        }
        if let Some(i) = active_idx {
            if lines[i] != rendered {
                changed.push(key.clone());
            }
            lines[i] = rendered;
        } else if let Some(i) = commented_idx {
            lines[i] = rendered;
            changed.push(key.clone());
        } else {
            let last_empty = lines.last().map(|l| l.is_empty()).unwrap_or(false);
            if last_empty {
                if let Some(last) = lines.last_mut() {
                    *last = rendered;
                }
            } else {
                lines.push(rendered);
            }
            lines.push(String::new());
            changed.push(key.clone());
        }
    }

    for key in removals {
        validate_env_key(&key)?;
        for line in lines.iter_mut() {
            if let Some(parsed) = parse_env_line(line) {
                if parsed.key == key && !parsed.commented {
                    *line = format!("# {}", line.trim());
                    changed.push(key.clone());
                    break;
                }
            }
        }
    }

    let mut body = lines.join("\n");
    while body.contains("\n\n\n") {
        body = body.replace("\n\n\n", "\n\n");
    }
    if !body.ends_with('\n') {
        body.push('\n');
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建配置目录失败：{}", e))?;
    }
    fs::write(&path, body).map_err(|e| format!("写入 {} 失败：{}", path.display(), e))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(EnvWriteResult {
        changed,
        file: path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn read_hotwave_env(state: State<'_, AppState>) -> EnvConfigView {
    let cfg = state.config.lock().unwrap().clone();
    read_env_view(&cfg)
}

#[tauri::command]
fn write_hotwave_env(
    state: State<'_, AppState>,
    updates: HashMap<String, String>,
    removals: Vec<String>,
) -> Result<EnvWriteResult, String> {
    let cfg = state.config.lock().unwrap().clone();
    write_env_file(&cfg, updates, removals)
}

fn main() {
    tauri::Builder::default()
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            api_request,
            start_sse,
            stop_sse,
            check_hotwave,
            install_hotwave,
            read_hotwave_env,
            write_hotwave_env,
            restart_hotwave_runtime
        ])
        .run(tauri::generate_context!())
        .expect("error while running HotWave Desktop");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sse_frame_parses_event_and_data() {
        let frame = parse_sse_frame(b"event: delta\ndata: {\"content\":\"hi\"}").unwrap();
        assert_eq!(frame.event, "delta");
        assert_eq!(frame.data, "{\"content\":\"hi\"}");
    }

    #[test]
    fn sse_heartbeat_is_ignored() {
        assert!(parse_sse_frame(b": hb").is_none());
    }

    #[test]
    fn sse_multiline_data_joined() {
        let frame = parse_sse_frame(b"event: x\ndata: a\ndata: b").unwrap();
        assert_eq!(frame.data, "a\nb");
    }

    #[test]
    fn frame_boundary_found() {
        assert_eq!(find_frame_end(b"event: a\ndata: 1\n\nevent: b"), Some(16));
    }

    #[test]
    fn url_build_with_query() {
        let q = json!({ "limit": 50, "symbol": "000001" });
        let url = build_url("http://127.0.0.1:8791/", "api/stock/kline", Some(&q)).unwrap();
        assert!(url.as_str().starts_with("http://127.0.0.1:8791/api/stock/kline?"));
        assert!(url.as_str().contains("limit=50"));
    }

    #[test]
    fn windows_batch_command_line_quotes_tool_path_only_once() {
        // 带空格路径：最外层给 cmd /S 剥，内层包住工具路径；不能在引号前加反斜杠
        let line = windows_batch_command_line(
            Path::new(r"C:\Program Files\nodejs\hotwave.cmd"),
            &["start"],
        );
        assert_eq!(line, "\"\"C:\\Program Files\\nodejs\\hotwave.cmd\" start\"");
        assert!(!line.contains("\\\""));
        // 无空格路径：整个命令包一层外层引号即可
        let line = windows_batch_command_line(
            Path::new(r"C:\Users\me\AppData\Roaming\npm\hotwave.cmd"),
            &["--version"],
        );
        assert_eq!(
            line,
            "\"C:\\Users\\me\\AppData\\Roaming\\npm\\hotwave.cmd --version\""
        );
    }

    #[test]
    fn cmd_quote_arg_handles_spaces_and_meta_chars() {
        assert_eq!(cmd_quote_arg("start"), "start");
        assert_eq!(cmd_quote_arg("C:\\Program Files\\nodejs"), "\"C:\\Program Files\\nodejs\"");
        assert_eq!(cmd_quote_arg("a&b"), "\"a&b\"");
        assert_eq!(cmd_quote_arg(""), "\"\"");
        // 内部双引号用 "" 表示，不能变成反斜杠转义
        assert_eq!(cmd_quote_arg("say \"hi\""), "\"say \"\"hi\"\"\"");
        let line = windows_batch_command_line(
            Path::new(r"C:\Program Files\nodejs\npm.cmd"),
            &[
                "install",
                "-g",
                "hotwave@latest",
                "--registry=https://registry.npmmirror.com",
            ],
        );
        assert_eq!(
            line,
            "\"\"C:\\Program Files\\nodejs\\npm.cmd\" install -g hotwave@latest --registry=https://registry.npmmirror.com\""
        );
    }

    #[test]
    fn env_file_parsing_keeps_quoted_values() {
        let dir = std::env::temp_dir().join(format!("hw-desktop-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join(".env");
        std::fs::write(&file, "# c\nHOTWAVE_GW_TOKEN=\"abc\"\nexport AGENT_RUNTIME_PORT=8791\n").unwrap();
        let env = read_env_file(&file);
        assert_eq!(env.get("HOTWAVE_GW_TOKEN").map(|s| s.as_str()), Some("abc"));
        assert_eq!(env.get("AGENT_RUNTIME_PORT").map(|s| s.as_str()), Some("8791"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn test_cfg(home: &std::path::Path) -> Config {
        Config {
            base_url: "http://127.0.0.1:8791".into(),
            token: String::new(),
            home: home.to_string_lossy().to_string(),
            token_source: "none".into(),
        }
    }

    #[test]
    fn env_read_filters_secrets_and_keeps_set_keys() {
        let dir = std::env::temp_dir().join(format!("hw-env-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join(".env"),
            "# HOTWAVE_PROVIDER=anthropic\nTRADE_MODE=paper\nHOTWAVE_GW_TOKEN=\"secret\"\n",
        )
        .unwrap();
        let view = read_env_view(&test_cfg(&dir));
        assert!(view.exists);
        assert_eq!(view.values.get("TRADE_MODE").map(|s| s.as_str()), Some("paper"));
        assert!(view.values.get("HOTWAVE_PROVIDER").is_none());
        assert!(!view.values.contains_key("HOTWAVE_GW_TOKEN"));
        assert!(view.set_keys.contains(&"HOTWAVE_GW_TOKEN".to_string()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn env_write_updates_commented_line_and_unset_comments_out() {
        let dir = std::env::temp_dir().join(format!("hw-env-test-w-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join(".env"),
            "# HotWave 配置\n# TRADE_MODE=paper\nOTHER=1\n",
        )
        .unwrap();
        let cfg = test_cfg(&dir);
        let mut updates = HashMap::new();
        updates.insert("TRADE_MODE".to_string(), "live".to_string());
        updates.insert("AGENT_MAX_TURNS".to_string(), "8".to_string());
        write_env_file(&cfg, updates, vec![]).unwrap();
        let content = std::fs::read_to_string(dir.join(".env")).unwrap();
        assert!(content.contains("# HotWave 配置"));
        assert!(content.contains("\nTRADE_MODE=live\n"));
        assert!(content.contains("OTHER=1"));
        assert!(content.contains("AGENT_MAX_TURNS=8"));
        write_env_file(&cfg, HashMap::new(), vec!["OTHER".to_string()]).unwrap();
        let content = std::fs::read_to_string(dir.join(".env")).unwrap();
        assert!(content.contains("# OTHER=1"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn env_write_quotes_values_with_spaces() {
        let dir = std::env::temp_dir().join(format!("hw-env-test-q-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(".env"), "").unwrap();
        let cfg = test_cfg(&dir);
        let mut updates = HashMap::new();
        updates.insert("AGENT_SYSTEM_PROMPT".to_string(), "你是 A 股分析师 # 1".to_string());
        write_env_file(&cfg, updates, vec![]).unwrap();
        let view = read_env_view(&cfg);
        assert_eq!(
            view.values.get("AGENT_SYSTEM_PROMPT").map(|s| s.as_str()),
            Some("你是 A 股分析师 # 1")
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn clean_version_parses_cli_and_npm_output() {
        assert_eq!(clean_version("\"0.2.1\"\n").as_deref(), Some("0.2.1"));
        assert_eq!(clean_version("v1.2.3").as_deref(), Some("1.2.3"));
        assert_eq!(clean_version("hotwave 0.2.1"), None);
        assert_eq!(clean_version(""), None);
    }

    #[test]
    fn node_version_requires_22_12_or_newer() {
        assert_eq!(node_version_parts("v20.13.1"), Some((20, 13)));
        assert_eq!(node_version_parts("24.24.0"), Some((24, 24)));
        assert_eq!(node_version_parts("not-a-version"), None);
        assert_eq!(node_version_supported(Some("v20.13.1")), false);
        assert_eq!(node_version_supported(Some("v22.0.0")), false);
        assert_eq!(node_version_supported(Some("v22.11.0")), false);
        assert_eq!(node_version_supported(Some("v22.12.0")), true);
        assert_eq!(node_version_supported(Some("v24.24.0")), true);
        assert_eq!(node_version_supported(None), false);
        assert!(node_version_requirement_message(Some("v20.13.1")).contains("22.12"));
        assert!(node_version_requirement_message(None).contains("Node.js 22.12"));
    }

    #[test]
    fn compare_versions_orders_release_numbers() {
        assert_eq!(compare_versions("0.2.6", "0.2.5"), Ordering::Greater);
        assert_eq!(compare_versions("0.2.5", "0.2.5"), Ordering::Equal);
        assert_eq!(compare_versions("0.2.4", "0.2.5"), Ordering::Less);
        assert_eq!(compare_versions("v0.10.0", "0.9.9"), Ordering::Greater);
        assert_eq!(compare_versions("0.2.6-rc.1", "0.2.6"), Ordering::Less);
        assert_eq!(compare_versions("0.2.6-rc.2", "0.2.6-rc.1"), Ordering::Greater);
    }
}
