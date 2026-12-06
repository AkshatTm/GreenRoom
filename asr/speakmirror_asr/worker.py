from __future__ import annotations

import json
import logging
import os
import sys
import warnings
from typing import Any

from speakmirror_asr.backend import CrisperBackend
from speakmirror_asr.protocol import WorkerSession


def main() -> int:
    os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    warnings.filterwarnings("ignore")
    logging.basicConfig(stream=sys.stderr, level=logging.WARNING)

    protocol_out = sys.stdout
    sys.stdout = sys.stderr

    def emit(message: dict[str, Any]) -> None:
        line = json.dumps(message, ensure_ascii=False)
        protocol_out.write(line + "\n")
        protocol_out.flush()

    session = WorkerSession(backend=CrisperBackend(), emit=emit)
    for raw_line in sys.stdin:
        session.handle_line(raw_line)
        if session.shutdown_requested:
            break
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
