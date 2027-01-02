fn main() {
    // The CRM pages (a remote site) may call only the commands in capabilities/crm.json; the local
    // "Masters from WaveLab" window only those in capabilities/masters.json.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "desktop_status",
                "print_page",
                "open_external",
                "masters_pending",
                "masters_upload",
                "masters_skip",
                "masters_settings",
                "masters_choose_folder",
                "masters_set_password",
                "masters_set_enabled",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
