// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

use std::io::{BufRead, Seek, SeekFrom, Write};
use std::thread;

use gifski::progress::NoProgress;
use image::AnimationDecoder;
use image::codecs::gif::GifDecoder;
use imgref::ImgVec;
use rgb::RGBA8;

use crate::{MediaError, Output};

/// gifski's settings, measured on GIPHY's originals to shrink them by about 60%.
#[derive(Clone, Copy, Debug)]
pub struct GifOptions {
    pub quality: u8,
    pub lossy_quality: u8,
    pub motion_quality: u8,
}

impl Default for GifOptions {
    fn default() -> Self {
        Self { quality: 80, lossy_quality: 60, motion_quality: 60 }
    }
}

/// A frame to encode and how long it shows, in seconds.
pub type TimedFrame = (ImgVec<RGBA8>, f64);

/// Browsers show a GIF frame of 0 or 1 hundredths of a second for 10.
fn shown_delay(hundredths: u16) -> f64 {
    f64::from(if hundredths <= 1 { 10 } else { hundredths }) / 100.0
}

/// Re-encodes a GIF with gifski, keeping each frame's own delay and the loop count.
pub fn reencode_gif<R: BufRead + Seek, W: Write + Send>(
    mut input: R,
    output: W,
    options: GifOptions,
) -> Result<Output, MediaError> {
    let (delays, repeat) = read_delays(&mut input)?;
    if delays.is_empty() {
        return Err(MediaError::Unsupported("the GIF has no frames".into()));
    }
    input.seek(SeekFrom::Start(0))?;
    let decoder = GifDecoder::new(input)?;
    let mut delays_left = delays.clone().into_iter();
    let frames = decoder.into_frames().map(move |frame| {
        let frame = frame?;
        let buffer = frame.into_buffer();
        let (width, height) = buffer.dimensions();
        let pixels = buffer.into_raw().chunks_exact(4).map(|p| RGBA8::new(p[0], p[1], p[2], p[3])).collect();
        let delay = delays_left.next().unwrap_or(0.1);
        Ok((ImgVec::new(pixels, width as usize, height as usize), delay))
    });
    encode_gif(frames, *delays.last().unwrap(), repeat, output, options)
}

fn read_delays<R: BufRead + Seek>(input: &mut R) -> Result<(Vec<f64>, gifski::Repeat), MediaError> {
    let mut options = gif::DecodeOptions::new();
    options.skip_frame_decoding(true);
    let mut decoder = options.read_info(input).map_err(|e| MediaError::Unsupported(e.to_string()))?;
    let mut delays = Vec::new();
    while let Some(frame) = decoder.read_next_frame().map_err(|e| MediaError::Failed(e.to_string()))? {
        delays.push(shown_delay(frame.delay));
    }
    let repeat = match decoder.repeat() {
        gif::Repeat::Infinite => gifski::Repeat::Infinite,
        gif::Repeat::Finite(count) => gifski::Repeat::Finite(count),
    };
    Ok((delays, repeat))
}

/// Encodes frames as a GIF with gifski. The last frame's duration is needed first, as gifski takes it from how far the
/// first frame is shifted.
pub fn encode_gif<I, W>(
    frames: I,
    last_duration: f64,
    repeat: gifski::Repeat,
    output: W,
    options: GifOptions,
) -> Result<Output, MediaError>
where
    I: Iterator<Item = Result<TimedFrame, MediaError>>,
    W: Write + Send,
{
    let settings = gifski::Settings { width: None, height: None, quality: options.quality, fast: false, repeat };
    let (collector, mut writer) = gifski::new(settings)?;
    #[allow(deprecated)] // gifski's only way to set these until they move into Settings
    {
        writer.set_lossy_quality(options.lossy_quality);
        writer.set_motion_quality(options.motion_quality);
    }

    let mut counter = CountingWriter { inner: output, written: 0 };
    let (frames, width, height) = thread::scope(|scope| {
        let writing = scope.spawn(|| writer.write(&mut counter, &mut NoProgress {}));
        let collected = collect_frames(frames, last_duration, &collector);
        // The writer finishes once the collector is gone
        drop(collector);
        let written = writing.join().map_err(|_| MediaError::Failed("the GIF writer panicked".into()))?;
        let collected = collected?;
        written?;
        Ok::<_, MediaError>(collected)
    })?;
    counter.flush()?;
    Ok(Output { width, height, size: counter.written, mimetype: "image/gif", frames: Some(frames) })
}

