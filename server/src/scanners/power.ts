import { runPwsh } from '../powershell.js';
import { scanPowerMac } from './macos/power.js';

export interface PowerScanResult {
  activePlan?: string;
  activePlanGuid?: string;
  isHighPerformance: boolean;
  recommendations: string[];
  summary: string;
  onAC?: boolean;
  lowPowerMode?: boolean;
  thermal?: { speedLimit?: number; schedulerLimit?: number; availableCpus?: number; throttled: boolean };
  battery?: { percent?: number; charging?: boolean; cycleCount?: number; condition?: string; healthPercent?: number };
}

export async function scanPower(): Promise<PowerScanResult> {
  if (process.platform === 'darwin') return scanPowerMac();
  const raw = await runPwsh('powercfg /getactivescheme');
  const guidMatch = raw.match(/Power Scheme GUID: ([a-f0-9-]+)/i);
  const nameMatch = raw.match(/\((.+)\)\s*$/m);
  const guid = guidMatch?.[1];
  const name = nameMatch?.[1]?.trim();
  const isHigh = /high performance|alto rendimiento|ultimate performance|rendimiento m/i.test(raw);
  const recs: string[] = [];
  if (!isHigh) recs.push('Switch to High Performance/Ultimate Performance when plugged in for maximum responsiveness (tradeoff: higher power use).');
  recs.push('Disable unnecessary background apps and startup items for better idle performance.');
  return {
    activePlan: name || raw || undefined,
    activePlanGuid: guid,
    isHighPerformance: isHigh,
    recommendations: recs,
    summary: isHigh ? `Power plan "${name}" favors performance.` : `Active power plan is "${name || 'unknown'}"; performance plan may improve responsiveness on AC power.`,
  };
}
