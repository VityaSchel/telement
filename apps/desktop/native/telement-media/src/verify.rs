// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

//! Checks a downloaded update against its minisign signature, for Telement Desktop's updater, before it installs it.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use minisign_verify::{PublicKey, Signature};

use crate::MediaError;

/// Checks that `file` is what `signature` signed with `public_key` (minisign's base64 line), and that the signature's
/// trusted comment names the file as `name`, so that a file signed under another name, such as an older release's,
/// doesn't pass for this one. Returns the trusted comment.
pub fn verify_file(file: &Path, signature: &Path, public_key: &str, name: &str) -> Result<String, MediaError> {
    let refused = |reason: String| MediaError::Failed(format!("the update's signature is refused: {reason}"));
    let public_key = PublicKey::from_base64(public_key.trim()).map_err(|e| refused(format!("public key: {e}")))?;
    let signature = Signature::from_file(signature).map_err(|e| refused(format!("signature: {e}")))?;
    let mut verifier = public_key.verify_stream(&signature).map_err(|e| refused(e.to_string()))?;
    let mut input = File::open(file)?;
    let mut buffer = vec![0u8; 1 << 20];
    loop {
        let read = input.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        verifier.update(&buffer[..read]);
    }
    verifier.finalize().map_err(|e| refused(e.to_string()))?;

    let comment = signature.trusted_comment().to_owned();
    if !comment.split('\t').any(|field| field.strip_prefix("file:") == Some(name)) {
        return Err(refused(format!("it was made for another file: {comment}")));
    }
    Ok(comment)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    const NAME: &str = "telement-v1.12.38-1-macos-arm64.zip";

    fn fixture(name: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures/update").join(name)
    }

    fn key() -> String {
        std::fs::read_to_string(fixture("test.pub")).unwrap().lines().nth(1).unwrap().to_owned()
    }

    fn signature() -> PathBuf {
        fixture(&format!("{NAME}.minisig"))
    }

    #[test]
    fn accepts_the_signed_file_under_its_name() {
        let comment = verify_file(&fixture(NAME), &signature(), &key(), NAME).unwrap();
        assert!(comment.contains(&format!("file:{NAME}")), "{comment}");
    }

    #[test]
    fn refuses_a_changed_file() {
        let dir = std::env::temp_dir().join(format!("telement-verify-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let changed = dir.join(NAME);
        let mut bytes = std::fs::read(fixture(NAME)).unwrap();
        bytes[0] ^= 1;
        std::fs::write(&changed, bytes).unwrap();
        let error = verify_file(&changed, &signature(), &key(), NAME).unwrap_err().to_string();
        let _ = std::fs::remove_dir_all(&dir);
        assert!(error.contains("refused"), "{error}");
    }

    #[test]
    fn refuses_the_file_under_another_name() {
        let error = verify_file(&fixture(NAME), &signature(), &key(), "telement-v1.12.39-1-macos-arm64.zip")
            .unwrap_err()
            .to_string();
        assert!(error.contains("another file"), "{error}");
    }

    #[test]
    fn refuses_another_key() {
        // A key of the same form that didn't sign it
        let other = "RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3";
        let error = verify_file(&fixture(NAME), &signature(), other, NAME).unwrap_err().to_string();
        assert!(error.contains("refused"), "{error}");
    }
}
