import os from 'node:os';
import { run } from '../../shell.js';
import { clamp } from '../../utils.js';

export interface MacInsights {
  model?: string;
  chip?: string;
  macosVersion?: string;
  build?: string;
  arch: string;
  isAppleSilicon: boolean;
  onAC?: boolean;
  lowPowerMode?: boolean;
  memoryFreePercent?: number;
  memoryPressurePercent?: number;
  swapUsedBytes?: number;
  swapTotalBytes?: number;
  spotlightIndexing?: boolean;
  fileVault?: string;
  sip?: string;
  gatekeeperEnabled?: boolean;
  thermal?: { speedLimit?: number; schedulerLimit?: number; availableCpus?: number; throttled: boolean };
  battery?: { percent?: number; charging?: boolean; cycleCount?: number; condition?: string; healthPercent?: number };
  uptimeSeconds: number;
  notes: string[];
  commands: Array<{ label: string; command: string; purpose: string }>;
}

function parseSize(text: string, key: string): number | undefined {
  const m = text.match(new RegExp(`${key}\\s*=\\s*([\\d.]+)\\s*([KMGT])`, 'i'));
  if (!m) return undefined;
  const value = Number(m[1]);
  const unit = m[2].toUpperCase();
  const mult = unit === 'K' ? 1024 : unit === 'M' ? 1024 ** 2 : unit === 'G' ? 1024 ** 3 : 1024 ** 4;
  return Number.isFinite(value) ? Math.round(value * mult) : undefined;
}

function ioregValue(text: string, key: string): string | undefined {
  return text.match(new RegExp(`"${key}"\\s*=\\s*"?([^"\\n]+)"?`))?.[1]?.trim();
}

