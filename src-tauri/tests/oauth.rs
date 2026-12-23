use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::thread;
use std::time::Duration;

use greenroom_lib::oauth::{is_allowed_url, parse_callback, wait_for_code};

#[test]
fn reads_the_code_or_the_error_from_the_callback() {
    assert_eq!(
        parse_callback("GET /callback?code=abc-123&state=x HTTP/1.1"),
        Some(Ok("abc-123".to_string()))
    );
    assert_eq!(
        parse_callback("GET /callback?error=access_denied&error_description=Denied+by+user HTTP/1.1"),
        Some(Err("Denied by user".to_string()))
    );
    assert_eq!(parse_callback("GET /favicon.ico HTTP/1.1"), None);
    assert_eq!(parse_callback("GET /callback HTTP/1.1"), None);
    assert_eq!(parse_callback("GET /callback?code=a%20b HTTP/1.1"), None);
}

#[test]
fn only_opens_the_project_sign_in_address() {
    assert!(is_allowed_url(
        "https://iczdnujanlnmizdogdwb.supabase.co/auth/v1/authorize?provider=google"
    ));
    assert!(!is_allowed_url("https://evil.example.com/auth/v1/authorize"));
    assert!(!is_allowed_url("file:///C:/Windows/System32/calc.exe"));
}

#[test]
fn waits_past_unrelated_requests_for_the_code() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let browser = thread::spawn(move || {
        let mut reply = String::new();
        for line in ["GET /favicon.ico", "GET /callback?code=xyz"] {
            let mut stream = TcpStream::connect(address).unwrap();
            write!(stream, "{line} HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
            reply.clear();
            stream.read_to_string(&mut reply).unwrap();
        }
        reply
    });
    let code = wait_for_code(&listener, Duration::from_secs(5), || false).unwrap();
    assert_eq!(code, "xyz");
    assert!(browser.join().unwrap().contains("Return to Green Room"));
}

#[test]
fn gives_up_after_the_timeout_or_when_cancelled() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    assert!(wait_for_code(&listener, Duration::from_millis(200), || false).is_err());
    assert!(wait_for_code(&listener, Duration::from_secs(60), || true).is_err());
}
