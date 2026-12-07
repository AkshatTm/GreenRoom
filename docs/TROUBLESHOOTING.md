Common Windows 11 issues (camera, mic, GPU/CUDA, setup downloads, Defender, A/V sync, blank window) and how to collect logs.

# Troubleshooting

## Camera blocked by Windows privacy settings

**Symptom**: Device check shows `"Windows is blocking camera access..."` or preview never starts.  
**Fix**: Click **Open Windows camera settings** in the banner (or open **Settings → Privacy & security → Camera**) and enable both **Camera access** and **Let desktop apps access your camera**. Do the same under **Microphone** if the mic level bar stays flat.

## Camera in use by another app

**Symptom**: `"Camera is in use by another app. Close it, then choose Retry."`  
**Fix**: Windows DirectShow only allows one application to read a webcam at a time. Close Zoom, Teams, OBS, browser tabs using the webcam, or Windows Camera, then click **Retry**.

## No NVIDIA GPU found

**Symptom**: Setup shows `"No NVIDIA GPU found — transcription will use the CPU (slow)"` and Device check notes `"Using CPU encoding"`.  
**Fix**: Green Room still works fully on CPU using `libx264` (`veryfast`) for video and `float32` CPU inference for CrisperWhisper. Switch **Settings → Transcription → Model size** to `small` for faster CPU transcription.

## CUDA out of memory (OOM)

**Symptom**: Summary shows `"Transcribed on CPU (GPU ran out of memory)"` or transcription fails on `large`.  
**Fix**: Keep **Model size** on `turbo` (default for 4 GB VRAM GPUs like RTX 2050) or `medium`. Close GPU-heavy apps (games, local LLMs, browser hardware-accelerated video editors) before starting a session, then click **Retry** on the job chip.

## First-run setup download failed

**Symptom**: Setup stops during the Python environment or CrisperWhisper model step.  
**Fix**:
- Check your internet connection and available disk space (~6 GB free recommended for Python env + `turbo` model).
- Click **Start setup** again — `uv` and Hugging Face resume from cached downloads inside `%APPDATA%\com.akshattomar.greenroom\`.
- You can click **Skip for now** to practise and self-review immediately; queued recordings will transcribe once setup completes later.

## Windows Defender SmartScreen or false positive

**Symptom**: Windows SmartScreen prompts `"Windows protected your PC"` when running an unsigned indie installer.  
**Fix**:
1. Verify the installer's SHA-256 matches `SHA256SUMS.txt` from the GitHub Release:
   ```powershell
   Get-FileHash .\GreenRoom_3.0.0_x64-setup.exe -Algorithm SHA256
   ```
2. Click **More info → Run anyway**. Green Room uses a custom NSIS script without `nsis_tauri_utils.dll` to avoid common Tauri installer false positives.

## A/V drift during long recordings

**Symptom**: Video and audio drift noticeably out of sync over a 5-minute take.  
**Fix**:
- Lower **Settings → Devices → Resolution** from `1080p` to `720p`.
- Click **Settings → Recording → Re-check** to confirm `h264_nvenc` is active if you have an NVIDIA GPU.
- Avoid USB hubs for external webcams and microphones.

## Blank white or dark window on launch

**Symptom**: Window opens empty or displays a connection refused error.  
**Fix**:
- Make sure you installed **Green Room 3.0.0** (not the broken v2.0.0 dev-mode installer).
- Confirm Microsoft Edge WebView2 Runtime is installed (included in Windows 11; reinstall from Microsoft if damaged).

## Collecting logs for a bug report

Open **Settings → Data → Open data folder** (or browse to `%APPDATA%\com.akshattomar.greenroom\logs\`) and attach:
- `app.log` — startup, migration, config validation, and capture errors.
- `asr.log` — Python worker startup, device/dtype/model selection, RTF timings, and tracebacks.
