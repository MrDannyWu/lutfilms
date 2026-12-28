"""Structured rotating file + console + ring-buffer diagnostic logger for LutFilms."""

from __future__ import annotations

import collections
import datetime
import json
import logging
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

from .runtime_paths import get_log_dir

LOG_DIR: Path = get_log_dir()
LOG_FILE: Path = LOG_DIR / "lutfilms.log"

_RING_BUFFER: collections.deque[dict[str, Any]] = collections.deque(maxlen=300)
_INITIALIZED = False


class RingBufferHandler(logging.Handler):
    """Stores structured log records in a bounded in-memory deque for `/api/logs` diagnostics."""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            ctx = getattr(record, "context", None)
            entry: dict[str, Any] = {
                "timestamp": datetime.datetime.fromtimestamp(record.created).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3],
                "level": record.levelname,
                "logger": record.name,
                "event": getattr(record, "event", "general"),
                "durationMs": getattr(record, "duration_ms", None),
                "message": record.getMessage(),
            }
            if isinstance(ctx, dict) and ctx:
                entry["context"] = ctx
            _RING_BUFFER.append(entry)
        except Exception:
            pass


class StructuredFileFormatter(logging.Formatter):
    """Readable single-line structured log format with optional JSON context tail."""

    def format(self, record: logging.LogRecord) -> str:
        ts = datetime.datetime.fromtimestamp(record.created).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
        event = getattr(record, "event", "-")
        dur = getattr(record, "duration_ms", None)
        dur_str = f" [{dur:.1f}ms]" if isinstance(dur, (int, float)) else ""
        ctx = getattr(record, "context", None)
        ctx_str = f" | {json.dumps(ctx, ensure_ascii=False)}" if isinstance(ctx, dict) and ctx else ""
        base = f"{ts} | {record.levelname:<7} | {record.name:<18} | {event:<20}{dur_str} | {record.getMessage()}{ctx_str}"
        if record.exc_info:
            base += "\n" + self.formatException(record.exc_info)
        return base


def setup_logging(level: int = logging.INFO) -> logging.Logger:
    """Idempotently configure root `lutfilms` logger with RotatingFileHandler + StreamHandler + RingBuffer."""
    global _INITIALIZED
    root_logger = logging.getLogger("lutfilms")
    if _INITIALIZED:
        return root_logger

    root_logger.setLevel(level)
    root_logger.propagate = False

    formatter = StructuredFileFormatter()

    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        file_handler = RotatingFileHandler(
            LOG_FILE,
            maxBytes=5 * 1024 * 1024,
            backupCount=3,
            encoding="utf-8",
        )
        file_handler.setLevel(level)
        file_handler.setFormatter(formatter)
        root_logger.addHandler(file_handler)
    except OSError:
        # Gracefully continue with console + memory logging if filesystem is read-only
        pass

    if getattr(sys, "stderr", None) is not None:
        console_handler = logging.StreamHandler()
        console_handler.setLevel(level)
        console_handler.setFormatter(formatter)
        root_logger.addHandler(console_handler)

    ring_handler = RingBufferHandler()
    ring_handler.setLevel(logging.DEBUG)
    root_logger.addHandler(ring_handler)

    _INITIALIZED = True
    return root_logger


def get_logger(subname: str = "") -> logging.Logger:
    setup_logging()
    return logging.getLogger(f"lutfilms.{subname}" if subname else "lutfilms")


def log_event(
    logger: logging.Logger,
    level: int,
    event: str,
    message: str,
    *,
    duration_ms: float | None = None,
    context: dict[str, Any] | None = None,
    exc_info: bool = False,
) -> None:
    logger.log(
        level,
        message,
        exc_info=exc_info,
        extra={
            "event": event,
            "duration_ms": round(duration_ms, 2) if duration_ms is not None else None,
            "context": context or {},
        },
    )


def get_recent_logs(limit: int = 100, min_level: str = "INFO") -> list[dict[str, Any]]:
    level_rank = {"DEBUG": 10, "INFO": 20, "WARNING": 30, "ERROR": 40, "CRITICAL": 50}
    threshold = level_rank.get(min_level.upper(), 20)
    filtered = [
        item for item in _RING_BUFFER if level_rank.get(item.get("level", "INFO"), 20) >= threshold
    ]
    return list(reversed(filtered[-max(1, min(limit, 300)) :]))

