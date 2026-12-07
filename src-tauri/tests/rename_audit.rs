use std::fs;
use std::path::{Path, PathBuf};

fn repo_root() -> PathBuf {
    let test_manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    test_manifest.parent().unwrap().to_path_buf()
}

fn is_skipped_dir(rel: &str) -> bool {
    matches!(
        rel,
        ".git" | "node_modules" | "target" | "dist" | "legacy" | ".agents"
    ) || rel.starts_with("src-tauri/target")
        || rel.starts_with("asr/.venv")
        || rel.starts_with("asr/.pytest_cache")
        || rel.starts_with("src-tauri/gen")
}

fn is_allowlisted_file(rel: &str) -> bool {
    matches!(
        rel,
        "CHANGELOG.md"
            | "docs/adr/0005-rename-to-green-room.md"
            | "src-tauri/src/migration.rs"
            | "src-tauri/src/lib.rs"
            | "src-tauri/installer.nsi"
            | "src-tauri/tests/migration_and_config_upgrade.rs"
            | "src-tauri/tests/rename_audit.rs"
            | "src/components/AppContext.tsx"
    )
}

fn is_text_extension(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "rs" | "ts" | "tsx" | "js" | "mjs" | "cjs" | "json" | "toml" | "py" | "ps1" | "nsi"
            | "md" | "html" | "css" | "yml" | "yaml" | "txt"
    )
}

fn check_spec_md(content: &str) -> Vec<usize> {
    let mut bad_lines = Vec::new();
    let mut section = String::new();
    for (idx, line) in content.lines().enumerate() {
        if let Some(rest) = line.strip_prefix("## ") {
            section = rest.trim().to_string();
        } else if let Some(rest) = line.strip_prefix("### ") {
            if rest.starts_with("0.1") {
                section = "0.1".to_string();
            }
        }
        let lower = line.to_ascii_lowercase();
        if lower.contains("speakmirror") || lower.contains("speak mirror") {
            let allowed = idx < 10
                || section.starts_with("0.1")
                || section.starts_with("22.")
                || section.starts_with("23.");
            if !allowed {
                bad_lines.push(idx + 1);
            }
        }
    }
    bad_lines
}

fn check_progress_md(content: &str) -> Vec<usize> {
    let mut bad_lines = Vec::new();
    for (idx, line) in content.lines().enumerate() {
        if line.trim().starts_with("## v2 History") {
            break;
        }
        let lower = line.to_ascii_lowercase();
        if lower.contains("speakmirror") || lower.contains("speak mirror") {
            let allowed_migration_context = lower.contains("migrat")
                || lower.contains("rename")
                || lower.contains("uninstall")
                || lower.contains("speakmirror.exe");
            if !allowed_migration_context {
                bad_lines.push(idx + 1);
            }
        }
    }
    bad_lines
}

fn scan_dir(root: &Path, dir: &Path, violations: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let rel = path
            .strip_prefix(root)
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        if path.is_dir() {
            if !is_skipped_dir(&rel) {
                scan_dir(root, &path, violations);
            }
            continue;
        }
        if !is_text_extension(&path) || is_allowlisted_file(&rel) {
            continue;
        }
        if rel == "package-lock.json" || rel == "src-tauri/Cargo.lock" || rel == "asr/uv.lock" {
            continue;
        }
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };
        if rel == "SPEC.md" {
            for line_no in check_spec_md(&content) {
                violations.push(format!("{rel}:{line_no}"));
            }
            continue;
        }
        if rel == "docs/PROGRESS.md" {
            for line_no in check_progress_md(&content) {
                violations.push(format!("{rel}:{line_no}"));
            }
            continue;
        }
        for (idx, line) in content.lines().enumerate() {
            let lower = line.to_ascii_lowercase();
            if lower.contains("speakmirror") || lower.contains("speak mirror") {
                violations.push(format!("{rel}:{}: {}", idx + 1, line.trim()));
            }
        }
    }
}

#[test]
fn no_stray_speakmirror_references_remain_in_repo() {
    let root = repo_root();
    let mut violations = Vec::new();
    scan_dir(&root, &root, &mut violations);
    assert!(
        violations.is_empty(),
        "Stray old-brand references found:\n{}",
        violations.join("\n")
    );
}
