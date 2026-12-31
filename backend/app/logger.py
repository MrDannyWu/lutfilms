"""Structured rotating file + console + ring-buffer diagnostic logger for LutFilms."""

from __future__ import annotations

import collections
import datetime
import itertools
import json
import logging
import os
import platform
import re
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

from .runtime_paths import get_log_dir

LOG_DIR: Path = get_log_dir()
LOG_FILE: Path = LOG_DIR / "lutfilms.log"

_RING_MAXLEN = 500
_RING_BUFFER: collections.deque[dict[str, Any]] = collections.deque(maxlen=_RING_MAXLEN)
_SEQ_COUNTER = itertools.count(1)
_INITIALIZED = False

_LEVEL_RANK = {"DEBUG": 10, "INFO": 20, "WARNING": 30, "ERROR": 40, "CRITICAL": 50}


def get_active_log_file() -> Path:
    """Return the active rotating log file path, honoring runtime env overrides."""
    return LOG_FILE


class RingBufferHandler(logging.Handler):
    """Stores structured log records in a bounded in-memory deque for `/api/logs` diagnostics."""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            ctx = getattr(record, "context", None)
            source = "client" if record.name.endswith(".client") else "server"
            entry: dict[str, Any] = {
                "seq": next(_SEQ_COUNTER),
                "timestamp": datetime.datetime.fromtimestamp(record.created).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3],
                "level": record.levelname,
                "source": source,
                "logger": record.name,
                "event": getattr(record, "event", "general"),
                "durationMs": getattr(record, "duration_ms", None),
                "message": record.getMessage(),
            }
            if isinstance(ctx, dict) and ctx:
                entry["context"] = ctx
            if record.exc_info:
                entry["traceback"] = logging.Formatter().formatException(record.exc_info)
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
        base = f"{ts} | {record.levelname:<7} | {record.name:<18} | {event:<22}{dur_str} | {record.getMessage()}{ctx_str}"
        if record.exc_info:
            base += "\n" + self.formatException(record.exc_info)
        return base


def setup_logging(level: int = logging.INFO) -> logging.Logger:
    """Idempotently configure root `lutfilms` logger with RotatingFileHandler + StreamHandler + RingBuffer."""
    global _INITIALIZED, LOG_DIR, LOG_FILE
    root_logger = logging.getLogger("lutfilms")
    if _INITIALIZED:
        return root_logger

    LOG_DIR = get_log_dir()
    LOG_FILE = LOG_DIR / "lutfilms.log"

    root_logger.setLevel(level)
    root_logger.propagate = False

    formatter = StructuredFileFormatter()

    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        file_handler = RotatingFileHandler(
            LOG_FILE,
            maxBytes=5 * 1024 * 1024,
            backupCount=4,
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


def get_recent_logs(
    limit: int = 120,
    min_level: str = "INFO",
    event_filter: str = "",
) -> list[dict[str, Any]]:
    threshold = _LEVEL_RANK.get(min_level.upper(), 20)
    ev_q = event_filter.strip().lower()
    filtered = [
        item
        for item in _RING_BUFFER
        if _LEVEL_RANK.get(item.get("level", "INFO"), 20) >= threshold
        and (not ev_q or ev_q in str(item.get("event", "")).lower())
    ]
    capped = max(1, min(int(limit), _RING_MAXLEN))
    return list(reversed(filtered[-capped:]))


def get_log_summary() -> dict[str, Any]:
    snapshot = list(_RING_BUFFER)
    info_cnt = 0
    warn_cnt = 0
    err_cnt = 0
    last_error: dict[str, Any] | None = None
    for item in snapshot:
        lvl = item.get("level", "INFO")
        if lvl == "WARNING":
            warn_cnt += 1
        elif lvl in ("ERROR", "CRITICAL"):
            err_cnt += 1
            last_error = {
                "timestamp": item.get("timestamp", ""),
                "event": item.get("event", ""),
                "message": item.get("message", ""),
            }
        else:
            info_cnt += 1
    return {
        "totalBuffered": len(snapshot),
        "capacity": _RING_MAXLEN,
        "infoCount": info_cnt,
        "warningCount": warn_cnt,
        "errorCount": err_cnt,
        "lastError": last_error,
    }


def _redact_user_paths(text: str) -> str:
    """Replace OS username segments in local file paths for privacy-safe bug report exports."""
    try:
        home = str(Path.home())
        if home and len(home) > 3:
            text = text.replace(home, "<USER_HOME>")
            text = text.replace(home.replace("\\", "/"), "<USER_HOME>")
    except Exception:
        pass
    text = re.sub(r"([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\s\"']+", r"\1<USER>", text)
    text = re.sub(r"(/Users/|/home/)[^/\s\"']+", r"\1<USER>", text)
    return text


def format_diagnostic_report(
    *,
    app_version: str,
    extra_meta: dict[str, Any] | None = None,
    limit: int = 250,
    redact_paths: bool = True,
) -> str:
    """Build a standalone plain-text diagnostic bundle suitable for issue troubleshooting."""
    now_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    summary = get_log_summary()
    header_lines = [
        "========================================================================",
        f"LUTFILMS Optical Darkroom Workstation - Diagnostic Report (v{app_version})",
        f"Generated At : {now_utc}",
        f"OS Platform  : {platform.system()} {platform.release()} ({platform.machine()})",
        f"Python       : {platform.python_version()} ({sys.platform})",
        "Origin       : Official Free Open Source — https://github.com/MrDannyWu/lutfilms (www.lutfilms.com)",
        "Notice       : If obtained via any paid reseller, request a refund and report the seller.",
        f"License      : Code (v2.7.0+) GNU AGPL-3.0 | Color & Frame Assets CC BY-NC-ND 4.0",
        f"Log File     : {LOG_FILE}",
        f"Ring Summary : total={summary['totalBuffered']}/{summary['capacity']} "
        f"(INFO={summary['infoCount']}, WARNING={summary['warningCount']}, ERROR={summary['errorCount']})",
    ]
    if extra_meta:
        for k, v in extra_meta.items():
            header_lines.append(f"{k:<13}: {v}")
    header_lines.append("========================================================================")
    header_lines.append("")

    entries = list(_RING_BUFFER)[-max(1, min(int(limit), _RING_MAXLEN)) :]
    body_lines: list[str] = []
    for item in entries:
        dur = item.get("durationMs")
        dur_str = f" [{dur:.1f}ms]" if isinstance(dur, (int, float)) else ""
        ctx = item.get("context")
        ctx_str = f" | {json.dumps(ctx, ensure_ascii=False)}" if isinstance(ctx, dict) and ctx else ""
        src = str(item.get("source", "server")).upper()
        line = (
            f"{item.get('timestamp', '')} | {item.get('level', 'INFO'):<7} | {src:<6} | "
            f"{item.get('event', '-'):<22}{dur_str} | {item.get('message', '')}{ctx_str}"
        )
        body_lines.append(line)
        tb = item.get("traceback")
        if tb:
            body_lines.append(str(tb).rstrip())

    report = "\n".join(header_lines + (body_lines or ["(No log entries recorded in buffer)"])) + "\n"
    if redact_paths and os.environ.get("LUTFILMS_DISABLE_LOG_REDACT") != "1":
        report = _redact_user_paths(report)
    return report
