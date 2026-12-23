use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use crate::error::{AppError, AppResult};

pub const CALLBACK_PORT: u16 = 47623;
const AUTHORIZE_PREFIX: &str = "https://iczdnujanlnmizdogdwb.supabase.co/auth/v1/authorize?";
const WAIT: Duration = Duration::from_secs(180);

static ATTEMPT: AtomicU64 = AtomicU64::new(0);

pub fn is_allowed_url(url: &str) -> bool {
    url.starts_with(AUTHORIZE_PREFIX)
}

pub fn parse_callback(request_line: &str) -> Option<Result<String, String>> {
    let target = request_line.strip_prefix("GET ")?.split(' ').next()?;
    let query = target.strip_prefix("/callback?")?;
    let value = |name: &str| {
        query
            .split('&')
            .filter_map(|pair| pair.split_once('='))
            .find(|(key, _)| *key == name)
            .map(|(_, value)| value)
    };
    if let Some(code) = value("code") {
        let safe = !code.is_empty()
            && code.len() <= 512
            && code.chars().all(|c| c.is_ascii_alphanumeric() || "-_.~".contains(c));
        return safe.then(|| Ok(code.to_string()));
    }
    let reason = value("error_description").or_else(|| value("error"))?;
    Some(Err(reason.replace('+', " ").replace("%20", " ")))
}

fn answer(stream: &mut TcpStream, status: &str, message: &str) {
    let body = format!(
        "<!doctype html><meta charset=\"utf-8\"><title>Green Room</title><body style=\"background:#080808;color:#f0f0f0;font:18px system-ui;padding:48px\">{message}</body>"
    );
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
}

fn request_line(stream: &TcpStream) -> std::io::Result<String> {
    stream.set_nonblocking(false)?;
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    let mut reader = BufReader::new(stream).take(8192);
    let mut first = String::new();
    reader.read_line(&mut first)?;
    let mut header = String::new();
    while reader.read_line(&mut header)? > 2 {
        header.clear();
    }
    Ok(first.trim_end().to_string())
}

pub fn wait_for_code(
    listener: &TcpListener,
    timeout: Duration,
    cancelled: impl Fn() -> bool,
) -> AppResult<String> {
    let failed = |message: String| AppError::new("sign_in", message);
    listener
        .set_nonblocking(true)
        .map_err(|e| failed(e.to_string()))?;
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline && !cancelled() {
        let Ok((mut stream, _)) = listener.accept() else {
            thread::sleep(Duration::from_millis(100));
            continue;
        };
        let Ok(line) = request_line(&stream) else {
            continue;
        };
        match parse_callback(&line) {
            Some(Ok(code)) => {
                answer(&mut stream, "200 OK", "Signed in. Return to Green Room.");
                return Ok(code);
            }
            Some(Err(reason)) => {
                answer(&mut stream, "200 OK", "Sign-in did not finish. Return to Green Room.");
                return Err(failed(reason));
            }
            None => answer(&mut stream, "404 Not Found", "Nothing here."),
        }
    }
    Err(failed("Google sign-in was not completed.".to_string()))
}

pub fn sign_in(url: &str, open: impl FnOnce(&str) -> Result<(), String>) -> AppResult<String> {
    if !is_allowed_url(url) {
        return Err(AppError::invalid_input("Unexpected sign-in address"));
    }
    let attempt = ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
    let mut tries = 0;
    let listener = loop {
        match TcpListener::bind(("127.0.0.1", CALLBACK_PORT)) {
            Ok(listener) => break listener,
            Err(_) if tries < 10 => {
                tries += 1;
                thread::sleep(Duration::from_millis(100));
            }
            Err(e) => {
                return Err(AppError::new(
                    "sign_in",
                    format!("Could not listen for the sign-in result: {e}"),
                ))
            }
        }
    };
    open(url).map_err(|e| AppError::new("sign_in", e))?;
    wait_for_code(&listener, WAIT, || ATTEMPT.load(Ordering::SeqCst) != attempt)
}
