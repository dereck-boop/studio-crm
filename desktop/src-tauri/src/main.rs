// Quiethouse CRM for Mac: a native window around crm.quiet.house with a menu bar timer,
// alerts for new notifications, a Dock badge, keyboard shortcuts and "Open at login".
// The CRM itself (data, client pages, Stripe, emails) stays on the server; this app adds no data of its own.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use tauri::menu::{CheckMenuItem, Menu, MenuBuilder, MenuItem, SubmenuBuilder};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::webview::DownloadEvent;
#[cfg(target_os = "macos")]
use tauri::RunEvent;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

const CRM_HOST: &str = "crm.quiet.house";
const CRM_URL: &str = "https://crm.quiet.house";
const TRAY_ID: &str = "crm-tray";

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Note {
    id: String,
    title: String,
    href: String,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Timer {
    started_ms: f64,
    title: String,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Status {
    signed_in: bool,
    unread: i64,
    notifications: Vec<Note>,
    timer: Option<Timer>,
}

#[derive(Default)]
struct State {
    /// Notification ids already seen, so each one alerts once. None until the first status arrives,
    /// so opening the app doesn't replay every old unread notification as an alert.
    seen: Mutex<Option<HashSet<String>>>,
    last: Mutex<Option<Status>>,
}

fn crm_url(path: &str) -> Url {
    let path = if path.starts_with('/') { path.to_string() } else { format!("/{path}") };
    Url::parse(&format!("{CRM_URL}{path}")).expect("valid CRM url")
}

fn is_crm(url: &Url) -> bool {
    url.host_str() == Some(CRM_HOST) && url.scheme() == "https"
}

fn is_app_page(url: &Url) -> bool {
    // The bundled "Opening… / can't reach" page.
    matches!(url.scheme(), "tauri" | "about" | "data") || url.host_str() == Some("tauri.localhost")
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn show_main(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn go(app: &AppHandle, path: &str) {
    show_main(app);
    if let Some(w) = main_window(app) {
        let _ = w.navigate(crm_url(path));
    }
}

fn run_js(app: &AppHandle, js: &str) {
    if let Some(w) = main_window(app) {
        let _ = w.eval(js);
    }
}

fn open_in_browser(app: &AppHandle, url: &str) {
    let _ = app.opener().open_url(url, None::<&str>);
}

fn now_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

fn elapsed(started_ms: f64) -> String {
    let secs = ((now_ms() - started_ms) / 1000.0).max(0.0) as u64;
    format!("{}:{:02}:{:02}", secs / 3600, (secs / 60) % 60, secs % 60)
}

fn short(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        s.to_string()
    } else {
        format!("{}…", s.chars().take(max - 1).collect::<String>())
    }
}

/// The menu under the menu bar icon, rebuilt whenever the status changes.
fn tray_menu(app: &AppHandle, status: Option<&Status>) -> tauri::Result<Menu<Wry>> {
    let mut m = MenuBuilder::new(app);
    match status {
        Some(s) if s.signed_in => {
            if let Some(t) = &s.timer {
                m = m
                    .item(&MenuItem::with_id(app, "noop", format!("Timer: {}", short(&t.title, 40)), false, None::<&str>)?)
                    .item(&MenuItem::with_id(app, "stop-timer", "Stop timer", true, None::<&str>)?)
                    .separator();
            }
            for n in s.notifications.iter().take(5) {
                m = m.item(&MenuItem::with_id(app, format!("go:{}", n.href), short(&n.title, 50), true, None::<&str>)?);
            }
            let label = if s.unread > 0 { format!("All notifications ({} new)", s.unread) } else { "Notifications".into() };
            m = m.item(&MenuItem::with_id(app, "go:/notifications", label, true, None::<&str>)?).separator();
        }
        Some(_) => {
            m = m.item(&MenuItem::with_id(app, "go:/login", "Sign in…", true, None::<&str>)?).separator();
        }
        None => {}
    }
    let at_login = app.autolaunch().is_enabled().unwrap_or(false);
    m.item(&MenuItem::with_id(app, "show", "Open Quiethouse CRM", true, None::<&str>)?)
        .item(&MenuItem::with_id(app, "go:/bookings/new", "New booking", true, None::<&str>)?)
        .item(&MenuItem::with_id(app, "go:/time", "Time", true, None::<&str>)?)
        .separator()
        .item(&CheckMenuItem::with_id(app, "autostart", "Open at login", true, at_login, None::<&str>)?)
        .item(&MenuItem::with_id(app, "quit", "Quit Quiethouse CRM", true, None::<&str>)?)
        .build()
}

fn tray(app: &AppHandle) -> Option<TrayIcon> {
    app.tray_by_id(TRAY_ID)
}

fn refresh_tray(app: &AppHandle) {
    let last = app.state::<State>().last.lock().unwrap().clone();
    if let (Some(t), Ok(menu)) = (tray(app), tray_menu(app, last.as_ref())) {
        let _ = t.set_menu(Some(menu));
    }
}

/// Called by the CRM page every 30 seconds (and after clicks) with what /api/desktop/status said.
#[tauri::command]
fn desktop_status(app: AppHandle, window: WebviewWindow, status: Status) {
    if !window.url().map(|u| is_crm(&u)).unwrap_or(false) {
        return;
    }
    let state = app.state::<State>();

    // Alerts for notifications that weren't there last time.
    {
        let mut seen = state.seen.lock().unwrap();
        let ids: HashSet<String> = status.notifications.iter().map(|n| n.id.clone()).collect();
        if let Some(prev) = seen.as_mut() {
            for n in status.notifications.iter().filter(|n| !prev.contains(&n.id)) {
                let _ = app.notification().builder().title("Quiethouse CRM").body(&n.title).show();
            }
            prev.extend(ids);
        } else if status.signed_in {
            *seen = Some(ids);
        }
    }

    let badge = if status.signed_in && status.unread > 0 { Some(status.unread) } else { None };
    let _ = window.set_badge_count(badge);

    let changed = {
        let mut last = state.last.lock().unwrap();
        let key = |s: &Status| {
            (
                s.signed_in,
                s.unread,
                s.notifications.iter().map(|n| n.id.clone()).collect::<Vec<_>>(),
                s.timer.as_ref().map(|t| (t.started_ms as i64, t.title.clone())),
            )
        };
        let changed = last.as_ref().map(|l| key(l) != key(&status)).unwrap_or(true);
        *last = Some(status);
        changed
    };
    if changed {
        refresh_tray(&app);
    }
}

#[tauri::command]
fn print_page(window: WebviewWindow) {
    let _ = window.print();
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) {
    if let Ok(u) = Url::parse(&url) {
        if matches!(u.scheme(), "https" | "http" | "mailto" | "tel" | "sms") {
            open_in_browser(&app, u.as_str());
        }
    }
}

/// A free spot in ~/Downloads: "name.csv", then "name (1).csv", …
fn download_path(app: &AppHandle, suggested: &std::path::Path) -> PathBuf {
    let dir = app.path().download_dir().unwrap_or_else(|_| std::env::temp_dir());
    let name = suggested.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "download".into());
    let p = std::path::Path::new(&name);
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "download".into());
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let mut path = dir.join(&name);
    let mut i = 1;
    while path.exists() {
        path = dir.join(format!("{stem} ({i}){ext}"));
        i += 1;
    }
    path
}

fn app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(app)?;
    let go_menu = SubmenuBuilder::new(app, "Go")
        .item(&MenuItem::with_id(app, "go:/dashboard", "Dashboard", true, Some("CmdOrCtrl+1"))?)
        .item(&MenuItem::with_id(app, "go:/bookings", "Bookings", true, Some("CmdOrCtrl+2"))?)
        .item(&MenuItem::with_id(app, "go:/projects", "Projects", true, Some("CmdOrCtrl+3"))?)
        .item(&MenuItem::with_id(app, "go:/invoices", "Invoices", true, Some("CmdOrCtrl+4"))?)
        .item(&MenuItem::with_id(app, "go:/contacts", "Contacts", true, Some("CmdOrCtrl+5"))?)
        .item(&MenuItem::with_id(app, "go:/time", "Time", true, Some("CmdOrCtrl+6"))?)
        .item(&MenuItem::with_id(app, "go:/notifications", "Notifications", true, Some("CmdOrCtrl+7"))?)
        .separator()
        .item(&MenuItem::with_id(app, "go:/bookings/new", "New booking", true, Some("CmdOrCtrl+N"))?)
        .separator()
        .item(&MenuItem::with_id(app, "back", "Back", true, Some("CmdOrCtrl+["))?)
        .item(&MenuItem::with_id(app, "forward", "Forward", true, Some("CmdOrCtrl+]"))?)
        .item(&MenuItem::with_id(app, "reload", "Reload", true, Some("CmdOrCtrl+R"))?)
        .item(&MenuItem::with_id(app, "copy-link", "Copy page link", true, Some("CmdOrCtrl+Shift+C"))?)
        .item(&MenuItem::with_id(app, "open-browser", "Open page in browser", true, Some("CmdOrCtrl+Shift+O"))?)
        .separator()
        .item(&MenuItem::with_id(app, "print", "Print…", true, Some("CmdOrCtrl+P"))?)
        .build()?;
    // Before the Window and Help menus.
    let at = menu.items()?.len().saturating_sub(2);
    menu.insert(&go_menu, at)?;
    Ok(menu)
}

