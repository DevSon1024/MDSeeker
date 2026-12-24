use crate::file_manager::errors::FileError;
use crate::file_manager::types::{DocumentMetadata, MAX_FILE_SIZE_BYTES};
use crate::file_manager::validation::validate_extension;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

/// Atomically writes UTF-8 content to a validated file path (.md, .markdown, .json).
///
/// Writes to a temporary file in the same directory, flushes to disk, and renames
/// over the target path so a crash never leaves a half-written file.
pub fn save_document_file(raw_path: &str, content: &str) -> Result<DocumentMetadata, FileError> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err(FileError::InvalidPath(raw_path.to_string()));
    }

    let bytes = content.as_bytes();
    let content_size = bytes.len() as u64;
    if content_size > MAX_FILE_SIZE_BYTES {
        return Err(FileError::FileTooLarge {
            path: trimmed.to_string(),
            size_bytes: content_size,
            max_bytes: MAX_FILE_SIZE_BYTES,
        });
    }

    let target_input = Path::new(trimmed);
    let extension = validate_extension(target_input)?;

    let file_name_os = target_input
        .file_name()
        .ok_or_else(|| FileError::InvalidPath(trimmed.to_string()))?;

    let parent_raw = target_input
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));

    let canonical_parent = dunce::canonicalize(parent_raw).map_err(|io_err| match io_err.kind() {
        std::io::ErrorKind::NotFound => FileError::InvalidPath(trimmed.to_string()),
        std::io::ErrorKind::PermissionDenied => FileError::PermissionDenied(trimmed.to_string()),
        _ => FileError::WriteFailed {
            path: trimmed.to_string(),
            reason: io_err.to_string(),
        },
    })?;

    if !canonical_parent.is_dir() {
        return Err(FileError::InvalidPath(trimmed.to_string()));
    }

    let canonical_target = canonical_parent.join(file_name_os);
    let canonical_str = canonical_target.to_string_lossy().to_string();

    let target_exists = canonical_target.exists();
    if target_exists {
        let existing_meta = fs::metadata(&canonical_target).map_err(|io_err| match io_err.kind() {
            std::io::ErrorKind::PermissionDenied => {
                FileError::PermissionDenied(canonical_str.clone())
            }
            _ => FileError::WriteFailed {
                path: canonical_str.clone(),
                reason: io_err.to_string(),
            },
        })?;

        if !existing_meta.is_file() {
            return Err(FileError::NotAFile(canonical_str));
        }

        if existing_meta.permissions().readonly() {
            return Err(FileError::PermissionDenied(canonical_str));
        }

        // Write in-place on existing files so Windows preserves NTFS file identity
        // and Desktop icon position instead of treating rename as delete + recreate.
        let mut existing_file = OpenOptions::new()
            .write(true)
            .truncate(true)
            .open(&canonical_target)
            .map_err(|io_err| match io_err.kind() {
                std::io::ErrorKind::PermissionDenied => {
                    FileError::PermissionDenied(canonical_str.clone())
                }
                _ => FileError::WriteFailed {
                    path: canonical_str.clone(),
                    reason: io_err.to_string(),
                },
            })?;

        existing_file
            .write_all(bytes)
            .map_err(|io_err| FileError::WriteFailed {
                path: canonical_str.clone(),
                reason: io_err.to_string(),
            })?;

        existing_file
            .sync_all()
            .map_err(|io_err| FileError::WriteFailed {
                path: canonical_str.clone(),
                reason: io_err.to_string(),
            })?;
    } else {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let tmp_name = format!(".mdseeker_tmp_{}_{}.tmp", std::process::id(), nonce);
        let tmp_path = canonical_parent.join(tmp_name);

        let write_result = (|| -> Result<(), FileError> {
            let mut tmp_file = File::create(&tmp_path).map_err(|io_err| match io_err.kind() {
                std::io::ErrorKind::PermissionDenied => {
                    FileError::PermissionDenied(canonical_str.clone())
                }
                _ => FileError::WriteFailed {
                    path: canonical_str.clone(),
                    reason: io_err.to_string(),
                },
            })?;

            tmp_file
                .write_all(bytes)
                .map_err(|io_err| FileError::WriteFailed {
                    path: canonical_str.clone(),
                    reason: io_err.to_string(),
                })?;

            tmp_file
                .sync_all()
                .map_err(|io_err| FileError::WriteFailed {
                    path: canonical_str.clone(),
                    reason: io_err.to_string(),
                })?;

            drop(tmp_file);

            fs::rename(&tmp_path, &canonical_target).map_err(|io_err| match io_err.kind() {
                std::io::ErrorKind::PermissionDenied => {
                    FileError::PermissionDenied(canonical_str.clone())
                }
                _ => FileError::WriteFailed {
                    path: canonical_str.clone(),
                    reason: io_err.to_string(),
                },
            })?;

            Ok(())
        })();

        if let Err(err) = write_result {
            let _ = fs::remove_file(&tmp_path);
            return Err(err);
        }
    }

    let metadata = fs::metadata(&canonical_target).map_err(|io_err| FileError::WriteFailed {
        path: canonical_str.clone(),
        reason: io_err.to_string(),
    })?;

    let file_name = canonical_target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.md")
        .to_string();

    let last_modified_timestamp = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64);

    Ok(DocumentMetadata {
        canonical_path: canonical_str,
        file_name,
        file_extension: extension,
        file_size_bytes: metadata.len(),
        last_modified_timestamp,
        is_readonly: metadata.permissions().readonly(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct TempWriteDir {
        path: PathBuf,
    }

    impl TempWriteDir {
        fn new(name: &str) -> Self {
            let mut path = std::env::temp_dir();
            path.push(format!("mdseeker_write_{}_{}", name, std::process::id()));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).expect("Failed to create temp write directory");
            Self { path }
        }
    }

    impl Drop for TempWriteDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn test_atomic_save_new_markdown_and_json() {
        let dir = TempWriteDir::new("new_files");
        let md_path = dir.path.join("notes.md");
        let json_path = dir.path.join("config.json");

        let md_meta = save_document_file(&md_path.to_string_lossy(), "# Saved\n\nBody")
            .expect("Failed to save .md");
        assert_eq!(md_meta.file_name, "notes.md");
        assert_eq!(md_meta.file_extension, "md");
        assert_eq!(
            fs::read_to_string(&md_path).unwrap(),
            "# Saved\n\nBody"
        );

        let json_meta = save_document_file(&json_path.to_string_lossy(), "{\"ok\":true}")
            .expect("Failed to save .json");
        assert_eq!(json_meta.file_extension, "json");
        assert_eq!(fs::read_to_string(&json_path).unwrap(), "{\"ok\":true}");
    }

    #[test]
    fn test_atomic_save_overwrites_existing_cleanly() {
        let dir = TempWriteDir::new("overwrite");
        let file_path = dir.path.join("doc.markdown");
        fs::write(&file_path, "old content").unwrap();

        let meta = save_document_file(&file_path.to_string_lossy(), "new updated content")
            .expect("Failed to overwrite file");
        assert_eq!(meta.file_size_bytes, "new updated content".len() as u64);
        assert_eq!(fs::read_to_string(&file_path).unwrap(), "new updated content");

        // Ensure no leftover .tmp files remain
        let leftovers: Vec<_> = fs::read_dir(&dir.path)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty());
    }

    #[test]
    fn test_atomic_save_csv_and_svg_files() {
        let dir = TempWriteDir::new("csv_svg_save");

        let csv_path = dir.path.join("report.csv");
        let csv_meta = save_document_file(&csv_path.to_string_lossy(), "col1,col2\n1,2\n")
            .expect("Failed to save .csv");
        assert_eq!(csv_meta.file_extension, "csv");
        assert_eq!(fs::read_to_string(&csv_path).unwrap(), "col1,col2\n1,2\n");

        let svg_path = dir.path.join("icon.svg");
        let svg_content = "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>";
        let svg_meta = save_document_file(&svg_path.to_string_lossy(), svg_content)
            .expect("Failed to save .svg");
        assert_eq!(svg_meta.file_extension, "svg");
        assert_eq!(fs::read_to_string(&svg_path).unwrap(), svg_content);
    }

    #[test]
    fn test_save_rejects_unsupported_extension_and_missing_parent() {
        let dir = TempWriteDir::new("reject");
        for name in [
            "script.exe",
            "image.png",
            "photo.jpg",
            "app.ico",
            "archive.zip",
            "Makefile",
            "randomfile",
            "LICENSE",
        ] {
            let bad = dir.path.join(name);
            let err = save_document_file(&bad.to_string_lossy(), "data").unwrap_err();
            assert!(
                matches!(err, FileError::UnsupportedExtension(_)),
                "Expected UnsupportedExtension for {}, got {:?}",
                name,
                err
            );
        }

        let missing_dir = dir.path.join("nonexistent_folder").join("file.md");
        let err2 = save_document_file(&missing_dir.to_string_lossy(), "data").unwrap_err();
        assert!(matches!(err2, FileError::InvalidPath(_)));
    }
}