fn collect_frames(
    frames: impl Iterator<Item = Result<TimedFrame, MediaError>>,
    last_duration: f64,
    collector: &gifski::Collector,
) -> Result<(usize, u32, u32), MediaError> {
    let mut pts = last_duration.max(0.02);
    let mut size = (0, 0);
    let mut count = 0;
    for (index, frame) in frames.enumerate() {
        let (image, duration) = frame?;
        size = (image.width() as u32, image.height() as u32);
        collector.add_frame_rgba(index, image, pts)?;
        pts += duration.max(0.02);
        count += 1;
    }
    Ok((count, size.0, size.1))
}

struct CountingWriter<W> {
    inner: W,
    written: u64,
}

impl<W: Write> Write for CountingWriter<W> {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let written = self.inner.write(buf)?;
        self.written += written as u64;
        Ok(written)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        self.inner.flush()
    }
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;

    fn write_gif(frames: &[(u8, u16)], repeat: gif::Repeat) -> Vec<u8> {
        let mut data = Vec::new();
        {
            let palette = [0, 0, 0, 255, 0, 0, 0, 255, 0];
            let mut encoder = gif::Encoder::new(&mut data, 8, 8, &palette).unwrap();
            encoder.set_repeat(repeat).unwrap();
            for &(color, delay) in frames {
                let mut frame = gif::Frame::from_indexed_pixels(8, 8, vec![color; 64], None);
                frame.delay = delay;
                encoder.write_frame(&frame).unwrap();
            }
        }
        data
    }

    fn decoded_delays(data: &[u8]) -> (Vec<u16>, gif::Repeat) {
        let mut decoder = gif::DecodeOptions::new().read_info(Cursor::new(data)).unwrap();
        let mut delays = Vec::new();
        while let Some(frame) = decoder.read_next_frame().unwrap() {
            delays.push(frame.delay);
        }
        (delays, decoder.repeat())
    }

    #[test]
    fn keeps_each_frames_delay_including_the_last() {
        let input = write_gif(&[(0, 5), (1, 20), (2, 150)], gif::Repeat::Infinite);
        let mut output = Vec::new();
        let result = reencode_gif(Cursor::new(input), &mut output, GifOptions::default()).unwrap();
        assert_eq!((result.width, result.height, result.frames), (8, 8, Some(3)));
        assert_eq!(result.size, output.len() as u64);
        let (delays, repeat) = decoded_delays(&output);
        assert_eq!(delays, vec![5, 20, 150]);
        assert_eq!(repeat, gif::Repeat::Infinite);
    }

    #[test]
    fn plays_instant_frames_as_browsers_do() {
        let input = write_gif(&[(0, 0), (1, 1)], gif::Repeat::Finite(2));
        let mut output = Vec::new();
        reencode_gif(Cursor::new(input), &mut output, GifOptions::default()).unwrap();
        let (delays, repeat) = decoded_delays(&output);
        assert_eq!(delays, vec![10, 10]);
        assert_eq!(repeat, gif::Repeat::Finite(2));
    }

    #[test]
    fn refuses_what_isnt_a_gif() {
        let result = reencode_gif(Cursor::new(b"not a gif".to_vec()), Vec::new(), GifOptions::default());
        assert!(matches!(result, Err(MediaError::Unsupported(_))));
    }
}
