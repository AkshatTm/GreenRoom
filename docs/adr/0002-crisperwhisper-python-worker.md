ADR 0002: Why Green Room runs CrisperWhisper in an isolated uv-managed Python worker over JSON lines.

# ADR 0002: CrisperWhisper Python worker

## Status
Accepted

## Context
Standard Whisper models clean up disfluencies — removing "um", "uh", and repeated words ("the the") — which destroys the exact signals a speech-practice app needs to measure. CrisperWhisper preserves verbatim filler sounds (`[UM]`, `[UH]`), repeats, and word-level timestamps, and on Windows its supported backend is Python `transformers` + PyTorch CUDA (`ct2` is Linux-only).

## Decision
Run CrisperWhisper as a warm long-lived Python worker (`asr/greenroom_asr/worker.py`) communicating with Rust over newline-delimited JSON on stdin/stdout (with logs strictly on stderr).

- Bundle `uv.exe` as a sidecar and create an isolated Python 3.11 + CUDA PyTorch environment inside `%APPDATA%\com.akshattomar.greenroom\asr-env\` with `UV_CACHE_DIR`, `UV_PYTHON_INSTALL_DIR`, and `UV_PYTHON_PREFERENCE=only-managed` confined to the app data folder.
- Store Hugging Face weights in `%APPDATA%\com.akshattomar.greenroom\models\` and launch the worker with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1` once cached.
- Handle 4 GB VRAM limits (RTX 2050) via automatic OOM fallback: requested model (`turbo` fp16) → `medium` fp16 → CPU `float32`.

## Consequences
- Verbatim transcripts preserve fillers, false starts, and consecutive repeats with word timestamps.
- Recording and 3-pass self-review never block on Python setup or GPU failures; failed jobs stay retryable in SQLite.
- Standard CrisperWhisper weights are non-commercial; Green Room documents this clearly in `README.md`, `docs/ASR.md`, and `THIRD_PARTY_NOTICES.md`.
