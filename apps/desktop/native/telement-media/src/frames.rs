// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

//! Raw frames, for animations that Chromium decodes, such as the MP4s Telegram sends as GIFs.
//!
//! The file starts with [`FRAMES_MAGIC`], then the width and the height as little-endian u32. Each frame follows as how
//! long it shows in seconds, a little-endian f64, and then its pixels as width × height straight-alpha RGBA bytes,
//! row by row. Frames all have the same size, so the last one's duration is read first.

use std::io::{Read, Seek, SeekFrom};

use imgref::ImgVec;
use rgb::RGBA8;

use crate::MediaError;
use crate::animation::TimedFrame;

pub const FRAMES_MAGIC: &[u8; 4] = b"TMF1";
const HEADER_LENGTH: u64 = 12;

/// The frames of a raw frames file and the last one's duration.
pub fn read_frames<R: Read + Seek>(
    mut input: R,
) -> Result<(impl Iterator<Item = Result<TimedFrame, MediaError>>, f64), MediaError> {
    let mut header = [0u8; HEADER_LENGTH as usize];
    input.read_exact(&mut header).map_err(|_| MediaError::Unsupported("not a raw frames file".into()))?;
    if &header[..4] != FRAMES_MAGIC {
        return Err(MediaError::Unsupported("not a raw frames file".into()));
    }
    let width = u32::from_le_bytes(header[4..8].try_into().unwrap()) as usize;
    let height = u32::from_le_bytes(header[8..12].try_into().unwrap()) as usize;
    let pixels_length = width
        .checked_mul(height)
        .and_then(|area| area.checked_mul(4))
        .filter(|&length| length > 0)
        .ok_or_else(|| MediaError::Unsupported("the frames have no size".into()))?;
    let record_length = 8 + pixels_length as u64;

    let file_length = input.seek(SeekFrom::End(0))?;
    let body_length = file_length - HEADER_LENGTH;
    if body_length == 0 || !body_length.is_multiple_of(record_length) {
        return Err(MediaError::Failed("the frames file is cut short".into()));
    }
    let count = body_length / record_length;
    input.seek(SeekFrom::Start(HEADER_LENGTH + (count - 1) * record_length))?;
    let last_duration = read_duration(&mut input)?;
    input.seek(SeekFrom::Start(HEADER_LENGTH))?;

    let frames = (0..count).map(move |_| {
        let duration = read_duration(&mut input)?;
        let mut bytes = vec![0u8; pixels_length];
        input.read_exact(&mut bytes)?;
        let pixels = bytes.chunks_exact(4).map(|p| RGBA8::new(p[0], p[1], p[2], p[3])).collect();
        Ok((ImgVec::new(pixels, width, height), duration))
    });
    Ok((frames, last_duration))
}

fn read_duration<R: Read>(input: &mut R) -> Result<f64, MediaError> {
    let mut bytes = [0u8; 8];
    input.read_exact(&mut bytes)?;
    let duration = f64::from_le_bytes(bytes);
    if !duration.is_finite() || duration < 0.0 {
        return Err(MediaError::Failed("a frame has no valid duration".into()));
    }
    Ok(duration)
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;
    use crate::{GifOptions, encode_gif};

    fn frames_file(width: u32, height: u32, durations: &[f64]) -> Vec<u8> {
        let mut data = FRAMES_MAGIC.to_vec();
        data.extend(width.to_le_bytes());
        data.extend(height.to_le_bytes());
        for (index, duration) in durations.iter().enumerate() {
            data.extend(duration.to_le_bytes());
            let shade = (index * 80) as u8;
            data.extend((0..width * height).flat_map(|_| [shade, 255 - shade, 0, 255]));
        }
        data
    }

    #[test]
    fn reads_frames_and_the_last_duration_first() {
        let (frames, last) = read_frames(Cursor::new(frames_file(4, 2, &[0.1, 0.2, 0.7]))).unwrap();
        assert_eq!(last, 0.7);
        let frames: Vec<_> = frames.collect::<Result<_, _>>().unwrap();
        assert_eq!(frames.len(), 3);
        assert_eq!((frames[1].0.width(), frames[1].0.height(), frames[1].1), (4, 2, 0.2));
        assert_eq!(frames[2].0.buf()[0], RGBA8::new(160, 95, 0, 255));
    }

    #[test]
    fn encodes_frames_as_a_gif_with_their_durations() {
        let (frames, last) = read_frames(Cursor::new(frames_file(6, 6, &[0.05, 0.3]))).unwrap();
        let mut output = Vec::new();
        let result = encode_gif(frames, last, gifski::Repeat::Infinite, &mut output, GifOptions::default()).unwrap();
        assert_eq!((result.width, result.height, result.frames), (6, 6, Some(2)));
        let mut decoder = gif::DecodeOptions::new().read_info(Cursor::new(output)).unwrap();
        let mut delays = Vec::new();
        while let Some(frame) = decoder.read_next_frame().unwrap() {
            delays.push(frame.delay);
        }
        assert_eq!(delays, vec![5, 30]);
    }

    #[test]
    fn refuses_a_cut_short_file() {
        let mut data = frames_file(4, 2, &[0.1, 0.2]);
        data.pop();
        assert!(matches!(read_frames(Cursor::new(data)), Err(MediaError::Failed(_))));
        assert!(matches!(read_frames(Cursor::new(b"GIF89a".to_vec())), Err(MediaError::Unsupported(_))));
    }
}
