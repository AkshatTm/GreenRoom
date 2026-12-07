CrisperWhisper worker protocol, model sizes, VRAM fallback, isolated uv layout, offline mode, and weights licence for Green Room.

# ASR worker reference

Green Room runs verbatim speech-to-text locally using a warm Python worker (`asr/greenroom_asr/worker.py`) powered by `crisperwhisper[transformers]==2.1.0` and `torch==2.9.1+cu128`.

## Protocol (JSON lines)

Requests arrive on stdin; responses go to stdout (one JSON object per line). All diagnostic logging goes strictly to stderr (`%APPDATA%\com.akshattomar.greenroom\logs\asr.log`).

Requests:
```json
{"id":"<uuid>","type":"ping"}
{"id":"<uuid>","type":"load","model":"turbo","device":"cuda"}
{"id":"<uuid>","type":"transcribe","wav":"C:\\...\\audio.wav","language":"en"}
{"id":"<uuid>","type":"shutdown"}
```

Responses:
```json
{"id":"<uuid>","type":"pong","device":"cuda","gpu":"NVIDIA GeForce RTX 2050","model_loaded":true,"model":"turbo"}
{"id":"<uuid>","type":"progress","stage":"loading","elapsed_s":3.2}
{"id":"<uuid>","type":"result","words":[{"word":"So","start":0.52,"end":0.71}],"segments":[{"text":"So ...","start":0.52,"end":4.10}],"device":"cuda","model":"turbo","dtype":"float16","seconds":14.2}
{"id":"<uuid>","type":"error","code":"oom","message":"..."}
```

Error codes: `oom`, `model_missing`, `bad_audio`, `internal`.

## Model choices and VRAM

| Model | Target hardware | Notes |
|---|---|---|
| `small` | Low-VRAM GPU / CPU | Fastest, smallest download |
| `medium` | 4 GB VRAM GPU | Balanced accuracy; automatic OOM fallback target |
| `turbo` | **Default** (RTX 2050, 4 GB VRAM) | Fast `float16` CUDA inference, strong verbatim accuracy |
| `large` | ≥ 6–8 GB VRAM GPU | Allowed in Settings; marked "may not fit in 4 GB VRAM" |

## Out-of-memory fallback

If CUDA throws an out-of-memory error during `load` or `transcribe`:
1. The worker clears the CUDA cache (`torch.cuda.empty_cache()`) and retries once with `medium` (`float16` on CUDA).
2. If `medium` also fails on CUDA, it falls back to `cpu` (`float32`), records `asr_device = "cpu"` in `metrics`, and Green Room displays `"Transcribed on CPU (GPU ran out of memory)"` on Summary.

## Environment layout and offline mode

Everything stays inside `%APPDATA%\com.akshattomar.greenroom\`:
- `asr-env\` — `pyproject.toml`, `uv.lock`, `greenroom_asr/`, and `.venv\` created by bundled `uv.exe`.
- `uv-cache\` — `UV_CACHE_DIR`
- `uv-python\` — `UV_PYTHON_INSTALL_DIR` (with `UV_PYTHON_PREFERENCE=only-managed`)
- `models\` — `HF_HOME` (Hugging Face cache)

Nothing is written to `%LOCALAPPDATA%\uv` or `%APPDATA%\uv`. The worker sets `HF_HUB_DISABLE_XET=1` for proxy stability. Once models exist under `models\hub`, `AsrManager` always launches the worker with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`, guaranteeing fully offline operation after Setup.

## Self-test

`resources/selftest.wav` is a bundled 5-second English clip containing `"um"` and repeated `"the the"`. **Test transcription** in Setup and Settings sends it to the worker and verifies word-level timestamps return cleanly.

## Licence note on CrisperWhisper weights

Standard CrisperWhisper model weights published by Nyra Health are **non-commercial** (personal use only). See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
