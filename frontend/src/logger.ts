export interface ClientLogEntry {
  timestamp: string;
  level: 'INFO' | 'WARNING' | 'ERROR';
  event: string;
  durationMs?: number;
  message: string;
  context?: Record<string, unknown>;
}

const CLIENT_RING: ClientLogEntry[] = [];
const MAX_CLIENT_LOGS = 120;

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export function recordClientLog(
  level: 'INFO' | 'WARNING' | 'ERROR',
  event: string,
  message: string,
  context?: Record<string, unknown>,
  durationMs?: number
): void {
  const entry: ClientLogEntry = {
    timestamp: nowTimestamp(),
    level,
    event,
    durationMs: durationMs !== undefined ? Math.round(durationMs * 10) / 10 : undefined,
    message,
    context,
  };
  CLIENT_RING.push(entry);
  if (CLIENT_RING.length > MAX_CLIENT_LOGS) {
    CLIENT_RING.splice(0, CLIENT_RING.length - MAX_CLIENT_LOGS);
  }

  if (level === 'ERROR') {
    console.error(`[LutFilms:${event}] ${message}`, context ?? '');
  } else if (level === 'WARNING') {
    console.warn(`[LutFilms:${event}] ${message}`, context ?? '');
  }

  // Forward warnings & errors asynchronously to backend rotating log file
  if (level === 'WARNING' || level === 'ERROR') {
    fetch('/api/client-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    }).catch(() => {});
  }
}

export function getClientLogs(): ClientLogEntry[] {
  return [...CLIENT_RING].reverse();
}

export function clearClientLogs(): void {
  CLIENT_RING.length = 0;
}


