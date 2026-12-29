"""Reliable local workstation launcher for LutFilms Optical Bench."""

from __future__ import annotations

import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "4")
os.environ.setdefault("OMP_NUM_THREADS", "4")

import socket
import sys
import threading
import time
import urllib.request
import webbrowser

import uvicorn


def find_available_port(preferred: int = 8765) -> int:
    for port in range(preferred, preferred + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return preferred


def open_browser_when_ready(url: str) -> None:
    health_url = f"{url}/api/health"
    for _ in range(50):
        try:
            with urllib.request.urlopen(health_url, timeout=0.5) as resp:
                if resp.status == 200:
                    webbrowser.open(url)
                    return
        except Exception:
            time.sleep(0.2)
    webbrowser.open(url)


def main() -> None:
    from app.logger import LOG_FILE, get_logger, log_event, setup_logging
    from app.version import APP_VERSION
    import logging

    setup_logging()
    boot_logger = get_logger("launcher")
    port = find_available_port(8765)
    url = f"http://192.168.31.44:{port}"

    print("=" * 70)
    print(f"  LUTFILMS v{APP_VERSION} - 81-Band Spectral Darkroom & 16F Optical Bench")
    print(f"  Workstation URL : {url}")
    print(f"  Diagnostic Log  : {LOG_FILE}")
    print("  Camera RAW      : ARW / RAF / CR3 / CR2 / NEF / DNG / ORF / RW2 / 3FR")
    print("  Close this window to stop the local server.")
    print("=" * 70)

    log_event(
        boot_logger,
        logging.INFO,
        "server_start",
        f"Starting LutFilms optical bench on {url}",
        context={"port": port, "logFile": str(LOG_FILE)},
    )

    if "--no-browser" not in sys.argv:
        threading.Thread(target=open_browser_when_ready, args=(url,), daemon=True).start()

    from app.main import app

    uvicorn.run(app, host="0.0.0.0", port=port, log_level="info")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
    except Exception as exc:
        print(f"\n[ERROR] Server failed to start: {exc}", file=sys.stderr)
        input("\nPress Enter to close...")
        sys.exit(1)

