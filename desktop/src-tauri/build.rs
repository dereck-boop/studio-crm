fn main() {
    // The CRM pages (a remote site) may call only these three app commands; see capabilities/crm.json.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&["desktop_status", "print_page", "open_external"]),
        ),
    )
    .expect("failed to run tauri-build");
}
