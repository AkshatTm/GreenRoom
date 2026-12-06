from __future__ import annotations

import json
from typing import Any

from speakmirror_asr.backend import (
    BadAudioError,
    ModelMissingError,
    OutOfMemoryError,
    build_segments_from_words,
)
from speakmirror_asr.protocol import WorkerSession


class FakeBackend:
    def __init__(
        self,
        fail_load: dict[tuple[str, str], Exception] | None = None,
        fail_transcribe: dict[tuple[str, str], Exception] | None = None,
    ) -> None:
        self.fail_load = fail_load or {}
        self.fail_transcribe = fail_transcribe or {}
        self.loaded: tuple[str, str] | None = None
        self.cleared = 0

    def detect_device(self) -> tuple[str, str | None]:
        return ("cuda", "NVIDIA GeForce RTX 2050")

    def clear_memory(self) -> None:
        self.cleared += 1
        self.loaded = None

    def load(self, model_name: str, device: str) -> tuple[str, str, str]:
        if (model_name, device) in self.fail_load:
            raise self.fail_load[(model_name, device)]
        self.loaded = (model_name, device)
        dtype = "float16" if device == "cuda" else "float32"
        return (device, model_name, dtype)

    def transcribe(
        self,
        wav_path: str,
        language: str,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        assert self.loaded is not None
        if wav_path == "missing.wav":
            raise BadAudioError("missing file")
        if self.loaded in self.fail_transcribe:
            raise self.fail_transcribe[self.loaded]
        words = [
            {"word": "So", "start": 0.2, "end": 0.4},
            {"word": "[UM]", "start": 0.45, "end": 0.7},
            {"word": f"hello-{language}.", "start": 0.8, "end": 1.2},
        ]
        return (words, build_segments_from_words(words))


def run_messages(backend: FakeBackend, messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    emitted: list[dict[str, Any]] = []
    session = WorkerSession(backend=backend, emit=emitted.append, progress_interval_s=60.0)
    for msg in messages:
        session.handle_line(json.dumps(msg))
    return emitted


def test_ping_load_transcribe_and_shutdown() -> None:
    backend = FakeBackend()
    out = run_messages(
        backend,
        [
            {"id": "1", "type": "ping"},
            {"id": "2", "type": "load", "model": "turbo", "device": "cuda"},
            {"id": "3", "type": "transcribe", "wav": "ok.wav", "language": "en"},
            {"id": "4", "type": "shutdown"},
        ],
    )
    assert out[0]["type"] == "pong"
    assert out[0]["gpu"] == "NVIDIA GeForce RTX 2050"
    assert out[0]["model_loaded"] is False
    assert out[1]["type"] == "pong"
    assert out[1]["model_loaded"] is True
    assert out[1]["model"] == "turbo"
    assert out[2]["type"] == "result"
    assert out[2]["device"] == "cuda"
    assert out[2]["dtype"] == "float16"
    assert len(out[2]["words"]) == 3
    assert len(out[2]["segments"]) == 1
    assert out[3]["type"] == "pong"
    assert backend.cleared >= 1


def test_oom_on_turbo_falls_back_to_medium_cuda() -> None:
    backend = FakeBackend(
        fail_transcribe={("turbo", "cuda"): OutOfMemoryError("CUDA out of memory")}
    )
    out = run_messages(
        backend,
        [
            {"id": "1", "type": "load", "model": "turbo", "device": "cuda"},
            {"id": "2", "type": "transcribe", "wav": "ok.wav", "language": "en"},
        ],
    )
    assert out[1]["type"] == "result"
    assert out[1]["device"] == "cuda"
    assert out[1]["model"] == "medium"
    assert out[1]["dtype"] == "float16"


def test_oom_on_medium_falls_back_to_cpu_float32() -> None:
    backend = FakeBackend(
        fail_transcribe={
            ("turbo", "cuda"): OutOfMemoryError("CUDA out of memory"),
            ("medium", "cuda"): OutOfMemoryError("CUDA out of memory"),
        }
    )
    out = run_messages(
        backend,
        [
            {"id": "1", "type": "load", "model": "turbo", "device": "cuda"},
            {"id": "2", "type": "transcribe", "wav": "ok.wav", "language": "en"},
        ],
    )
    assert out[1]["type"] == "result"
    assert out[1]["device"] == "cpu"
    assert out[1]["dtype"] == "float32"


def test_error_codes_for_bad_audio_model_missing_and_invalid_json() -> None:
    backend = FakeBackend(fail_load={("turbo", "cuda"): ModelMissingError("missing weights")})
    emitted: list[dict[str, Any]] = []
    session = WorkerSession(backend=backend, emit=emitted.append, progress_interval_s=60.0)
    session.handle_line("{not json")
    session.handle_line(json.dumps({"id": "a", "type": "unknown"}))
    session.handle_line(json.dumps({"id": "b", "type": "load", "model": "turbo", "device": "cuda"}))
    assert emitted[0]["code"] == "internal"
    assert emitted[1]["code"] == "internal"
    assert emitted[2]["code"] == "model_missing"

    backend_ok = FakeBackend()
    out = run_messages(
        backend_ok,
        [
            {"id": "1", "type": "load", "model": "turbo", "device": "cuda"},
            {"id": "2", "type": "transcribe", "wav": "missing.wav", "language": "en"},
        ],
    )
    assert out[1]["type"] == "error"
    assert out[1]["code"] == "bad_audio"
