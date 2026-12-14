// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

use std::io::{BufRead, Seek, Write};

use fast_image_resize::{FilterType, ResizeAlg, ResizeOptions, Resizer};
use image::codecs::png::{CompressionType, FilterType as PngFilter, PngDecoder, PngEncoder};
use image::codecs::webp::WebPDecoder;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageFormat, ImageReader};

use crate::{MediaError, Output};

/// How still images are compressed: Telegram's longest side and a JPEG quality close to its own.
#[derive(Clone, Copy, Debug)]
pub struct StillOptions {
    pub max_side: u32,
    pub jpeg_quality: u8,
}

impl Default for StillOptions {
    fn default() -> Self {
        Self { max_side: 2560, jpeg_quality: 85 }
    }
}

/// Scales an image down to the longest side and re-encodes it: as a JPEG when it is opaque, else as a PNG. It is turned
/// as its EXIF orientation says, keeps its color profile and loses the rest of its metadata.
pub fn compress_still<R: BufRead + Seek, W: Write>(
    input: R,
    mut output: W,
    options: StillOptions,
) -> Result<Output, MediaError> {
    let reader = ImageReader::new(input).with_guessed_format()?;
    let format = reader.format().ok_or_else(|| MediaError::Unsupported("unknown image format".into()))?;
    if format == ImageFormat::Gif {
        return Err(MediaError::Unsupported("GIFs are re-encoded with the gif command".into()));
    }
    let mut input = reader.into_inner();
    if is_animated(format, &mut input)? {
        return Err(MediaError::Unsupported("animated images are sent as they are".into()));
    }

    let mut decoder = ImageReader::with_format(input, format).into_decoder()?;
    let orientation = decoder.orientation()?;
    let icc_profile = decoder.icc_profile()?;
    let mut image = DynamicImage::from_decoder(decoder)?;
    image.apply_orientation(orientation);
    let image = scale_down(image, options.max_side)?;

    let (width, height) = (image.width(), image.height());
    let mut encoded = Vec::new();
    let mimetype = if is_opaque(&image) {
        let rgb = image.into_rgb8();
        let mut encoder = jpeg_encoder::Encoder::new(&mut encoded, options.jpeg_quality);
        encoder.set_progressive(true);
        encoder.set_optimized_huffman_tables(true);
        if let Some(profile) = &icc_profile {
            encoder.add_icc_profile(profile).map_err(|e| MediaError::Failed(e.to_string()))?;
        }
        let (w, h) = jpeg_dimensions(width, height)?;
        encoder.encode(rgb.as_raw(), w, h, jpeg_encoder::ColorType::Rgb).map_err(|e| MediaError::Failed(e.to_string()))?;
        "image/jpeg"
    } else {
        let rgba = image.into_rgba8();
        let mut encoder = PngEncoder::new_with_quality(&mut encoded, CompressionType::Best, PngFilter::Adaptive);
        if let Some(profile) = icc_profile {
            // A PNG without its profile is still right in sRGB, which most are
            let _ = encoder.set_icc_profile(profile);
        }
        encoder.write_image(rgba.as_raw(), width, height, image::ExtendedColorType::Rgba8)?;
        "image/png"
    };
    output.write_all(&encoded)?;
    output.flush()?;
    Ok(Output { width, height, size: encoded.len() as u64, mimetype, frames: None })
}

fn is_animated<R: BufRead + Seek>(format: ImageFormat, input: &mut R) -> Result<bool, MediaError> {
    let start = input.stream_position()?;
    let animated = match format {
        ImageFormat::Png => PngDecoder::new(&mut *input)?.is_apng()?,
        ImageFormat::WebP => WebPDecoder::new(&mut *input)?.has_animation(),
        _ => false,
    };
    input.seek(std::io::SeekFrom::Start(start))?;
    Ok(animated)
}

fn is_opaque(image: &DynamicImage) -> bool {
    if !image.color().has_alpha() {
        return true;
    }
    // Screenshots often have an alpha channel that is opaque everywhere
    match image {
        DynamicImage::ImageLumaA8(i) => i.pixels().all(|p| p.0[1] == u8::MAX),
        DynamicImage::ImageRgba8(i) => i.pixels().all(|p| p.0[3] == u8::MAX),
        DynamicImage::ImageLumaA16(i) => i.pixels().all(|p| p.0[1] == u16::MAX),
        DynamicImage::ImageRgba16(i) => i.pixels().all(|p| p.0[3] == u16::MAX),
        other => other.to_rgba8().pixels().all(|p| p.0[3] == u8::MAX),
    }
}

fn scale_down(image: DynamicImage, max_side: u32) -> Result<DynamicImage, MediaError> {
    let (width, height) = (image.width(), image.height());
    let longest = width.max(height);
    if longest <= max_side {
        return Ok(image);
    }
    let scale = f64::from(max_side) / f64::from(longest);
    let new_width = ((f64::from(width) * scale).round() as u32).max(1);
    let new_height = ((f64::from(height) * scale).round() as u32).max(1);

    // Both outputs are 8-bit RGB or RGBA, so convert before resizing
    let source = if image.color().has_alpha() {
        DynamicImage::ImageRgba8(image.into_rgba8())
    } else {
        DynamicImage::ImageRgb8(image.into_rgb8())
    };
    let mut scaled = DynamicImage::new(new_width, new_height, source.color());
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3));
    Resizer::new().resize(&source, &mut scaled, &options).map_err(|e| MediaError::Failed(e.to_string()))?;
    Ok(scaled)
}

