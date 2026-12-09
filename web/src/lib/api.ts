import type { ActionResult, CapabilityMatrix, CleanupPreview, ScanHistoryEntry, SystemHealthReport, TelemetrySnapshot } from './types';

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { const b = await res.json(); msg = b.error || msg; } catch {}
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  capabilities: () => fetch('/api/capabilities').then(j<CapabilityMatrix>),
  telemetry: () => fetch('/api/telemetry').then(j<TelemetrySnapshot>),
  scan: () => fetch('/api/health/scan', { method: 'POST' }).then(j<SystemHealthReport>),
  latest: () => fetch('/api/health/latest').then(j<SystemHealthReport>),
  history: () => fetch('/api/health/history').then(j<ScanHistoryEntry[]>),
  cleanupPreview: (targetIds?: string[]) => fetch('/api/cleanup/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetIds }) }).then(j<CleanupPreview>),
  cleanupApply: (previewId: string) => fetch('/api/cleanup/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ previewId }) }).then(j<ActionResult>),
  applyAction: (actionId: string) => fetch('/api/actions/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionId }) }).then(j<ActionResult>),
  topology: (deep = false) => fetch(`/api/network/topology${deep ? '?deep=1' : ''}`).then(j<any>),
  saveDeviceLabel: (id: string, name: string, tag: string) => fetch('/api/network/device-label', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, name, tag }) }).then(j<any>),
  toggleStartup: (name: string, sourceType: string, enable: boolean) => fetch('/api/startup/toggle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, sourceType, enable }) }).then(j<ActionResult>),
};
