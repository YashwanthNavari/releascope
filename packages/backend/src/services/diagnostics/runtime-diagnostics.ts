import { sanitizeGitHubMessage } from '../github/github.errors.js';
import { config } from '../../config.js';

export interface DiagnosticEvent {
  id: string;
  timestamp: string;
  source: 'backend' | 'github' | 'monitoring' | 'ai' | 'storage' | 'health';
  level: 'info' | 'warn' | 'error';
  code: string;
  message: string;
}

const MAX_EVENTS = 50;
const events: DiagnosticEvent[] = [];
let eventCounter = 0;

export function recordDiagnosticEvent(
  source: DiagnosticEvent['source'],
  level: DiagnosticEvent['level'],
  code: string,
  message: string
): DiagnosticEvent {
  const entry: DiagnosticEvent = {
    id: `evt-${++eventCounter}`,
    timestamp: new Date().toISOString(),
    source,
    level,
    code,
    message: sanitizeGitHubMessage(message, config.githubToken)
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/(AKIA|ASIA)[0-9A-Z]{16}/g, '[REDACTED]')
  };

  events.unshift(entry);
  if (events.length > MAX_EVENTS) {
    events.length = MAX_EVENTS;
  }
  return entry;
}

export function getRecentDiagnosticEvents(limit = 20): DiagnosticEvent[] {
  return events.slice(0, Math.min(MAX_EVENTS, Math.max(1, limit)));
}

export function clearDiagnosticEvents(): void {
  events.length = 0;
}
