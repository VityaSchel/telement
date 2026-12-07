// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

use std::fmt;

/// Why a command wrote nothing.
#[derive(Debug)]
pub enum MediaError {
    /// The input is something this doesn't compress, such as an animated PNG or an unknown format.
    Unsupported(String),
    /// The input couldn't be read or the output couldn't be written.
    Failed(String),
}

impl MediaError {
    /// The process exit code that tells the two apart.
    pub fn exit_code(&self) -> i32 {
        match self {
            Self::Unsupported(_) => 3,
            Self::Failed(_) => 1,
        }
    }
}

impl fmt::Display for MediaError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unsupported(message) => write!(f, "unsupported: {message}"),
            Self::Failed(message) => write!(f, "failed: {message}"),
        }
    }
}

impl std::error::Error for MediaError {}

impl From<std::io::Error> for MediaError {
    fn from(error: std::io::Error) -> Self {
        Self::Failed(error.to_string())
    }
}

impl From<image::ImageError> for MediaError {
    fn from(error: image::ImageError) -> Self {
        match error {
            image::ImageError::Unsupported(e) => Self::Unsupported(e.to_string()),
            e => Self::Failed(e.to_string()),
        }
    }
}

impl From<gifski::Error> for MediaError {
    fn from(error: gifski::Error) -> Self {
        Self::Failed(error.to_string())
    }
}
