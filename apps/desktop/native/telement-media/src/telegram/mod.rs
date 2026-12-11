// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

//! Signs in to the user's own Telegram account to read their saved GIFs and stickers, for Telement Desktop to
//! import them. The session lives in memory only and is logged out whenever the command ends.

mod api;
mod grammers_api;
mod protocol;
mod session;
mod stripped;

use std::io::{BufRead, Write};
use std::ops::ControlFlow;
use std::path::PathBuf;
use std::rc::Rc;

use tokio::sync::mpsc;

pub use api::{ApiError, Document, Favorites, Preview, SetDetail, SetSummary, TelegramApi};
pub use protocol::{Command, Event};
pub use session::{Events, Session};

struct Stdout;

impl Events for Stdout {
    fn emit(&self, event: Event) {
        let mut out = std::io::stdout().lock();
        let _ = serde_json::to_writer(&mut out, &event);
        let _ = out.write_all(b"\n");
        let _ = out.flush();
    }
}

/// Runs the `telegram` command: JSON lines in on stdin, out on stdout, until `logout` or stdin closes.
pub fn run() -> std::process::ExitCode {
    let runtime = match tokio::runtime::Builder::new_current_thread().enable_all().build() {
        Ok(runtime) => runtime,
        Err(_) => return std::process::ExitCode::FAILURE,
    };
    let (sender, receiver) = mpsc::unbounded_channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines() {
            let Ok(line) = line else { break };
            if line.trim().is_empty() {
                continue;
            }
            let command = serde_json::from_str::<Command>(&line).map_err(|_| ());
            if sender.send(Some(command)).is_err() {
                return;
            }
        }
        let _ = sender.send(None);
    });
    tokio::task::LocalSet::new().block_on(&runtime, serve(receiver));
    std::process::ExitCode::SUCCESS
}

async fn serve(mut commands: mpsc::UnboundedReceiver<Option<Result<Command, ()>>>) {
    let events = Rc::new(Stdout);
    let mut session = None;
    loop {
        let next = tokio::select! {
            next = commands.recv() => next.flatten(),
            () = stop_signal() => None,
        };
        let Some(command) = next else { break };
        let Ok(command) = command else {
            events.emit(Event::failure("badCommand"));
            continue;
        };
        match (&mut session, command) {
            (None, Command::Start { api_id, api_hash, dir, app_version, lang_code }) => {
                let dir = PathBuf::from(dir);
                if api_id <= 0 || api_hash.is_empty() || !dir.is_dir() {
                    events.emit(Event::failure("notConfigured"));
                    continue;
                }
                let api = grammers_api::GrammersApi::new(api_id, api_hash, app_version, lang_code);
                session = Some(Session::new(api, Rc::clone(&events), dir));
                events.emit(Event::Ready);
            }
            (None, Command::Logout) => {
                events.emit(Event::LoggedOut);
                return;
            }
            (None, _) => events.emit(Event::failure("notStarted")),
            (Some(session), command) => {
                if session.handle(command).await == ControlFlow::Break(()) {
                    return;
                }
            }
        }
    }
    match &mut session {
        Some(session) => session.log_out().await,
        None => events.emit(Event::LoggedOut),
    }
}

/// Desktop stops the helper with a signal when it can't ask it to log out first, as when it quits.
async fn stop_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let (Ok(mut term), Ok(mut hangup)) = (signal(SignalKind::terminate()), signal(SignalKind::hangup())) else {
            return std::future::pending().await;
        };
        tokio::select! {
            _ = term.recv() => {}
            _ = hangup.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