fn jpeg_dimensions(width: u32, height: u32) -> Result<(u16, u16), MediaError> {
    match (u16::try_from(width), u16::try_from(height)) {
        (Ok(w), Ok(h)) => Ok((w, h)),
        _ => Err(MediaError::Unsupported("too large for a JPEG".into())),
    }
}

#[cfg(test)]
mod tests {
    use image::{GenericImageView, Rgb, RgbImage, Rgba, RgbaImage};

    use std::io::Cursor;

    use super::*;

    fn compress_still_bytes(data: &[u8], options: StillOptions) -> Result<(Vec<u8>, Output), MediaError> {
        let mut output = Vec::new();
        let result = compress_still(Cursor::new(data), &mut output, options)?;
        Ok((output, result))
    }

    fn encode(image: &DynamicImage, format: ImageFormat) -> Vec<u8> {
        let mut data = Vec::new();
        image.write_to(&mut Cursor::new(&mut data), format).unwrap();
        data
    }

    fn noisy_rgb(width: u32, height: u32) -> RgbImage {
        RgbImage::from_fn(width, height, |x, y| Rgb([(x * 7 % 256) as u8, (y * 13 % 256) as u8, ((x ^ y) % 256) as u8]))
    }

    fn animated_png() -> Vec<u8> {
        let mut data = Vec::new();
        let mut encoder = png::Encoder::new(&mut data, 1, 1);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_animated(2, 0).unwrap();
        let mut writer = encoder.write_header().unwrap();
        writer.write_image_data(&[0, 0, 0, 255]).unwrap();
        writer.write_image_data(&[255, 0, 0, 255]).unwrap();
        writer.finish().unwrap();
        data
    }

    #[test]
    fn scales_an_opaque_image_to_the_longest_side_as_a_jpeg() {
        let input = encode(&DynamicImage::ImageRgb8(noisy_rgb(3000, 1000)), ImageFormat::Png);
        let (output, result) = compress_still_bytes(&input, StillOptions::default()).unwrap();
        assert_eq!((result.width, result.height, result.mimetype), (2560, 853, "image/jpeg"));
        assert_eq!(result.size, output.len() as u64);
        assert_eq!(image::guess_format(&output).unwrap(), ImageFormat::Jpeg);
    }

    #[test]
    fn sends_an_opaque_alpha_channel_as_a_jpeg() {
        let image = RgbaImage::from_fn(40, 30, |x, _| Rgba([x as u8, 0, 0, 255]));
        let input = encode(&DynamicImage::ImageRgba8(image), ImageFormat::Png);
        let (_, result) = compress_still_bytes(&input, StillOptions::default()).unwrap();
        assert_eq!((result.width, result.height, result.mimetype), (40, 30, "image/jpeg"));
    }

    #[test]
    fn keeps_transparency_as_a_png() {
        let image = RgbaImage::from_fn(5000, 20, |x, _| Rgba([0, 0, 255, if x % 2 == 0 { 0 } else { 255 }]));
        let input = encode(&DynamicImage::ImageRgba8(image), ImageFormat::Png);
        let (output, result) = compress_still_bytes(&input, StillOptions::default()).unwrap();
        assert_eq!((result.width, result.height, result.mimetype), (2560, 10, "image/png"));
        let decoded = image::load_from_memory(&output).unwrap();
        assert!(decoded.color().has_alpha());
    }

    #[test]
    fn turns_an_image_as_its_exif_orientation_says() {
        let mut jpeg = Vec::new();
        let mut encoder = jpeg_encoder::Encoder::new(&mut jpeg, 90);
        // EXIF with Orientation 6: the image is shown turned 90° clockwise
        let exif: &[u8] = &[
            b'E', b'x', b'i', b'f', 0, 0, b'M', b'M', 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0,
            0, 0, 0, 0,
        ];
        encoder.add_app_segment(1, exif.to_vec()).unwrap();
        encoder.encode(noisy_rgb(60, 20).as_raw(), 60, 20, jpeg_encoder::ColorType::Rgb).unwrap();
        let (output, result) = compress_still_bytes(&jpeg, StillOptions::default()).unwrap();
        assert_eq!((result.width, result.height), (20, 60));
        let decoded = image::load_from_memory(&output).unwrap();
        assert_eq!(decoded.dimensions(), (20, 60));
        assert!(!output.windows(4).any(|w| w == b"Exif"));
    }

    #[test]
    fn leaves_animations_and_gifs_to_others() {
        let gif = encode(&DynamicImage::ImageRgba8(RgbaImage::new(4, 4)), ImageFormat::Gif);
        assert!(matches!(compress_still_bytes(&gif, StillOptions::default()), Err(MediaError::Unsupported(_))));
        let apng = animated_png();
        assert!(matches!(compress_still_bytes(&apng, StillOptions::default()), Err(MediaError::Unsupported(_))));
        assert!(matches!(compress_still_bytes(b"nothing", StillOptions::default()), Err(MediaError::Unsupported(_))));
    }
}
