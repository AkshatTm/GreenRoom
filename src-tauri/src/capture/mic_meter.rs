use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::SampleFormat;
use tauri::ipc::Channel;

use crate::capture::devices::find_cpal_input_device;
use crate::commands::MicLevelSample;
use crate::error::{AppError, AppResult};

pub struct MicMeterHandle {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl MicMeterHandle {
    pub fn stop(mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for MicMeterHandle {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
    }
}

struct Accumulator {
    sum_sq: f64,
    count: usize,
    last_emit: Instant,
}

impl Accumulator {
    fn new() -> Self {
        Self {
            sum_sq: 0.0,
            count: 0,
            last_emit: Instant::now(),
        }
    }

    fn push_sample(&mut self, sample: f64) {
        self.sum_sq += sample * sample;
        self.count += 1;
    }

    fn maybe_flush(&mut self, channel: &Channel<MicLevelSample>) {
        if self.last_emit.elapsed() < Duration::from_millis(50) {
            return;
        }
        let rms = if self.count > 0 {
            (self.sum_sq / self.count as f64).sqrt()
        } else {
            0.0
        };
        let dbfs = 20.0 * rms.max(1e-6).log10();
        let _ = channel.send(MicLevelSample { dbfs, rms });
        self.sum_sq = 0.0;
        self.count = 0;
        self.last_emit = Instant::now();
    }
}

pub fn start_mic_meter_stream(
    mic_name: Option<String>,
    channel: Channel<MicLevelSample>,
) -> AppResult<MicMeterHandle> {
    let (device_opt, _) = find_cpal_input_device(mic_name.as_deref());
    let device = device_opt.ok_or_else(|| AppError::capture("No microphone found"))?;
    let supported = device
        .default_input_config()
        .map_err(|e| AppError::capture(format!("Could not read microphone format: {e}")))?;

    let stop = Arc::new(AtomicBool::new(false));
    let stop_flag = Arc::clone(&stop);

    let thread = thread::spawn(move || {
        let acc = Arc::new(Mutex::new(Accumulator::new()));
        let config: cpal::StreamConfig = supported.into();
        let stream = match supported.sample_format() {
            SampleFormat::F32 => {
                let acc_cb = Arc::clone(&acc);
                let ch_cb = channel.clone();
                device.build_input_stream(
                    config,
                    move |data: &[f32], _| {
                        if let Ok(mut guard) = acc_cb.lock() {
                            for &s in data {
                                guard.push_sample(f64::from(s));
                            }
                            guard.maybe_flush(&ch_cb);
                        }
                    },
                    |_| {},
                    None,
                )
            }
            SampleFormat::I16 => {
                let acc_cb = Arc::clone(&acc);
                let ch_cb = channel.clone();
                device.build_input_stream(
                    config,
                    move |data: &[i16], _| {
                        if let Ok(mut guard) = acc_cb.lock() {
                            for &s in data {
                                guard.push_sample(f64::from(s) / f64::from(i16::MAX));
                            }
                            guard.maybe_flush(&ch_cb);
                        }
                    },
                    |_| {},
                    None,
                )
            }
            SampleFormat::U16 => {
                let acc_cb = Arc::clone(&acc);
                let ch_cb = channel.clone();
                device.build_input_stream(
                    config,
                    move |data: &[u16], _| {
                        if let Ok(mut guard) = acc_cb.lock() {
                            for &s in data {
                                let norm = (f64::from(s) - 32768.0) / 32768.0;
                                guard.push_sample(norm);
                            }
                            guard.maybe_flush(&ch_cb);
                        }
                    },
                    |_| {},
                    None,
                )
            }
            _ => return,
        };

        let Ok(stream) = stream else {
            return;
        };
        if stream.play().is_err() {
            return;
        }
        while !stop_flag.load(Ordering::SeqCst) {
            thread::sleep(Duration::from_millis(25));
        }
    });

    Ok(MicMeterHandle {
        stop,
        thread: Some(thread),
    })
}
