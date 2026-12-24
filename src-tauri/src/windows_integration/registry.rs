#[cfg(windows)]
use winreg::enums::*;
#[cfg(windows)]
use winreg::RegKey;

#[cfg(windows)]
extern "system" {
    fn SHChangeNotify(
        w_event_id: i32,
        u_flags: u32,
        dw_item1: *const std::ffi::c_void,
        dw_item2: *const std::ffi::c_void,
    );
}

#[cfg(windows)]
fn resolve_file_icon_value(exe_path_buf: &std::path::Path, icon_name: &str, exe_path: &str) -> String {
    if let Some(exe_dir) = exe_path_buf.parent() {
        let candidates = [
            exe_dir.join("icons").join(icon_name),
            exe_dir.join(icon_name),
            // Dev mode fallback: target/debug/mdseeker.exe -> src-tauri/icons/<icon_name>
            exe_dir
                .parent()
                .and_then(|p| p.parent())
                .map(|p| p.join("icons").join(icon_name))
                .unwrap_or_default(),
        ];
        for candidate in candidates {
            if !candidate.as_os_str().is_empty() && candidate.is_file() {
                return format!("\"{}\",0", candidate.to_string_lossy());
            }
        }
    }
    format!("\"{}\",0", exe_path)
}

/// Registers MDSeeker in the Windows Current User registry as a default application
/// capable of handling .md, .markdown, and .json documents with distinct file icons.
///
/// Configures:
/// 1. HKCU\Software\RegisteredApplications (Windows Settings > Default Apps capability probe)
/// 2. HKCU\Software\MDSeeker\Capabilities (Metadata, FileAssociations, and MimeAssociations)
/// 3. HKCU\Software\Classes\MDSeeker.Document (ProgID with shell\open\command)
/// 4. HKCU\Software\Classes\.md\OpenWithProgids and .markdown\OpenWithProgids
/// 5. HKCU\Software\Classes\Applications\MDSeeker.exe (SupportedTypes and Open With registration)
#[cfg(windows)]
pub fn register_windows_default_app() -> Result<(), String> {
    let exe_path_buf = std::env::current_exe()
        .map_err(|e| format!("Failed to determine current executable path: {}", e))?;
    let exe_path = exe_path_buf.to_string_lossy().to_string();

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let software = hkcu
        .open_subkey_with_flags("Software", KEY_ALL_ACCESS)
        .map_err(|e| format!("Failed to open HKCU\\Software: {}", e))?;

    // 1. HKCU\Software\RegisteredApplications
    let (registered_apps, _) = software
        .create_subkey("RegisteredApplications")
        .map_err(|e| {
            format!(
                "Failed to access HKCU\\Software\\RegisteredApplications: {}",
                e
            )
        })?;
    registered_apps
        .set_value("MDSeeker", &"Software\\MDSeeker\\Capabilities")
        .map_err(|e| format!("Failed to register in RegisteredApplications: {}", e))?;

    // 2. HKCU\Software\MDSeeker\Capabilities
    let (mdseeker_root, _) = software
        .create_subkey("MDSeeker")
        .map_err(|e| format!("Failed to create HKCU\\Software\\MDSeeker: {}", e))?;
    let (capabilities, _) = mdseeker_root
        .create_subkey("Capabilities")
        .map_err(|e| format!("Failed to create MDSeeker Capabilities: {}", e))?;

    capabilities
        .set_value("ApplicationName", &"MDSeeker")
        .map_err(|e| format!("Failed to set ApplicationName: {}", e))?;
    capabilities
        .set_value(
            "ApplicationDescription",
            &"Lightweight, blazing-fast Markdown viewer for Windows",
        )
        .map_err(|e| format!("Failed to set ApplicationDescription: {}", e))?;
    capabilities
        .set_value("ApplicationIcon", &format!("\"{}\",0", exe_path))
        .map_err(|e| format!("Failed to set ApplicationIcon: {}", e))?;

    let md_icon_value = resolve_file_icon_value(&exe_path_buf, "md-file.ico", &exe_path);
    let mdx_icon_value = resolve_file_icon_value(&exe_path_buf, "mdx-file.ico", &exe_path);
    let json_icon_value = resolve_file_icon_value(&exe_path_buf, "json-file.ico", &exe_path);
    let csv_icon_value = resolve_file_icon_value(&exe_path_buf, "csv-file.ico", &exe_path);
    let svg_icon_value = resolve_file_icon_value(&exe_path_buf, "svg-file.ico", &exe_path);

    let (file_assoc, _) = capabilities
        .create_subkey("FileAssociations")
        .map_err(|e| format!("Failed to create FileAssociations: {}", e))?;
    file_assoc
        .set_value(".md", &"MDSeeker.Document")
        .map_err(|e| format!("Failed to set .md association: {}", e))?;
    file_assoc
        .set_value(".markdown", &"MDSeeker.Document")
        .map_err(|e| format!("Failed to set .markdown association: {}", e))?;
    file_assoc
        .set_value(".mdx", &"MDSeeker.MdxDocument")
        .map_err(|e| format!("Failed to set .mdx association: {}", e))?;
    file_assoc
        .set_value(".json", &"MDSeeker.JsonDocument")
        .map_err(|e| format!("Failed to set .json association: {}", e))?;
    file_assoc
        .set_value(".csv", &"MDSeeker.CsvDocument")
        .map_err(|e| format!("Failed to set .csv association: {}", e))?;
    file_assoc
        .set_value(".svg", &"MDSeeker.SvgDocument")
        .map_err(|e| format!("Failed to set .svg association: {}", e))?;

    let (mime_assoc, _) = capabilities
        .create_subkey("MimeAssociations")
        .map_err(|e| format!("Failed to create MimeAssociations: {}", e))?;
    mime_assoc
        .set_value("text/markdown", &"MDSeeker.Document")
        .map_err(|e| format!("Failed to set MIME association: {}", e))?;
    mime_assoc
        .set_value("text/mdx", &"MDSeeker.MdxDocument")
        .map_err(|e| format!("Failed to set MDX MIME association: {}", e))?;
    mime_assoc
        .set_value("application/json", &"MDSeeker.JsonDocument")
        .map_err(|e| format!("Failed to set JSON MIME association: {}", e))?;
    mime_assoc
        .set_value("text/csv", &"MDSeeker.CsvDocument")
        .map_err(|e| format!("Failed to set CSV MIME association: {}", e))?;
    mime_assoc
        .set_value("image/svg+xml", &"MDSeeker.SvgDocument")
        .map_err(|e| format!("Failed to set SVG MIME association: {}", e))?;

    // 3. HKCU\Software\Classes\MDSeeker.Document (ProgID)
    let (classes, _) = software
        .create_subkey("Classes")
        .map_err(|e| format!("Failed to open HKCU\\Software\\Classes: {}", e))?;

    let (prog_id, _) = classes
        .create_subkey("MDSeeker.Document")
        .map_err(|e| format!("Failed to create ProgID MDSeeker.Document: {}", e))?;
    prog_id
        .set_value("", &"Markdown Document")
        .map_err(|e| format!("Failed to set ProgID default description: {}", e))?;
    prog_id
        .set_value("FriendlyTypeName", &"Markdown Document")
        .map_err(|e| format!("Failed to set FriendlyTypeName: {}", e))?;
    prog_id
        .set_value("CurVer", &"MDSeeker.Document")
        .map_err(|e| format!("Failed to set CurVer: {}", e))?;

    let (prog_icon, _) = prog_id
        .create_subkey("DefaultIcon")
        .map_err(|e| format!("Failed to create ProgID DefaultIcon: {}", e))?;
    prog_icon
        .set_value("", &md_icon_value)
        .map_err(|e| format!("Failed to set ProgID icon: {}", e))?;

    let (prog_shell, _) = prog_id
        .create_subkey("shell")
        .map_err(|e| format!("Failed to create ProgID shell: {}", e))?;
    let (prog_open, _) = prog_shell
        .create_subkey("open")
        .map_err(|e| format!("Failed to create ProgID open verb: {}", e))?;
    prog_open
        .set_value("FriendlyAppName", &"MDSeeker")
        .map_err(|e| format!("Failed to set ProgID FriendlyAppName: {}", e))?;

    let (prog_cmd, _) = prog_open
        .create_subkey("command")
        .map_err(|e| format!("Failed to create ProgID command: {}", e))?;
    prog_cmd
        .set_value("", &format!("\"{}\" \"%1\"", exe_path))
        .map_err(|e| format!("Failed to set ProgID open command: {}", e))?;

    // 3b. HKCU\Software\Classes\MDSeeker.MdxDocument (MDX ProgID with distinct icon)
    let (mdx_prog_id, _) = classes
        .create_subkey("MDSeeker.MdxDocument")
        .map_err(|e| format!("Failed to create ProgID MDSeeker.MdxDocument: {}", e))?;
    mdx_prog_id
        .set_value("", &"MDX Document")
        .map_err(|e| format!("Failed to set MDX ProgID default description: {}", e))?;
    mdx_prog_id
        .set_value("FriendlyTypeName", &"MDX Document")
        .map_err(|e| format!("Failed to set MDX FriendlyTypeName: {}", e))?;
    mdx_prog_id
        .set_value("CurVer", &"MDSeeker.MdxDocument")
        .map_err(|e| format!("Failed to set MDX CurVer: {}", e))?;

    let (mdx_prog_icon, _) = mdx_prog_id
        .create_subkey("DefaultIcon")
        .map_err(|e| format!("Failed to create MDX ProgID DefaultIcon: {}", e))?;
    mdx_prog_icon
        .set_value("", &mdx_icon_value)
        .map_err(|e| format!("Failed to set MDX ProgID icon: {}", e))?;

    let (mdx_prog_shell, _) = mdx_prog_id
        .create_subkey("shell")
        .map_err(|e| format!("Failed to create MDX ProgID shell: {}", e))?;
    let (mdx_prog_open, _) = mdx_prog_shell
        .create_subkey("open")
        .map_err(|e| format!("Failed to create MDX ProgID open verb: {}", e))?;
    mdx_prog_open
        .set_value("FriendlyAppName", &"MDSeeker")
        .map_err(|e| format!("Failed to set MDX ProgID FriendlyAppName: {}", e))?;

    let (mdx_prog_cmd, _) = mdx_prog_open
        .create_subkey("command")
        .map_err(|e| format!("Failed to create MDX ProgID command: {}", e))?;
    mdx_prog_cmd
        .set_value("", &format!("\"{}\" \"%1\"", exe_path))
        .map_err(|e| format!("Failed to set MDX ProgID open command: {}", e))?;

    // 3c. HKCU\Software\Classes\MDSeeker.JsonDocument (JSON ProgID with distinct icon)
    let (json_prog_id, _) = classes
        .create_subkey("MDSeeker.JsonDocument")
        .map_err(|e| format!("Failed to create ProgID MDSeeker.JsonDocument: {}", e))?;
    json_prog_id
        .set_value("", &"JSON Document")
        .map_err(|e| format!("Failed to set JSON ProgID default description: {}", e))?;
    json_prog_id
        .set_value("FriendlyTypeName", &"JSON Document")
        .map_err(|e| format!("Failed to set JSON FriendlyTypeName: {}", e))?;
    json_prog_id
        .set_value("CurVer", &"MDSeeker.JsonDocument")
        .map_err(|e| format!("Failed to set JSON CurVer: {}", e))?;

    let (json_prog_icon, _) = json_prog_id
        .create_subkey("DefaultIcon")
        .map_err(|e| format!("Failed to create JSON ProgID DefaultIcon: {}", e))?;
    json_prog_icon
        .set_value("", &json_icon_value)
        .map_err(|e| format!("Failed to set JSON ProgID icon: {}", e))?;

    let (json_prog_shell, _) = json_prog_id
        .create_subkey("shell")
        .map_err(|e| format!("Failed to create JSON ProgID shell: {}", e))?;
    let (json_prog_open, _) = json_prog_shell
        .create_subkey("open")
        .map_err(|e| format!("Failed to create JSON ProgID open verb: {}", e))?;
    json_prog_open
        .set_value("FriendlyAppName", &"MDSeeker")
        .map_err(|e| format!("Failed to set JSON ProgID FriendlyAppName: {}", e))?;

    let (json_prog_cmd, _) = json_prog_open
        .create_subkey("command")
        .map_err(|e| format!("Failed to create JSON ProgID command: {}", e))?;
    json_prog_cmd
        .set_value("", &format!("\"{}\" \"%1\"", exe_path))
        .map_err(|e| format!("Failed to set JSON ProgID open command: {}", e))?;

    // 4. OpenWithProgids registration for .md and .markdown
    let (dot_md, _) = classes
        .create_subkey(".md")
        .map_err(|e| format!("Failed to open .md class: {}", e))?;
    let _ = dot_md.set_value("", &"MDSeeker.Document");
    let (dot_md_icon, _) = dot_md
        .create_subkey("DefaultIcon")
        .map_err(|e| format!("Failed to create .md DefaultIcon: {}", e))?;
    dot_md_icon
        .set_value("", &md_icon_value)
        .map_err(|e| format!("Failed to set .md icon: {}", e))?;

    let (open_with_md, _) = dot_md
        .create_subkey("OpenWithProgids")
        .map_err(|e| format!("Failed to open .md OpenWithProgids: {}", e))?;
    open_with_md
        .set_value("MDSeeker.Document", &"")
        .map_err(|e| format!("Failed to associate MDSeeker.Document with .md: {}", e))?;

    let (dot_markdown, _) = classes
        .create_subkey(".markdown")
        .map_err(|e| format!("Failed to open .markdown class: {}", e))?;
    let _ = dot_markdown.set_value("", &"MDSeeker.Document");
    let (dot_markdown_icon, _) = dot_markdown
        .create_subkey("DefaultIcon")
        .map_err(|e| format!("Failed to create .markdown DefaultIcon: {}", e))?;
    dot_markdown_icon
        .set_value("", &md_icon_value)
        .map_err(|e| format!("Failed to set .markdown icon: {}", e))?;

    let (open_with_markdown, _) = dot_markdown
        .create_subkey("OpenWithProgids")
        .map_err(|e| format!("Failed to open .markdown OpenWithProgids: {}", e))?;
    open_with_markdown
        .set_value("MDSeeker.Document", &"")
        .map_err(|e| {
            format!(
                "Failed to associate MDSeeker.Document with .markdown: {}",
                e
            )
        })?;

    let (dot_mdx, _) = classes
        .create_subkey(".mdx")
        .map_err(|e| format!("Failed to open .mdx class: {}", e))?;
    let _ = dot_mdx.set_value("", &"MDSeeker.MdxDocument");
    if let Ok((dot_mdx_icon, _)) = dot_mdx.create_subkey("DefaultIcon") {
        let _ = dot_mdx_icon.set_value("", &mdx_icon_value);
    }
    let (open_with_mdx, _) = dot_mdx
        .create_subkey("OpenWithProgids")
        .map_err(|e| format!("Failed to open .mdx OpenWithProgids: {}", e))?;
    let _ = open_with_mdx.delete_value("MDSeeker.Document");
    open_with_mdx
        .set_value("MDSeeker.MdxDocument", &"")
        .map_err(|e| format!("Failed to associate MDSeeker.MdxDocument with .mdx: {}", e))?;

    // If Tauri NSIS installer created "MDX Document" ProgID, point its DefaultIcon to mdx-file.ico
    if let Ok(nsis_mdx_prog_id) = classes.open_subkey_with_flags("MDX Document", KEY_ALL_ACCESS) {
        if let Ok((nsis_mdx_icon, _)) = nsis_mdx_prog_id.create_subkey("DefaultIcon") {
            let _ = nsis_mdx_icon.set_value("", &mdx_icon_value);
        }
    }

    let (dot_json, _) = classes
        .create_subkey(".json")
        .map_err(|e| format!("Failed to open .json class: {}", e))?;
    if let Ok(current_default) = dot_json.get_value::<String, _>("") {
        if current_default == "JSON Document" || current_default == "MDSeeker.JsonDocument" {
            if let Ok((dot_json_icon, _)) = dot_json.create_subkey("DefaultIcon") {
                let _ = dot_json_icon.set_value("", &json_icon_value);
            }
        }
    }
    let (open_with_json, _) = dot_json
        .create_subkey("OpenWithProgids")
        .map_err(|e| format!("Failed to open .json OpenWithProgids: {}", e))?;
    let _ = open_with_json.delete_value("MDSeeker.Document");
    open_with_json
        .set_value("MDSeeker.JsonDocument", &"")
        .map_err(|e| format!("Failed to associate MDSeeker.JsonDocument with .json: {}", e))?;

    // If Tauri NSIS installer created "JSON Document" ProgID, point its DefaultIcon to json-file.ico
    if let Ok(nsis_json_prog_id) = classes.open_subkey_with_flags("JSON Document", KEY_ALL_ACCESS) {
        if let Ok((nsis_json_icon, _)) = nsis_json_prog_id.create_subkey("DefaultIcon") {
            let _ = nsis_json_icon.set_value("", &json_icon_value);
        }
    }

    // 3d. HKCU\Software\Classes\MDSeeker.CsvDocument (CSV ProgID with distinct icon)
    let (csv_prog_id, _) = classes
        .create_subkey("MDSeeker.CsvDocument")
        .map_err(|e| format!("Failed to create ProgID MDSeeker.CsvDocument: {}", e))?;
    let _ = csv_prog_id.set_value("", &"CSV Document");
    let _ = csv_prog_id.set_value("FriendlyTypeName", &"CSV Document");
    let _ = csv_prog_id.set_value("CurVer", &"MDSeeker.CsvDocument");
    if let Ok((csv_prog_icon, _)) = csv_prog_id.create_subkey("DefaultIcon") {
        let _ = csv_prog_icon.set_value("", &csv_icon_value);
    }
    if let Ok((csv_shell, _)) = csv_prog_id.create_subkey("shell") {
        if let Ok((csv_open, _)) = csv_shell.create_subkey("open") {
            let _ = csv_open.set_value("FriendlyAppName", &"MDSeeker");
            if let Ok((csv_cmd, _)) = csv_open.create_subkey("command") {
                let _ = csv_cmd.set_value("", &format!("\"{}\" \"%1\"", exe_path));
            }
        }
    }

    let (dot_csv, _) = classes
        .create_subkey(".csv")
        .map_err(|e| format!("Failed to open .csv class: {}", e))?;
    if let Ok(current_default) = dot_csv.get_value::<String, _>("") {
        if current_default == "CSV Document" || current_default == "MDSeeker.CsvDocument" {
            if let Ok((dot_csv_icon, _)) = dot_csv.create_subkey("DefaultIcon") {
                let _ = dot_csv_icon.set_value("", &csv_icon_value);
            }
        }
    }
    if let Ok((open_with_csv, _)) = dot_csv.create_subkey("OpenWithProgids") {
        let _ = open_with_csv.set_value("MDSeeker.CsvDocument", &"");
    }
    if let Ok(nsis_csv_prog_id) = classes.open_subkey_with_flags("CSV Document", KEY_ALL_ACCESS) {
        if let Ok((nsis_csv_icon, _)) = nsis_csv_prog_id.create_subkey("DefaultIcon") {
            let _ = nsis_csv_icon.set_value("", &csv_icon_value);
        }
    }

    // 3e. HKCU\Software\Classes\MDSeeker.SvgDocument (SVG ProgID with distinct icon)
    let (svg_prog_id, _) = classes
        .create_subkey("MDSeeker.SvgDocument")
        .map_err(|e| format!("Failed to create ProgID MDSeeker.SvgDocument: {}", e))?;
    let _ = svg_prog_id.set_value("", &"SVG Document");
    let _ = svg_prog_id.set_value("FriendlyTypeName", &"SVG Document");
    let _ = svg_prog_id.set_value("CurVer", &"MDSeeker.SvgDocument");
    if let Ok((svg_prog_icon, _)) = svg_prog_id.create_subkey("DefaultIcon") {
        let _ = svg_prog_icon.set_value("", &svg_icon_value);
    }
    if let Ok((svg_shell, _)) = svg_prog_id.create_subkey("shell") {
        if let Ok((svg_open, _)) = svg_shell.create_subkey("open") {
            let _ = svg_open.set_value("FriendlyAppName", &"MDSeeker");
            if let Ok((svg_cmd, _)) = svg_open.create_subkey("command") {
                let _ = svg_cmd.set_value("", &format!("\"{}\" \"%1\"", exe_path));
            }
        }
    }

    let (dot_svg, _) = classes
        .create_subkey(".svg")
        .map_err(|e| format!("Failed to open .svg class: {}", e))?;
    if let Ok(current_default) = dot_svg.get_value::<String, _>("") {
        if current_default == "SVG Document" || current_default == "MDSeeker.SvgDocument" {
            if let Ok((dot_svg_icon, _)) = dot_svg.create_subkey("DefaultIcon") {
                let _ = dot_svg_icon.set_value("", &svg_icon_value);
            }
        }
    }
    if let Ok((open_with_svg, _)) = dot_svg.create_subkey("OpenWithProgids") {
        let _ = open_with_svg.set_value("MDSeeker.SvgDocument", &"");
    }
    if let Ok(nsis_svg_prog_id) = classes.open_subkey_with_flags("SVG Document", KEY_ALL_ACCESS) {
        if let Ok((nsis_svg_icon, _)) = nsis_svg_prog_id.create_subkey("DefaultIcon") {
            let _ = nsis_svg_icon.set_value("", &svg_icon_value);
        }
    }

    // 5. HKCU\Software\Classes\Applications\MDSeeker.exe
    let (apps, _) = classes
        .create_subkey("Applications")
        .map_err(|e| format!("Failed to open Applications key: {}", e))?;
    let (mdseeker_app, _) = apps
        .create_subkey("MDSeeker.exe")
        .map_err(|e| format!("Failed to open Applications\\MDSeeker.exe: {}", e))?;
    mdseeker_app
        .set_value("FriendlyAppName", &"MDSeeker")
        .map_err(|e| format!("Failed to set Application FriendlyAppName: {}", e))?;

    let (app_icon, _) = mdseeker_app
        .create_subkey("DefaultIcon")
        .map_err(|e| format!("Failed to create Application DefaultIcon: {}", e))?;
    app_icon
        .set_value("", &format!("\"{}\",0", exe_path))
        .map_err(|e| format!("Failed to set Application icon: {}", e))?;

    let (supported_types, _) = mdseeker_app
        .create_subkey("SupportedTypes")
        .map_err(|e| format!("Failed to create SupportedTypes: {}", e))?;
    supported_types
        .set_value(".md", &"")
        .map_err(|e| format!("Failed to add .md to SupportedTypes: {}", e))?;
    supported_types
        .set_value(".markdown", &"")
        .map_err(|e| format!("Failed to add .markdown to SupportedTypes: {}", e))?;
    supported_types
        .set_value(".mdx", &"")
        .map_err(|e| format!("Failed to add .mdx to SupportedTypes: {}", e))?;
    let _ = supported_types.set_value(".csv", &"");
    let _ = supported_types.set_value(".svg", &"");
    supported_types
        .set_value(".json", &"")
        .map_err(|e| format!("Failed to add .json to SupportedTypes: {}", e))?;

    let (app_shell, _) = mdseeker_app
        .create_subkey("shell")
        .map_err(|e| format!("Failed to create Application shell: {}", e))?;
    let (app_open, _) = app_shell
        .create_subkey("open")
        .map_err(|e| format!("Failed to create Application open verb: {}", e))?;
    let (app_cmd, _) = app_open
        .create_subkey("command")
        .map_err(|e| format!("Failed to create Application open command: {}", e))?;
    app_cmd
        .set_value("", &format!("\"{}\" \"%1\"", exe_path))
        .map_err(|e| format!("Failed to set Application command: {}", e))?;

    // Notify Windows Shell that file associations and icons have changed (SHCNE_ASSOCCHANGED = 0x08000000, SHCNF_FLUSH = 0x1000)
    unsafe {
        SHChangeNotify(0x0800_0000, 0x1000, std::ptr::null(), std::ptr::null());
    }

    Ok(())
}

