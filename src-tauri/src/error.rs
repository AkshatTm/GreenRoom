use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("{message}")]
    Coded { code: &'static str, message: String },
}

impl AppError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self::Coded {
            code,
            message: message.into(),
        }
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new("not_found", message)
    }

    pub fn invalid_input(message: impl Into<String>) -> Self {
        Self::new("invalid_input", message)
    }

    pub fn locked(message: impl Into<String>) -> Self {
        Self::new("locked", message)
    }

    pub fn db(err: impl std::fmt::Display) -> Self {
        Self::new("db_error", err.to_string())
    }

    pub fn io(err: impl std::fmt::Display) -> Self {
        Self::new("io_error", err.to_string())
    }

    pub fn capture(message: impl Into<String>) -> Self {
        Self::new("capture_error", message)
    }

    pub fn asr(message: impl Into<String>) -> Self {
        Self::new("asr_error", message)
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Coded { code, .. } => code,
        }
    }
}

#[derive(Serialize)]
struct SerializedError<'a> {
    code: &'a str,
    message: String,
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        match self {
            Self::Coded { code, message } => {
                let payload = SerializedError {
                    code,
                    message: message.clone(),
                };
                payload.serialize(serializer)
            }
        }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(value: rusqlite::Error) -> Self {
        Self::db(value)
    }
}

impl From<std::io::Error> for AppError {
    fn from(value: std::io::Error) -> Self {
        Self::io(value)
    }
}

impl From<serde_json::Error> for AppError {
    fn from(value: serde_json::Error) -> Self {
        Self::new("json_error", value.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
