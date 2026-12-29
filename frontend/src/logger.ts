export interface ClientLogEntry {
  timestamp: string;
  level: 'INFO' | 'WARNING' | 'ERROR';
  source?: 'client' | 'server';
  logger?: string;
  event: string;
  durationMs?: number;
  message: string;
  context?: Record<string, unknown>;
}

const CLIENT_RING: ClientLogEntry[] = [];
const MAX_CLIENT_LOGS = 250;
let globalHandlersInstalled = false;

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
    source: 'client',
    logger: 'lutfilms.ui',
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

export function installGlobalClientErrorHandlers(): void {
  if (globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;

  window.addEventListener('error', (ev: ErrorEvent) => {
    const msg = ev.message || 'Uncaught runtime error';
    recordClientLog('ERROR', 'ui_uncaught_error', msg, {
      filename: ev.filename || undefined,
      lineno: ev.lineno || undefined,
      colno: ev.colno || undefined,
    });
  });

  window.addEventListener('unhandledrejection', (ev: PromiseRejectionEvent) => {
    const reason =
      ev.reason instanceof Error
        ? ev.reason.message
        : typeof ev.reason === 'string'
        ? ev.reason
        : 'Unhandled promise rejection';
    recordClientLog('ERROR', 'ui_unhandled_rejection', reason);
  });
}

export function getClientLogs(): ClientLogEntry[] {
  return [...CLIENT_RING].reverse();
}

export function clearClientLogs(): void {
  CLIENT_RING.length = 0;
}

export interface UnifiedDiagnosticLogItem {
  timestamp: string;
  level: string;
  source: 'client' | 'server';
  event: string;
  durationMs?: number | null;
  message: string;
}

/**
 * Chronologically merge frontend ring-buffer logs with backend structured logs,
 * deduplicating client WARNING/ERROR events already forwarded to `/api/client-log`.
 */
export function mergeDiagnosticLogs(
  clientLogs: ClientLogEntry[],
  serverLogs: Array<{
    timestamp: string;
    level: string;
    source?: string;
    logger?: string;
    event: string;
    durationMs?: number | null;
    message: string;
  }>,
  minLevel: 'ALL' | 'WARNING' | 'ERROR' = 'ALL',
  limit = 120
): UnifiedDiagnosticLogItem[] {
  const rank = (lvl: string): number => {
    const up = lvl.toUpperCase();
    if (up === 'ERROR' || up === 'CRITICAL') return 40;
    if (up === 'WARNING') return 30;
    return 20;
  };
  const minRank = minLevel === 'ERROR' ? 40 : minLevel === 'WARNING' ? 30 : 20;

  const forwardedKeys = new Set<string>();
  const unified: UnifiedDiagnosticLogItem[] = [];

  for (const s of serverLogs) {
    if (rank(s.level) < minRank) continue;
    const isClientMirror = s.source === 'client' || Boolean(s.logger && s.logger.endsWith('.client'));
    if (isClientMirror) {
      forwardedKeys.add(`${s.event}|${s.message}`);
    }
    unified.push({
      timestamp: s.timestamp,
      level: s.level,
      source: isClientMirror ? 'client' : 'server',
      event: s.event,
      durationMs: s.durationMs,
      message: s.message,
    });
  }

  for (const c of clientLogs) {
    if (rank(c.level) < minRank) continue;
    if (forwardedKeys.has(`${c.event}|${c.message}`)) continue;
    unified.push({
      timestamp: c.timestamp,
      level: c.level,
      source: 'client',
      event: c.event,
      durationMs: c.durationMs,
      message: c.message,
    });
  }

  unified.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
  return unified.slice(0, limit);
}
