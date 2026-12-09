import express from 'express';
import cors from 'cors';
import os from 'node:os';
import { getTelemetrySnapshot } from './telemetry.js';
import { runHealthScan } from './health.js';
import { applyCleanup, previewCleanup } from './cleanup.js';
import { applyAction, toggleStartup } from './actions.js';
import { scanTopology } from './scanners/topology.js';
import { writeDeviceLabel } from './store.js';
import type { CapabilityMatrix, ScanHistoryEntry, SystemHealthReport } from './types.js';
import { now } from './utils.js';

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT || 8787);
const history: ScanHistoryEntry[] = [];
let lastReport: SystemHealthReport | null = null;

app.get('/api/capabilities', (_req, res) => {
  const caps: CapabilityMatrix = {
    schemaVersion: 1,
    os: os.type(),
    platform: process.platform,
    release: os.release(),
    arch: os.arch(),
    hostname: os.hostname(),
    isElevated: false, // POC: unknown/false; Tauri/Rust will detect properly
    canCleanupTemp: true,
    canReadStartup: true,
    canExportReport: true,
    mode: 'web-poc',
  };
  res.json(caps);
});

app.get('/api/telemetry', async (_req, res) => {
  try { res.json(await getTelemetrySnapshot()); }
  catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.post('/api/health/scan', async (_req, res) => {
  try {
    const report = await runHealthScan();
    lastReport = report;
    history.unshift({ scanId: report.scanId, timestampMs: report.completedAtMs, healthScore: report.healthScore, grade: report.grade, summary: report.summary, durationMs: report.durationMs });
    if (history.length > 20) history.length = 20;
    res.json(report);
  } catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.get('/api/health/latest', (_req, res) => {
  if (!lastReport) return res.status(404).json({ error: 'No scan yet' });
  res.json(lastReport);
});

app.get('/api/health/history', (_req, res) => res.json(history));

app.get('/api/network/topology', async (_req, res) => {
  try { res.json(await scanTopology()); }
  catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.post('/api/network/device-label', async (req, res) => {
  try {
    const id = String(req.body?.id || '');
    const name = req.body?.name != null ? String(req.body.name).slice(0, 80) : undefined;
    const tag = req.body?.tag != null ? String(req.body.tag).slice(0, 40) : undefined;
    if (!id) return res.status(400).json({ error: 'id required' });
    const saved = await writeDeviceLabel(id, { name, tag });
    res.json({ ok: true, id, ...saved });
  } catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.post('/api/cleanup/preview', async (req, res) => {
  try { res.json(await previewCleanup(req.body?.targetIds)); }
  catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.post('/api/cleanup/apply', async (req, res) => {
  try {
    const previewId = String(req.body?.previewId || '');
    if (!previewId) return res.status(400).json({ error: 'previewId required' });
    res.json(await applyCleanup(previewId));
  } catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.post('/api/actions/apply', async (req, res) => {
  try {
    const actionId = String(req.body?.actionId || '');
    if (!actionId) return res.status(400).json({ error: 'actionId required' });
    res.json(await applyAction(actionId));
  } catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.post('/api/startup/toggle', async (req, res) => {
  try {
    const name = String(req.body?.name || '');
    const sourceType = String(req.body?.sourceType || '');
    const enable = Boolean(req.body?.enable);
    if (!name) return res.status(400).json({ error: 'name required' });
    res.json(await toggleStartup(name, sourceType, enable));
  } catch (e: any) { res.status(500).json({ error: e.message || String(e) }); }
});

app.get('/api/health/report/:scanId', (req, res) => {
  if (lastReport?.scanId === req.params.scanId) return res.json(lastReport);
  res.status(404).json({ error: 'Report not found in POC memory' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[upu-server] listening on http://0.0.0.0:${PORT}`);
  console.log(`[upu-server] platform=${process.platform} host=${os.hostname()} time=${new Date(now()).toISOString()}`);
});
