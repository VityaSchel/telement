// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

//! Compresses media before Telement Desktop sends it: GIFs are re-encoded with gifski, still images are scaled down
//! and re-encoded, and raw frames decoded elsewhere are encoded as GIFs. It also reads the user's saved GIFs and sticker
//! sets from their own Telegram account for Desktop to import, and checks a downloaded update's signature.

mod animation;
mod error;
mod frames;
mod still;
pub mod telegram;
mod verify;

pub use animation::{GifOptions, encode_gif, reencode_gif};
pub use error::MediaError;
pub use frames::{FRAMES_MAGIC, read_frames};
pub use still::{StillOptions, compress_still};
pub use verify::verify_file;

use serde::Serialize;

/// What a command wrote, printed as JSON on success.
#[derive(Debug, Serialize, PartialEq)]
pub struct Output {
    pub width: u32,
    pub height: u32,
    pub size: u64,
    pub mimetype: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub frames: Option<usize>,
}
