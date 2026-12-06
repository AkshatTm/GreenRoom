from __future__ import annotations

import json
import threading
import time
from typing import Any, Callable, Protocol

from speakmirror_asr.backend import (
    BadAudioError,
    ModelMissingError,
    OutOfMemoryError,
)


class AsrBackendProtocol(Protocol):
    def detect_device(self) -> tuple[str, str | None]: ...
    def clear_memory(self) -> None: ...
    def load(self, model_name: str, device: str) -> tuple[str, str, str]: ...
    def transcribe(
        self,
        wav_path: str,
        language: str,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]: ...


EmitFn = Callable[[dict[str, Any]], None]


class WorkerSession:
    def __init__(
        self,
        backend: AsrBackendProtocol,
        emit: EmitFn,
        progress_interval_s: float = 1.5,
    ) -> None:
        self._backend = backend
        self._emit = emit
        self._progress_interval_s = progress_interval_s
        self._model_loaded = False
        self._model_name: str | None = None
        self._device: str = "cpu"
        self._dtype: str = "float32"
        self._shutdown_requested = False

    @property
    def shutdown_requested(self) -> bool:
        return self._shutdown_requested

    def handle_line(self, raw_line: str) -> None:
        text = raw_line.strip()
        if not text:
            return
        try:
            request = json.loads(text)
        except json.JSONDecodeError as exc:
            self._emit_error("", "internal", f"Invalid JSON request: {exc}")
            return
        if not isinstance(request, dict):
            self._emit_error("", "internal", "Request must be a JSON object")
            return
        req_id = str(request.get("id", ""))
        req_type = str(request.get("type", ""))
        if req_type == "ping":
            self._handle_ping(req_id)
        elif req_type == "load":
            model = str(request.get("model", "turbo"))
            device = str(request.get("device", "cuda"))
            self._handle_load(req_id, model, device)
        elif req_type == "transcribe":
            wav = str(request.get("wav", ""))
            language = str(request.get("language", "en"))
            self._handle_transcribe(req_id, wav, language)
        elif req_type == "shutdown":
            self._shutdown_requested = True
            self._backend.clear_memory()
            self._emit({"id": req_id, "type": "pong", "device": self._device, "gpu": None, "model_loaded": False, "model": None})
        else:
            self._emit_error(req_id, "internal", f"Unknown request type: {req_type}")

    def _emit_error(self, req_id: str, code: str, message: str) -> None:
        self._emit({"id": req_id, "type": "error", "code": code, "message": message})

    def _handle_ping(self, req_id: str) -> None:
        detected_device, gpu = self._backend.detect_device()
        device = self._device if self._model_loaded else detected_device
        self._emit(
            {
                "id": req_id,
                "type": "pong",
                "device": device,
                "gpu": gpu,
                "model_loaded": self._model_loaded,
                "model": self._model_name,
            }
        )

    def _run_with_progress(self, req_id: str, stage: str, fn: Callable[[], Any]) -> Any:
        stop_event = threading.Event()
        started = time.monotonic()

        def heartbeat() -> None:
            while not stop_event.wait(self._progress_interval_s):
                elapsed = round(time.monotonic() - started, 2)
                self._emit(
                    {
                        "id": req_id,
                        "type": "progress",
                        "stage": stage,
                        "elapsed_s": elapsed,
                    }
                )

        thread = threading.Thread(target=heartbeat, daemon=True)
        thread.start()
        try:
            return fn()
        finally:
            stop_event.set()
            thread.join(timeout=0.2)

    def _load_with_fallback(self, model: str, device: str) -> tuple[str, str, str]:
        attempts: list[tuple[str, str]] = [(model, device)]
        if device == "cuda":
            if model != "medium":
                attempts.append(("medium", "cuda"))
            attempts.append((model if model != "large" else "medium", "cpu"))

        last_oom: OutOfMemoryError | None = None
        for candidate_model, candidate_device in attempts:
            try:
                actual_device, actual_model, dtype = self._backend.load(
                    candidate_model, candidate_device
                )
                self._device = actual_device
                self._model_name = actual_model
                self._dtype = dtype
                self._model_loaded = True
                return (actual_device, actual_model, dtype)
            except OutOfMemoryError as exc:
                last_oom = exc
                self._model_loaded = False
                self._backend.clear_memory()
                continue
        if last_oom is not None:
            raise last_oom
        raise ModelMissingError("Failed to load model")

    def _handle_load(self, req_id: str, model: str, device: str) -> None:
        try:
            self._run_with_progress(
                req_id,
                "loading",
                lambda: self._load_with_fallback(model, device),
            )
            _, gpu = self._backend.detect_device()
            self._emit(
                {
                    "id": req_id,
                    "type": "pong",
                    "device": self._device,
                    "gpu": gpu,
                    "model_loaded": self._model_loaded,
                    "model": self._model_name,
                }
            )
        except OutOfMemoryError as exc:
            self._emit_error(req_id, "oom", str(exc))
        except ModelMissingError as exc:
            self._emit_error(req_id, "model_missing", str(exc))
        except Exception as exc:
            self._emit_error(req_id, "internal", str(exc))

    def _transcribe_with_oom_fallback(
        self,
        wav: str,
        language: str,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        if not self._model_loaded:
            self._load_with_fallback(self._model_name or "turbo", self._device or "cuda")
        try:
            return self._backend.transcribe(wav, language)
        except OutOfMemoryError:
            self._backend.clear_memory()
            self._model_loaded = False
            if self._device == "cuda" and self._model_name != "medium":
                try:
                    self._load_with_fallback("medium", "cuda")
                    return self._backend.transcribe(wav, language)
                except OutOfMemoryError:
                    self._backend.clear_memory()
                    self._model_loaded = False
            fallback_model = self._model_name if self._model_name not in (None, "large") else "medium"
            self._load_with_fallback(fallback_model, "cpu")
            return self._backend.transcribe(wav, language)

    def _handle_transcribe(self, req_id: str, wav: str, language: str) -> None:
        started = time.monotonic()
        try:
            words, segments = self._run_with_progress(
                req_id,
                "transcribing",
                lambda: self._transcribe_with_oom_fallback(wav, language),
            )
            elapsed = round(time.monotonic() - started, 3)
            self._emit(
                {
                    "id": req_id,
                    "type": "result",
                    "words": words,
                    "segments": segments,
                    "device": self._device,
                    "model": self._model_name or "turbo",
                    "dtype": self._dtype,
                    "seconds": elapsed,
                }
            )
        except BadAudioError as exc:
            self._emit_error(req_id, "bad_audio", str(exc))
        except OutOfMemoryError as exc:
            self._emit_error(req_id, "oom", str(exc))
        except ModelMissingError as exc:
            self._emit_error(req_id, "model_missing", str(exc))
        except Exception as exc:
            self._emit_error(req_id, "internal", str(exc))
