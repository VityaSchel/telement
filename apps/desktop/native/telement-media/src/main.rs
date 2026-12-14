// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

use std::fs::File;
use std::io::{BufReader, BufWriter};
use std::path::Path;
use std::process::ExitCode;

use telement_media::{
    GifOptions, MediaError, Output, StillOptions, compress_still, encode_gif, read_frames, reencode_gif, verify_file,
};

const USAGE: &str = "\
Usage:
  telement-media gif <input.gif> <output.gif>
  telement-media frames <input.frames> <output.gif>
  telement-media image <input> <output>
  telement-media telegram   (JSON lines on stdin and stdout, see src/telegram/protocol.rs)
  telement-media verify <file> <file.minisig> <public key> <name>
  telement-media --version

Prints what it wrote as JSON. Exits with 1 when it fails, 2 on wrong arguments and 3 when the input is something it
leaves as it is, such as an animated PNG.";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("--version") => {
            println!("{}", env!("CARGO_PKG_VERSION"));
            return ExitCode::SUCCESS;
        }
        Some("telegram") => return telement_media::telegram::run(),
        Some("verify") => return verify(&args[1..]),
        _ => {}
    }
    let [command, input, output] = args.as_slice() else {
        return usage_error("wrong arguments");
    };
    let (input, output) = (Path::new(input), Path::new(output));

    let result = match command.as_str() {
        "gif" => run(input, output, |reader, writer| reencode_gif(reader, writer, GifOptions::default())),
        "frames" => run(input, output, |reader, writer| {
            let (frames, last_duration) = read_frames(reader)?;
            encode_gif(frames, last_duration, gifski::Repeat::Infinite, writer, GifOptions::default())
        }),
        "image" => run(input, output, |reader, writer| compress_still(reader, writer, StillOptions::default())),
        other => return usage_error(&format!("unknown command {other}")),
    };
    match result {
        Ok(written) => {
            println!("{}", serde_json::to_string(&written).expect("the output serializes"));
            ExitCode::SUCCESS
        }
        Err(error) => {
            let _ = std::fs::remove_file(output);
            eprintln!("{error}");
            ExitCode::from(error.exit_code() as u8)
        }
    }
}

fn run(
    input: &Path,
    output: &Path,
    convert: impl FnOnce(BufReader<File>, &mut BufWriter<File>) -> Result<Output, MediaError>,
) -> Result<Output, MediaError> {
    let reader = BufReader::new(File::open(input)?);
    let mut writer = BufWriter::new(File::create(output)?);
    let written = convert(reader, &mut writer)?;
    writer.into_inner().map_err(|e| MediaError::Failed(e.to_string()))?.sync_all()?;
    Ok(written)
}

/// Checks an update's signature: prints its trusted comment as JSON, or exits with 1 and why it was refused.
fn verify(args: &[String]) -> ExitCode {
    let [file, signature, public_key, name] = args else {
        return usage_error("verify takes a file, its signature, the public key and the file's name");
    };
    match verify_file(Path::new(file), Path::new(signature), public_key, name) {
        Ok(comment) => {
            println!("{}", serde_json::json!({ "trustedComment": comment }));
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("{error}");
            ExitCode::from(error.exit_code() as u8)
        }
    }
}

fn usage_error(message: &str) -> ExitCode {
    eprintln!("{message}\n\n{USAGE}");
    ExitCode::from(2)
}