export async function scanMacInsights(): Promise<MacInsights> {
  const [sw, model, chip, swap, pressure, mdutil, fv, sip, spctl, therm, batt, ioreg] = await Promise.all([
    run('sw_vers', [], 5000),
    run('sysctl', ['-n', 'hw.model'], 5000),
    run('sysctl', ['-n', 'machdep.cpu.brand_string'], 5000),
    run('sysctl', ['-n', 'vm.swapusage'], 5000),
    run('memory_pressure', ['-Q'], 8000),
    run('mdutil', ['-s', '/'], 6000),
    run('fdesetup', ['status'], 6000),
    run('csrutil', ['status'], 6000),
    run('spctl', ['--status'], 6000),
    run('pmset', ['-g', 'therm'], 6000),
    run('pmset', ['-g', 'batt'], 6000),
    run('ioreg', ['-rn', 'AppleSmartBattery'], 6000),
  ]);

  const macosVersion = sw.stdout.match(/ProductVersion:\s*(\S+)/i)?.[1];
  const build = sw.stdout.match(/BuildVersion:\s*(\S+)/i)?.[1];
  const freeMatch = pressure.stdout.match(/free percentage:\s*(\d+)%/i);
  const memoryFreePercent = freeMatch ? Number(freeMatch[1]) : undefined;
  const swapUsedBytes = parseSize(swap.stdout, 'used');
  const swapTotalBytes = parseSize(swap.stdout, 'total');

  const speedLimit = Number(therm.stdout.match(/CPU_Speed_Limit\s*=\s*(\d+)/i)?.[1] || 100);
  const schedulerLimit = Number(therm.stdout.match(/CPU_Scheduler_Limit\s*=\s*(\d+)/i)?.[1] || 100);
  const availableCpus = Number(therm.stdout.match(/CPU_Available_CPUs\s*=\s*(\d+)/i)?.[1] || 0);

  const batteryPercent = Number(batt.stdout.match(/(\d+)%/)?.[1]) || undefined;
  const onAC = /AC Power/i.test(batt.stdout);
  const charging = /charging|charged/i.test(batt.stdout) && !/discharging/i.test(batt.stdout);
  const cycleCount = Number(ioregValue(ioreg.stdout, 'CycleCount') || 0) || undefined;
  const condition = ioregValue(ioreg.stdout, 'Condition');
  const maxCapacity = Number(ioregValue(ioreg.stdout, 'MaxCapacity') || 0) || undefined;
  const designCapacity = Number(ioregValue(ioreg.stdout, 'DesignCapacity') || 0) || undefined;
  const healthPercent = maxCapacity && designCapacity && maxCapacity > 20 && designCapacity > 100
    ? clamp(Math.round((maxCapacity / designCapacity) * 100), 0, 120)
    : undefined;
  const lowPowerMode = /lowpowermode\s+1/i.test((await run('pmset', ['-g'], 6000)).stdout);

  const notes: string[] = [];
  if (lowPowerMode) notes.push('Low Power Mode is enabled — disable it on AC for peak responsiveness.');
  if (speedLimit < 100 || schedulerLimit < 100) notes.push(`Thermal limiting is active (CPU speed limit ${speedLimit}%).`);
  if (memoryFreePercent != null && memoryFreePercent < 15) notes.push('Memory pressure is high; close heavy apps or add RAM.');
  if (swapUsedBytes && swapUsedBytes > 2 * 1024 ** 3) notes.push('Significant swap in use — memory pressure may be reducing responsiveness.');
  if (batteryPercent != null && onAC && batteryPercent < 80) notes.push('Battery is charging on AC; performance may be temporarily limited at very low charge.');
  if (condition && !/normal/i.test(condition)) notes.push(`Battery condition: ${condition}.`);
  if (sip.stdout && /disabled/i.test(sip.stdout)) notes.push('System Integrity Protection is disabled — reduced system security.');
  if (spctl.stdout && /disabled/i.test(spctl.stdout)) notes.push('Gatekeeper assessments are disabled — be careful with unsigned apps.');

  return {
    model: model.stdout || undefined,
    chip: chip.stdout || undefined,
    macosVersion,
    build,
    arch: process.arch,
    isAppleSilicon: process.arch === 'arm64',
    onAC,
    lowPowerMode,
    memoryFreePercent,
    memoryPressurePercent: memoryFreePercent != null ? 100 - memoryFreePercent : undefined,
    swapUsedBytes,
    swapTotalBytes,
    spotlightIndexing: /indexing enabled/i.test(mdutil.stdout) || undefined,
    fileVault: /FileVault is On/i.test(fv.stdout) ? 'On' : /FileVault is Off/i.test(fv.stdout) ? 'Off' : undefined,
    sip: sip.stdout.match(/status:\s*(\w+)/i)?.[1],
    gatekeeperEnabled: /assessments enabled/i.test(spctl.stdout) || undefined,
    thermal: { speedLimit, schedulerLimit, availableCpus, throttled: speedLimit < 100 || schedulerLimit < 100 },
    battery: batteryPercent != null || cycleCount || condition
      ? { percent: batteryPercent, charging, cycleCount, condition, healthPercent }
      : undefined,
    uptimeSeconds: os.uptime(),
    notes,
    commands: [
      { label: 'Power settings', command: 'pmset -g', purpose: 'Show the active power profile.' },
      { label: 'Disable Low Power Mode', command: 'sudo pmset -a lowpowermode 0', purpose: 'Maximize performance on AC power.' },
      { label: 'Thermal state', command: 'pmset -g therm', purpose: 'Check CPU speed/scheduler limits.' },
      { label: 'Memory pressure', command: 'memory_pressure -Q', purpose: 'Show real memory pressure and swap.' },
      { label: 'Battery health', command: "ioreg -rn AppleSmartBattery | grep -E 'CycleCount|Condition|MaxCapacity'", purpose: 'Inspect battery cycle count and condition.' },
      { label: 'Wi-Fi diagnostics', command: 'system_profiler SPAirPortDataType', purpose: 'Show current channel, band, RSSI and nearby networks.' },
      { label: 'Flush DNS', command: 'sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder', purpose: 'Clear the macOS DNS cache.' },
    ],
  };
}
