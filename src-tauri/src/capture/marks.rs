use std::time::{Duration, Instant};

#[derive(Debug, Clone)]
pub struct ProgressClock {
    last_out_time_us: i64,
    last_updated_at: Option<Instant>,
    t0_reached: bool,
}

impl Default for ProgressClock {
    fn default() -> Self {
        Self::new()
    }
}

impl ProgressClock {
    pub fn new() -> Self {
        Self {
            last_out_time_us: 0,
            last_updated_at: None,
            t0_reached: false,
        }
    }

    pub fn update_at(&mut self, out_time_us: i64, now: Instant) -> bool {
        let first_positive = !self.t0_reached && out_time_us > 0;
        if out_time_us > 0 {
            self.t0_reached = true;
        }
        self.last_out_time_us = out_time_us.max(0);
        self.last_updated_at = Some(now);
        first_positive
    }

    pub fn current_ms_at(&self, now: Instant) -> i64 {
        let base_ms = self.last_out_time_us / 1000;
        let offset_ms = self
            .last_updated_at
            .map(|t| now.saturating_duration_since(t).as_millis() as i64)
            .unwrap_or(0);
        base_ms + offset_ms
    }

    pub fn t0_reached(&self) -> bool {
        self.t0_reached
    }

    pub fn last_out_time_ms(&self) -> i64 {
        self.last_out_time_us / 1000
    }
}

#[derive(Debug, Clone, Default)]
pub struct MarkTracker {
    pub intro_ms: Option<i64>,
    pub conclusion_ms: Option<i64>,
}

impl MarkTracker {
    pub fn record(&mut self, kind: &str, mark_ms: i64) -> Option<i64> {
        let safe = mark_ms.max(0);
        match kind {
            "intro" => {
                self.intro_ms = Some(safe);
                Some(safe)
            }
            "conclusion" => {
                self.conclusion_ms = Some(safe);
                Some(safe)
            }
            _ => None,
        }
    }

    pub fn is_invalid(&self) -> bool {
        match (self.intro_ms, self.conclusion_ms) {
            (Some(intro), Some(conclusion)) => conclusion < intro,
            _ => false,
        }
    }
}

pub fn parse_out_time_us(line: &str) -> Option<i64> {
    let trimmed = line.trim();
    if let Some(val) = trimmed.strip_prefix("out_time_us=") {
        return val.trim().parse::<i64>().ok();
    }
    if let Some(val) = trimmed.strip_prefix("out_time_ms=") {
        return val.trim().parse::<i64>().ok();
    }
    None
}

pub fn compute_mark_ms(last_out_time_us: i64, elapsed_since_progress: Duration) -> i64 {
    (last_out_time_us.max(0) / 1000) + (elapsed_since_progress.as_millis() as i64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_progress_out_time_us() {
        assert_eq!(parse_out_time_us("out_time_us=1250000"), Some(1_250_000));
        assert_eq!(parse_out_time_us("out_time_us=N/A"), None);
        assert_eq!(parse_out_time_us("frame=42"), None);
    }

    #[test]
    fn computes_mark_from_progress_and_offset() {
        let base = Instant::now();
        let mut clock = ProgressClock::new();
        assert!(!clock.update_at(0, base));
        assert!(clock.update_at(42_000_000, base));
        assert!(!clock.update_at(42_500_000, base + Duration::from_millis(500)));
        let mark_ms = clock.current_ms_at(base + Duration::from_millis(620));
        assert_eq!(mark_ms, 42_620);
        assert_eq!(compute_mark_ms(42_500_000, Duration::from_millis(120)), 42_620);
    }

    #[test]
    fn tracks_latest_press_and_flags_out_of_order_marks() {
        let mut tracker = MarkTracker::default();
        assert!(!tracker.is_invalid());
        tracker.record("intro", 45_000);
        tracker.record("intro", 50_000);
        assert_eq!(tracker.intro_ms, Some(50_000));
        tracker.record("conclusion", 30_000);
        assert!(tracker.is_invalid());
        tracker.record("conclusion", 90_000);
        assert!(!tracker.is_invalid());
    }
}
