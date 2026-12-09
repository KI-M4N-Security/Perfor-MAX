import os from 'node:os';
import si from 'systeminformation';
import type { TelemetrySnapshot } from './types.js';
import { clamp, now } from './utils.js';

let lastNet = { rx: 0, tx: 0, ts: 0 };
let lastDisk = { r: 0, w: 0, ts: 0 };

export async function getTelemetrySnapshot(): Promise<TelemetrySnapshot> {
  const [load, mem, netStats, fsStats, temp, processes] = await Promise.all([
    si.currentLoad().catch(() => null),
    si.mem().catch(() => null),
    si.networkStats().catch(() => []),
    si.disksIO().catch(() => null),
    si.cpuTemperature().catch(() => null),
    si.processes().catch(() => null),
  ]);

  const ts = now();
  const rx = (netStats || []).reduce((a, n) => a + (n.rx_bytes || 0), 0);
  const tx = (netStats || []).reduce((a, n) => a + (n.tx_bytes || 0), 0);
  const dtNet = lastNet.ts ? Math.max(1, ts - lastNet.ts) / 1000 : 1;
  const netRxBps = lastNet.ts ? Math.max(0, (rx - lastNet.rx) / dtNet) : 0;
  const netTxBps = lastNet.ts ? Math.max(0, (tx - lastNet.tx) / dtNet) : 0;
  lastNet = { rx, tx, ts };

  const r = fsStats?.rIO_sec ?? fsStats?.rIO ?? 0;
  const w = fsStats?.wIO_sec ?? fsStats?.wIO ?? 0;
  // disksIO gives per-second on some platforms; fallback to delta
  let diskReadBps = (fsStats?.rIO_sec ?? 0) * 512;
  let diskWriteBps = (fsStats?.wIO_sec ?? 0) * 512;
  if (!fsStats?.rIO_sec && fsStats) {
    const dtD = lastDisk.ts ? Math.max(1, ts - lastDisk.ts) / 1000 : 1;
    diskReadBps = lastDisk.ts ? Math.max(0, ((fsStats.rIO || 0) - lastDisk.r) / dtD) * 512 : 0;
    diskWriteBps = lastDisk.ts ? Math.max(0, ((fsStats.wIO || 0) - lastDisk.w) / dtD) * 512 : 0;
  }
  lastDisk = { r: fsStats?.rIO || 0, w: fsStats?.wIO || 0, ts };

  const total = mem?.total || os.totalmem();
  // Prefer total - available: accurate and consistent on Windows, macOS and Linux.
  const used = (mem?.total && mem?.available != null)
    ? mem.total - mem.available
    : (mem?.active || (total - (mem?.available || os.freemem())));

  return {
    timestampMs: ts,
    cpuPercent: clamp(load?.currentLoad ?? 0, 0, 100),
    cpuTempC: typeof temp?.main === 'number' && temp.main > 0 ? temp.main : null,
    memoryUsedBytes: used,
    memoryTotalBytes: total,
    memoryUsedPercent: clamp((used / total) * 100, 0, 100),
    diskReadBps: Math.max(0, diskReadBps),
    diskWriteBps: Math.max(0, diskWriteBps),
    netRxBps,
    netTxBps,
    processCount: processes?.all ?? 0,
    uptimeSeconds: os.uptime(),
  };
}