fn on_menu(app: &AppHandle, id: &str) {
    if let Some(path) = id.strip_prefix("go:") {
        return go(app, path);
    }
    match id {
        "show" => show_main(app),
        "stop-timer" => run_js(app, "window.__crmDesktop && window.__crmDesktop.stopTimer()"),
        "back" => run_js(app, "history.back()"),
        "forward" => run_js(app, "history.forward()"),
        "reload" => run_js(app, "location.reload()"),
        "print" => {
            if let Some(w) = main_window(app) {
                let _ = w.print();
            }
        }
        "copy-link" => run_js(app, "navigator.clipboard && navigator.clipboard.writeText(location.href)"),
        "open-browser" => {
            if let Some(u) = main_window(app).and_then(|w| w.url().ok()).filter(is_crm) {
                open_in_browser(app, u.as_str());
            }
        }
        "autostart" => {
            let al = app.autolaunch();
            let _ = if al.is_enabled().unwrap_or(false) { al.disable() } else { al.enable() };
            refresh_tray(app);
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

fn build_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let nav_app = app.clone();
    let dl_app = app.clone();
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Quiethouse CRM")
        .inner_size(1360.0, 900.0)
        .min_inner_size(900.0, 600.0)
        .initialization_script(include_str!("inject.js"))
        .on_navigation(move |url| {
            if is_crm(url) || is_app_page(url) {
                return true;
            }
            // Anything else (Stripe, Google sign-in, review.quiet.house, mailto:) opens in the default browser.
            open_in_browser(&nav_app, url.as_str());
            false
        })
        .on_download(move |_webview, event| {
            match event {
                DownloadEvent::Requested { destination, .. } => {
                    *destination = download_path(&dl_app, destination);
                }
                DownloadEvent::Finished { path, success, .. } => {
                    let body = match (success, path) {
                        (true, Some(p)) => format!("Saved {} to Downloads", p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()),
                        (true, None) => "Download finished".into(),
                        (false, _) => "Download failed".into(),
                    };
                    let _ = dl_app.notification().builder().title("Quiethouse CRM").body(body).show();
                }
                _ => {}
            }
            true
        })
        .build()
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .manage(State::default())
        .menu(|app| app_menu(app))
        .on_menu_event(|app, e| on_menu(app, e.id().as_ref()))
        .invoke_handler(tauri::generate_handler![desktop_status, print_page, open_external])
        .setup(|app| {
            let handle = app.handle().clone();
            let window = build_window(&handle)?;

            // Closing the window keeps the app (and the menu bar timer) running; the Dock icon brings it back.
            let w = window.clone();
            window.on_window_event(move |e| {
                if let WindowEvent::CloseRequested { api, .. } = e {
                    api.prevent_close();
                    let _ = w.hide();
                }
            });

            let mut tb = TrayIconBuilder::with_id(TRAY_ID)
                .tooltip("Quiethouse CRM")
                .menu(&tray_menu(&handle, None)?)
                .show_menu_on_left_click(true);
            if let Some(icon) = handle.default_window_icon() {
                tb = tb.icon(icon.clone());
            }
            tb.build(&handle)?;

            // Menu bar clock for the running timer.
            let tick = handle.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(1));
                let title = tick
                    .state::<State>()
                    .last
                    .lock()
                    .unwrap()
                    .as_ref()
                    .and_then(|s| s.timer.as_ref().map(|t| elapsed(t.started_ms)));
                if let Some(t) = tray(&tick) {
                    let _ = t.set_title(title.as_deref());
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while starting Quiethouse CRM")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let RunEvent::Reopen { .. } = event {
                show_main(app);
            }
            let _ = (app, &event);
        });
}