#[cfg(not(windows))]
pub fn register_windows_default_app() -> Result<(), String> {
    Err("Windows default application registration is only supported on Windows".to_string())
}

/// Checks whether MDSeeker is registered under HKCU\Software\RegisteredApplications.
#[cfg(windows)]
pub fn is_windows_default_app_registered() -> bool {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(software) = hkcu.open_subkey("Software\\RegisteredApplications") {
        if let Ok(target) = software.get_value::<String, _>("MDSeeker") {
            return target == "Software\\MDSeeker\\Capabilities";
        }
    }
    false
}

#[cfg(not(windows))]
pub fn is_windows_default_app_registered() -> bool {
    false
}

/// Idempotent startup check to ensure the running executable is registered in the registry.
/// Only runs in release builds so `pnpm tauri dev` never overwrites an installed app's registry paths.
#[cfg(all(windows, not(debug_assertions)))]
pub fn ensure_windows_default_app_registered() {
    // Attempt registration in background without interrupting launch
    let _ = register_windows_default_app();
}

#[cfg(any(not(windows), debug_assertions))]
pub fn ensure_windows_default_app_registered() {}

/// Opens the Windows Settings page for Default Apps (`ms-settings:defaultapps`).
pub fn open_windows_default_apps_settings() -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "ms-settings:defaultapps"])
            .spawn()
            .map_err(|e| format!("Failed to open Windows default apps settings: {}", e))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("ms-settings:defaultapps is only available on Windows".to_string())
    }
}
