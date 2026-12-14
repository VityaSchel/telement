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
use std::path::PathBuf;
use std::rc::Rc;

use tokio::sync::mpsc;

use protocol::{Command, Event};
use session::{Events, Session};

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
            if sender.send(command).is_err() {
                return;
            }
        }
    });
    tokio::task::LocalSet::new().block_on(&runtime, serve(receiver));
    std::process::ExitCode::SUCCESS
}

async fn serve(mut commands: mpsc::UnboundedReceiver<Result<Command, ()>>) {
    let events = Rc::new(Stdout);
    let mut session = None;
    // Listened for once, so that a signal that comes while a command is handled is still seen
    let stop = stop_signal();
    tokio::pin!(stop);
    loop {
        let next = tokio::select! {
            next = commands.recv() => next,
            () = &mut stop => None,
        };
        let Some(command) = next else { break };
        let Ok(command) = command else {
            events.emit(Event::failure("badCommand"));
            continue;
        };
        match (&mut session, command) {
            (_, Command::Logout) => break,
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
            (None, _) => events.emit(Event::failure("notStarted")),
            (Some(session), command) => session.handle(command).await,
        }
    }
    match &mut session {
        Some(session) => session.log_out().await,
        None => events.emit(Event::LoggedOut),
    }
}

/// SIGTERM, SIGHUP or Ctrl-C, as the system or a terminal sends them; Desktop sends `logout` and closes stdin instead.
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
