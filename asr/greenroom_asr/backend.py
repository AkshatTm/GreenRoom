from __future__ import annotations

import gc
from pathlib import Path
from typing import Any


class OutOfMemoryError(RuntimeError):
    pass


class BadAudioError(RuntimeError):
    pass


class ModelMissingError(RuntimeError):
    pass


class CrisperBackend:
    def __init__(self) -> None:
        self._model: Any = None
        self._model_name: str | None = None
        self._device: str = "cpu"
        self._dtype: str = "float32"

    def detect_device(self) -> tuple[str, str | None]:
        try:
            import torch

            if torch.cuda.is_available():
                return ("cuda", str(torch.cuda.get_device_name(0)))
        except Exception:
            pass
        return ("cpu", None)

    def clear_memory(self) -> None:
        self._model = None
        self._model_name = None
        gc.collect()
        try:
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass

    def load(self, model_name: str, device: str) -> tuple[str, str, str]:
        actual_device = device
        if actual_device == "cuda":
            detected, _ = self.detect_device()
            if detected != "cuda":
                actual_device = "cpu"
        dtype = "float16" if actual_device == "cuda" else "float32"
        if (
            self._model is not None
            and self._model_name == model_name
            and self._device == actual_device
            and self._dtype == dtype
        ):
            return (actual_device, model_name, dtype)

        self.clear_memory()
        try:
            from crisperwhisper import CrisperWhisperModel

            self._model = CrisperWhisperModel(
                model_name,
                backend="transformers",
                compute_type=dtype,
                device=actual_device,
            )
            self._model_name = model_name
            self._device = actual_device
            self._dtype = dtype
            return (actual_device, model_name, dtype)
        except Exception as exc:
            if is_cuda_oom(exc):
                self.clear_memory()
                raise OutOfMemoryError(str(exc)) from exc
            text = str(exc).lower()
            if "not found" in text or "localentrynotfound" in text or "offline" in text:
                raise ModelMissingError(str(exc)) from exc
            raise

    def transcribe(
        self,
        wav_path: str,
        language: str,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        path = Path(wav_path)
        if not path.is_file() or path.stat().st_size == 0:
            raise BadAudioError(f"Audio file missing or empty: {wav_path}")
        if self._model is None:
            raise ModelMissingError("Model is not loaded")
        try:
            result = self._model.transcribe(
                str(path),
                language=language,
                mode="verbatim",
                word_timestamps=True,
            )
        except Exception as exc:
            if is_cuda_oom(exc):
                self.clear_memory()
                raise OutOfMemoryError(str(exc)) from exc
            text = str(exc).lower()
            if "audio" in text or "soundfile" in text or "wav" in text or "libsndfile" in text:
                raise BadAudioError(str(exc)) from exc
            raise

        words: list[dict[str, Any]] = []
        raw_words = getattr(result, "words", None) or []
        for item in raw_words:
            start = getattr(item, "start", None)
            end = getattr(item, "end", None)
            word_text = str(getattr(item, "word", "")).strip()
            if not word_text or start is None or end is None:
                continue
            words.append(
                {
                    "word": word_text,
                    "start": round(float(start), 3),
                    "end": round(float(end), 3),
                }
            )

        segments = build_segments_from_words(words, gap_seconds=0.8)
        return (words, segments)


def is_cuda_oom(exc: BaseException) -> bool:
    name = type(exc).__name__.lower()
    message = str(exc).lower()
    return "outofmemory" in name or "out of memory" in message or "cuda error: out of memory" in message


def build_segments_from_words(
    words: list[dict[str, Any]],
    gap_seconds: float = 0.8,
) -> list[dict[str, Any]]:
    if not words:
        return []
    segments: list[dict[str, Any]] = []
    bucket: list[dict[str, Any]] = []
    for idx, token in enumerate(words):
        bucket.append(token)
        next_token = words[idx + 1] if idx + 1 < len(words) else None
        ends_sentence = token["word"][-1:] in ".!?"
        has_gap = (
            next_token is not None
            and (float(next_token["start"]) - float(token["end"])) > gap_seconds
        )
        if ends_sentence or has_gap or next_token is None:
            segments.append(
                {
                    "text": " ".join(w["word"] for w in bucket),
                    "start": bucket[0]["start"],
                    "end": bucket[-1]["end"],
                }
            )
            bucket = []
    return segments
