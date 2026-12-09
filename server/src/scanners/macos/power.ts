import { run } from '../../shell.js';
import { clamp } from '../../utils.js';
import type { PowerScanResult } from '../power.js';

function numberAfter(text: string, key: string): number | undefined {
  const m = text.match(new RegExp(`^\\s*${key}\\s+(-?\\d+)`, 'im'));
  return m ? Number(m[1]) : undefined;
}

function ioregValue(text: string, key: string): string | undefined {
  const m = text.match(new RegExp(`"${key}"\\s*=\\s*"?([^"\\n]+)"?`));
  return m?.[1]?.trim();
}

function parsePmsetKeys(text: string): Record<string, number> {
  const keys: Record<string, number> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([a-z0-9_]+)\s+(-?\d+)\b/i);
    if (m) keys[m[1].toLowerCase()] = Number(m[2]);
  }
  return keys;
}

export async function scanPowerMac(): Promise<PowerScanResult> {
  const [pmset, batt, therm, ioreg] = await Promise.all([
    run('pmset', ['-g'], 8000),
    run('pmset', ['-g', 'batt'], 8000),
    run('pmset', ['-g', 'therm'], 8000),
    run('ioreg', ['-rn', 'AppleSmartBattery'], 8000),
  ]);

  const keys = parsePmsetKeys(pmset.stdout);
  const lowPowerMode = keys.lowpowermode === 1 || keys.powermode === 2;
  const highPowerMode = keys.powermode === 1;
  const onAC = /AC Power/i.test(batt.stdout);
  const batteryMatch = batt.stdout.match(/(\d+)%/);
  const charging = /charging|charged/i.test(batt.stdout) && !/discharging/i.test(batt.stdout);
  const batteryPercent = batteryMatch ? Number(batteryMatch[1]) : undefined;

  const speedLimit = Number(therm.stdout.match(/CPU_Speed_Limit\s*=\s*(\d+)/i)?.[1] || 100);
  const schedulerLimit = Number(therm.stdout.match(/CPU_Scheduler_Limit\s*=\s*(\d+)/i)?.[1] || 100);
  const availableCpus = Number(therm.stdout.match(/CPU_Available_CPUs\s*=\s*(\d+)/i)?.[1] || 0);
  const throttled = speedLimit < 100 || schedulerLimit < 100;

  const cycleCount = Number(ioregValue(ioreg.stdout, 'CycleCount') || 0) || undefined;
  const condition = ioregValue(ioreg.stdout, 'Condition');
  const maxCapacity = Number(ioregValue(ioreg.stdout, 'MaxCapacity') || 0) || undefined;
  const designCapacity = Number(ioregValue(ioreg.stdout, 'DesignCapacity') || 0) || undefined;
  const healthPercent = maxCapacity && designCapacity && maxCapacity > 20 && designCapacity > 100
    ? clamp(Math.round((maxCapacity / designCapacity) * 100), 0, 120)
    : undefined;

  const isHighPerformance = onAC && !lowPowerMode;
  const activePlan = `${onAC ? 'AC Power' : batteryPercent != null ? `Battery ${batteryPercent}%` : 'Battery'}${lowPowerMode ? ' · Low Power Mode' : highPowerMode ? ' · High Power Mode' : ''}`;

  const recs: string[] = [];
  if (lowPowerMode) recs.push('Low Power Mode is enabled. On AC power, turn it off in System Settings → Battery for maximum responsiveness.');
  else if (!onAC && batteryPercent != null && batteryPercent < 25) recs.push('Running on low battery. Connect power before heavy or sustained workloads.');
  else recs.push('Power settings favor performance on AC power.');
  if (throttled) recs.push(`Thermal pressure detected (CPU speed limit ${speedLimit}%). Improve airflow and avoid sustained heavy loads until limits recover.`);
  if (condition && !/normal/i.test(condition)) recs.push(`Battery condition reports "${condition}". Consider an Apple battery service if endurance or peak power drops.`);
  recs.push('Use native arm64 apps where possible; Rosetta/Intel apps increase heat and reduce battery life on Apple Silicon.');

  const summary = lowPowerMode
    ? `Low Power Mode is ON${onAC ? ' while plugged in' : ''}; expect reduced peak performance.`
    : throttled
      ? `Power is ${onAC ? 'AC' : 'battery'}, but macOS is thermally limiting the CPU (${speedLimit}%).`
      : `Power is ${onAC ? 'AC' : 'battery'}${batteryPercent != null ? ` (${batteryPercent}%)` : ''} and performance settings look healthy.`;

  return {
    activePlan,
    activePlanGuid: undefined,
    isHighPerformance,
    recommendations: recs,
    summary,
    lowPowerMode,
    onAC,
    thermal: { speedLimit, schedulerLimit, availableCpus, throttled },
    battery: batteryPercent != null || cycleCount || condition
      ? { percent: batteryPercent, charging, cycleCount, condition, healthPercent }
      : undefined,
  };
}
