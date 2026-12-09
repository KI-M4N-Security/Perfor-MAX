import os from 'node:os';
import si from 'systeminformation';
import type { HealthFinding, HealthSubscores, RecommendedAction, SystemHealthReport } from './types.js';
import { clamp, dirSize, gradeForScore, now, pathExists, uid } from './utils.js';
import { getInventory } from './scanners/inventory.js';
import { scanDrivers } from './scanners/drivers.js';
import { scanStartup } from './scanners/startup.js';
import { scanPower } from './scanners/power.js';
import { scanServices } from './scanners/services.js';
import { scanNetwork } from './scanners/network.js';
import { scanMacInsights } from './scanners/macos/insights.js';
import path from 'node:path';

async function measureTempBytes(): Promise<{ bytes: number; files: number }> {
  const home = os.homedir();
  const targets: string[] = [];
  if (process.platform === 'win32') {
    const t = process.env.TEMP || process.env.TMP;
    if (t) targets.push(t);
  } else if (process.platform === 'darwin') {
    targets.push(
      path.join(home, 'Library', 'Caches'),
      path.join(home, 'Library', 'Logs'),
      '/tmp',
      '/private/var/tmp',
      path.join(home, 'Library', 'Developer', 'Xcode', 'DerivedData'),
      path.join(home, 'Library', 'Developer', 'CoreSimulator', 'Caches'),
    );
  } else {
    targets.push('/tmp', path.join(home, '.cache'));
  }
  const sizes = await Promise.all(targets.map(async (t) => (await pathExists(t)) ? dirSize(t, 2500).catch(() => ({ bytes: 0, files: 0 })) : { bytes: 0, files: 0 }));
  return sizes.reduce((a, s) => ({ bytes: a.bytes + s.bytes, files: a.files + s.files }), { bytes: 0, files: 0 });
}

function pushFinding(findings: HealthFinding[], f: Omit<HealthFinding, 'id'>) { findings.push({ id: uid('find'), ...f }); }

export async function runHealthScan(): Promise<SystemHealthReport> {
  const startedAtMs = now();
  const isMac = process.platform === 'darwin';
  const [inventory, mem, load, fsSize, processes, temp, drivers, startup, power, services, network, macos] = await Promise.all([
    getInventory().catch(() => null),
    si.mem().catch(() => null),
    si.currentLoad().catch(() => null),
    si.fsSize().catch(() => []),
    si.processes().catch(() => null),
    measureTempBytes().catch(() => ({ bytes: 0, files: 0 })),
    scanDrivers().catch(() => null),
    scanStartup().catch(() => null),
    scanPower().catch(() => null),
    scanServices().catch(() => null),
    scanNetwork().catch(() => null),
    isMac ? scanMacInsights().catch(() => null) : Promise.resolve(null),
  ]);

  const totalMem = mem?.total || inventory?.memory.totalBytes || os.totalmem();
  const usedMem = (mem?.total && mem?.available != null)
    ? mem.total - mem.available
    : (mem?.active || inventory?.memory.usedBytes || (totalMem - os.freemem()));
  const memPct = (usedMem / totalMem) * 100;
  const cpuPct = load?.currentLoad ?? 0;
  const primaryDisk = fsSize.find(d => (process.platform === 'win32' ? d.mount === 'C:' : d.mount === '/')) || fsSize[0];
  const diskUsedPct = primaryDisk?.use ?? 0;
  const diskFreeGb = (primaryDisk?.available ?? 0) / 1024 ** 3;
  const procCount = processes?.all ?? 0;
  const startupCount = startup?.count ?? 0;
  const latencyMs = network?.latencyMs ?? null;
  const tempMb = temp.bytes / 1024 ** 2;

  const subscores: HealthSubscores = { cpu: 100, memory: 100, storage: 100, startup: 100, network: 100, hygiene: 100 };
  const findings: HealthFinding[] = [];
  const recommendations: RecommendedAction[] = [];

  // CPU
  if (cpuPct > 85) { subscores.cpu -= 45; pushFinding(findings, { severity: 'critical', category: 'cpu', title: 'High CPU pressure', detail: 'Sustained high CPU load reduces responsiveness.', evidence: `${cpuPct.toFixed(1)}% load, ${procCount} processes`, scoreImpact: -9 }); }
  else if (cpuPct > 60) { subscores.cpu -= 25; pushFinding(findings, { severity: 'warning', category: 'cpu', title: 'Elevated CPU usage', detail: 'Background activity is consuming CPU.', evidence: `${cpuPct.toFixed(1)}% load`, scoreImpact: -5 }); }
  else pushFinding(findings, { severity: 'good', category: 'cpu', title: 'CPU healthy', detail: 'CPU load is within normal range.', evidence: `${cpuPct.toFixed(1)}% load`, scoreImpact: 0 });

  // Memory
  if (memPct > 90) { subscores.memory -= 45; pushFinding(findings, { severity: 'critical', category: 'memory', title: 'Memory pressure critical', detail: 'Low memory headroom causes stutter and paging.', evidence: `${memPct.toFixed(1)}% used (${(usedMem/1024**3).toFixed(1)}/${(totalMem/1024**3).toFixed(1)} GB)`, scoreImpact: -9 }); }
  else if (memPct > 75) { subscores.memory -= 25; pushFinding(findings, { severity: 'warning', category: 'memory', title: 'Memory elevated', detail: 'Consider closing heavy apps or reducing startup load.', evidence: `${memPct.toFixed(1)}% used`, scoreImpact: -5 }); }
  else pushFinding(findings, { severity: 'good', category: 'memory', title: 'Memory healthy', detail: 'RAM headroom is adequate.', evidence: `${memPct.toFixed(1)}% used`, scoreImpact: 0 });

  // macOS memory pressure & swap (more reliable than raw % used)
  if (macos?.memoryPressurePercent != null && macos.memoryPressurePercent > 85) {
    if (memPct <= 85) subscores.memory = clamp(subscores.memory - 10, 0, 100);
    pushFinding(findings, { severity: 'warning', category: 'memory', title: 'macOS memory pressure high', detail: 'The kernel is compressing or swapping memory, which reduces responsiveness under load.', evidence: `${macos.memoryPressurePercent}% pressure · ${(macos.memoryFreePercent ?? 0)}% free`, scoreImpact: -3 });
  }
  if (macos?.swapUsedBytes && macos.swapUsedBytes > 2 * 1024 ** 3) {
    if (memPct <= 85) subscores.memory = clamp(subscores.memory - 5, 0, 100);
    pushFinding(findings, { severity: 'info', category: 'memory', title: 'Significant swap in use', detail: 'Swap means RAM pressure is pushing data to disk; closing heavy apps or adding RAM helps.', evidence: `${(macos.swapUsedBytes / 1024 ** 3).toFixed(1)} GB swap used`, scoreImpact: -1 });
  }

  // Storage
  if (diskUsedPct > 92 || diskFreeGb < 10) { subscores.storage -= 40; pushFinding(findings, { severity: 'critical', category: 'storage', title: 'Storage critically low', detail: 'Low disk space hurts performance, updates, and virtual memory.', evidence: `${diskUsedPct.toFixed(1)}% used, ${diskFreeGb.toFixed(1)} GB free`, scoreImpact: -10 }); }
  else if (diskUsedPct > 80 || diskFreeGb < 25) { subscores.storage -= 20; pushFinding(findings, { severity: 'warning', category: 'storage', title: 'Storage getting tight', detail: 'Free up space for better performance and update reliability.', evidence: `${diskUsedPct.toFixed(1)}% used, ${diskFreeGb.toFixed(1)} GB free`, scoreImpact: -5 }); }
  else pushFinding(findings, { severity: 'good', category: 'storage', title: 'Storage healthy', detail: 'Primary disk has adequate free space.', evidence: `${diskUsedPct.toFixed(1)}% used, ${diskFreeGb.toFixed(1)} GB free`, scoreImpact: 0 });

  // Startup
  if (startupCount > 15) { subscores.startup -= 30; pushFinding(findings, { severity: 'warning', category: 'startup', title: 'Heavy startup load', detail: 'Many startup entries increase boot time and idle resource usage.', evidence: `${startupCount} startup entries`, scoreImpact: -5 }); }
  else if (startupCount > 8) { subscores.startup -= 15; pushFinding(findings, { severity: 'info', category: 'startup', title: 'Moderate startup load', detail: 'Review non-essential startup items.', evidence: `${startupCount} startup entries`, scoreImpact: -2 }); }
  else pushFinding(findings, { severity: 'good', category: 'startup', title: 'Startup load reasonable', detail: 'Startup entry count looks normal.', evidence: `${startupCount} startup entries`, scoreImpact: 0 });

  // Network
  if (latencyMs == null) { subscores.network -= 20; pushFinding(findings, { severity: 'warning', category: 'network', title: 'Network probe failed', detail: 'Could not reach connectivity probe.', evidence: 'HTTPS probe failed/timeout', scoreImpact: -2 }); }
  else if (latencyMs > 200) { subscores.network -= 20; pushFinding(findings, { severity: 'warning', category: 'network', title: 'High network latency', detail: 'High latency may affect browsing/calls/gaming.', evidence: `${latencyMs}ms probe`, scoreImpact: -2 }); }
  else pushFinding(findings, { severity: 'good', category: 'network', title: 'Network responsive', detail: 'Connectivity probe responded well.', evidence: `${latencyMs}ms probe`, scoreImpact: 0 });

  const wifi = (network as any)?.wifi;
  if (wifi?.connected) {
    if (wifi.bestBand && wifi.bestBand !== wifi.band) {
      subscores.network = clamp(subscores.network - 8, 0, 100);
      pushFinding(findings, { severity: 'info', category: 'network', title: `Better Wi-Fi band available (${wifi.bestBand})`, detail: wifi.bandAdvice || `Your router broadcasts "${wifi.ssid}" on ${wifi.bestBand}; switching should improve throughput/latency.`, evidence: `Current ${wifi.band} ch ${wifi.channel}, ${wifi.signalPercent ?? '?'}% · ${wifi.bands?.length || 0} band(s) detected`, scoreImpact: -1 });
      recommendations.push({ id: 'wifi-band', title: `Connect to ${wifi.bestBand} Wi-Fi`, description: wifi.bandAdvice || `Use the ${wifi.bestBand} SSID/BSSID for better speed and latency.`, risk: 'low', reversible: true, category: 'network', estimatedGain: 'Higher throughput / lower latency', safe: true });
    } else if (wifi.band === '2.4GHz' && (wifi.signalPercent || 0) >= 60) {
      subscores.network = clamp(subscores.network - 8, 0, 100);
      pushFinding(findings, { severity: 'info', category: 'network', title: 'Wi-Fi on 2.4GHz (5GHz may be better)', detail: `Connected to "${wifi.ssid || 'Wi-Fi'}" on 2.4GHz ch ${wifi.channel || '?'} (${wifi.signalPercent ?? '?'}% signal, ${wifi.rxMbps ?? '?'} Mbps rx). With good signal, 5GHz/6GHz usually gives higher throughput and lower latency.`, evidence: `Band ${wifi.band}, channel ${wifi.channel}, signal ${wifi.signalPercent}%`, scoreImpact: -1 });
      recommendations.push({ id: 'wifi-band', title: 'Prefer 5GHz Wi-Fi band', description: 'If your router broadcasts the same or separate 5GHz SSID and you are near it, connect to 5GHz for better speed/latency. Keep 2.4GHz for long range/IoT.', risk: 'low', reversible: true, category: 'network', estimatedGain: 'Higher throughput / lower latency', safe: true });
    } else {
      pushFinding(findings, { severity: 'good', category: 'network', title: `Wi-Fi band optimized (${wifi.band})`, detail: `Connected to "${wifi.ssid || 'Wi-Fi'}" on ${wifi.band} ch ${wifi.channel || '?'} (${wifi.signalPercent ?? '?'}% signal).`, evidence: `${wifi.band} ch ${wifi.channel}, ${wifi.rxMbps ?? '?'} Mbps rx`, scoreImpact: 0 });
    }
  }

  // Hygiene
  if (tempMb > 2048) { subscores.hygiene -= 35; pushFinding(findings, { severity: 'warning', category: 'hygiene', title: 'Large temp/cache buildup', detail: 'Temporary files consume significant disk space.', evidence: `${tempMb.toFixed(0)} MB in ~${temp.files} files`, scoreImpact: -4 }); recommendations.push({ id: 'cleanup-temp', title: 'Clean temporary files', description: 'Remove safe temp/cache files from known locations.', risk: 'low', reversible: true, category: 'hygiene', estimatedGain: `Up to ${tempMb.toFixed(0)} MB`, safe: true }); }
  else if (tempMb > 500) { subscores.hygiene -= 15; pushFinding(findings, { severity: 'info', category: 'hygiene', title: 'Reclaimable temp files', detail: 'Moderate temp/cache buildup detected.', evidence: `${tempMb.toFixed(0)} MB in ~${temp.files} files`, scoreImpact: -2 }); recommendations.push({ id: 'cleanup-temp', title: 'Clean temporary files', description: 'Remove safe temp/cache files from known locations.', risk: 'low', reversible: true, category: 'hygiene', estimatedGain: `Up to ${tempMb.toFixed(0)} MB`, safe: true }); }
  else pushFinding(findings, { severity: 'good', category: 'hygiene', title: 'System hygiene good', detail: 'Temp footprint is small.', evidence: `${tempMb.toFixed(0)} MB`, scoreImpact: 0 });

  // Drivers/devices
  if (drivers && drivers.issueCount > 0) {
    const impactful = drivers.issues.filter(i => i.impact === 'critical' || i.impact === 'high' || i.status === 'Error' || /network|display|storage|disk|gpu|wifi|ethernet|system extension/i.test(`${i.class} ${i.name}`));
    const sev = impactful.length > 0 ? 'warning' : 'info';
    subscores.storage -= impactful.length > 0 ? 5 : 0; // minor score impact; drivers affect stability/perf
    subscores.network -= drivers.issues.some(i => /network|wifi|ethernet|realtek|intel/i.test(i.name)) ? 10 : 0;
    pushFinding(findings, {
      severity: sev, category: 'general', title: isMac ? 'System extension / device items flagged' : 'Device/driver issues detected',
      detail: drivers.summary, evidence: drivers.issues.slice(0, 3).map(i => `${i.status}: ${i.name}`).join(' | '), scoreImpact: impactful.length ? -3 : -1,
    });
    if (impactful.length) recommendations.push({
      id: 'review-drivers', title: isMac ? 'Review system extensions & devices' : 'Review driver/device issues',
      description: isMac ? 'Approve or update impactful system extensions, then recheck. Approve only extensions you trust.' : 'Update or reinstall drivers for impactful devices (network/GPU/storage first).',
      risk: 'medium', reversible: true, category: 'general', estimatedGain: 'Stability & performance', safe: false,
    });
  } else {
    pushFinding(findings, { severity: 'good', category: 'general', title: isMac ? 'No system extension or device issues detected' : 'No driver/device errors detected', detail: isMac ? 'System extensions, kexts and USB devices look consistent.' : 'PnP devices reported no active errors.', evidence: isMac ? 'systemextensionsctl / kmutil / system_profiler' : 'Get-PnpDevice scan', scoreImpact: 0 });
  }

  // Thermal pressure (macOS)
  if (macos?.thermal?.throttled) {
    subscores.cpu = clamp(subscores.cpu - 10, 0, 100);
    pushFinding(findings, {
      severity: 'warning', category: 'cpu', title: 'Thermal throttling detected',
      detail: `macOS is limiting CPU resources to manage heat (speed limit ${macos.thermal.speedLimit ?? '?'}%, scheduler ${macos.thermal.schedulerLimit ?? '?'}%). Improve airflow and avoid sustained heavy loads.`,
      evidence: `pmset -g therm · ${macos.thermal.availableCpus || '?'} CPUs available`, scoreImpact: -3,
    });
  }

  // Power plan / macOS power state
  if (power && !power.isHighPerformance) {
    subscores.cpu = clamp(subscores.cpu - 5, 0, 100);
    if (isMac) {
      const lowPower = power.lowPowerMode;
      pushFinding(findings, {
        severity: 'info', category: 'cpu',
        title: lowPower ? 'Low Power Mode is enabled' : 'Mac is not in a performance power state',
        detail: `${power.summary} ${lowPower ? 'Disable Low Power Mode while on AC for maximum responsiveness.' : 'Connect to power for sustained performance.'}`,
        evidence: power.activePlan || 'pmset', scoreImpact: -1,
      });
      recommendations.push({
        id: 'power-plan', title: 'Disable Low Power Mode',
        description: 'On AC power, turn off Low Power Mode in System Settings → Battery (or run sudo pmset -a lowpowermode 0) for better responsiveness.',
        risk: 'low', reversible: true, category: 'cpu', estimatedGain: 'Better responsiveness', safe: true,
      });
    } else {
      pushFinding(findings, { severity: 'info', category: 'cpu', title: 'Power plan not set to high performance', detail: `Active plan: ${power.activePlan || 'unknown'}. High performance can improve responsiveness on AC power.`, evidence: power.activePlan || 'powercfg', scoreImpact: -1 });
      recommendations.push({ id: 'power-plan', title: 'Switch to High Performance', description: 'Set Windows power plan to High Performance while plugged in for better responsiveness.', risk: 'low', reversible: true, category: 'cpu', estimatedGain: 'Better responsiveness', safe: true });
    }
  } else if (power?.isHighPerformance) {
    pushFinding(findings, { severity: 'good', category: 'cpu', title: isMac ? 'Performance power state active' : 'Performance power plan active', detail: isMac ? power.summary : `Active plan: ${power.activePlan}`, evidence: isMac ? 'pmset' : 'powercfg', scoreImpact: 0 });
  }

  // macOS battery condition & security posture (informational)
  if (macos?.battery && ((macos.battery.healthPercent != null && macos.battery.healthPercent < 80) || (macos.battery.condition && !/normal/i.test(macos.battery.condition)))) {
    pushFinding(findings, {
      severity: 'info', category: 'general', title: 'Battery health worth reviewing',
      detail: `Battery condition: ${macos.battery.condition || 'unknown'}${macos.battery.healthPercent != null ? `, health ~${macos.battery.healthPercent}%` : ''}${macos.battery.cycleCount != null ? `, ${macos.battery.cycleCount} cycles` : ''}. Consider an Apple battery service if endurance or peak power drops.`,
      evidence: 'ioreg AppleSmartBattery', scoreImpact: 0,
    });
  }
  if (macos?.sip && /disabled/i.test(macos.sip)) {
    pushFinding(findings, { severity: 'info', category: 'general', title: 'System Integrity Protection is disabled', detail: 'SIP is off. Re-enable it unless you have a specific development reason; it protects core system files.', evidence: `csrutil: ${macos.sip}`, scoreImpact: 0 });
  }
  if (macos?.gatekeeperEnabled === false) {
    pushFinding(findings, { severity: 'info', category: 'general', title: 'Gatekeeper assessments are disabled', detail: 'macOS is not assessing downloaded apps. Re-enable Gatekeeper in Security settings for safer installs.', evidence: 'spctl --status: disabled', scoreImpact: 0 });
  }
  if (macos?.fileVault === 'Off') {
    pushFinding(findings, { severity: 'info', category: 'general', title: 'FileVault disk encryption is off', detail: 'Enabling FileVault protects data if the Mac is lost or stolen. It has little ongoing performance cost on Apple Silicon.', evidence: 'fdesetup status', scoreImpact: 0 });
  }

  // Services
  if (services && services.autoNotRunning.length > 3) {
    pushFinding(findings, { severity: 'info', category: 'general', title: 'Auto-start services not running', detail: services.summary, evidence: services.autoNotRunning.slice(0,3).map(s=>s.displayName).join(', '), scoreImpact: -1 });
  }

  (Object.keys(subscores) as (keyof HealthSubscores)[]).forEach(k => subscores[k] = clamp(Math.round(subscores[k]), 0, 100));
  const weights: Record<keyof HealthSubscores, number> = { cpu: 0.2, memory: 0.2, storage: 0.25, startup: 0.15, network: 0.1, hygiene: 0.1 };
  const healthScore = clamp(Math.round((Object.keys(subscores) as (keyof HealthSubscores)[]).reduce((a, k) => a + subscores[k] * weights[k], 0)), 0, 100);

  if (!recommendations.length) recommendations.push({ id: 'monitor', title: 'Keep monitoring', description: 'No safe automatic fixes needed right now.', risk: 'low', reversible: true, category: 'general', estimatedGain: 'Maintain performance', safe: true });

  const completedAtMs = now();
  const summary = healthScore >= 75
    ? `System is in good shape. ${drivers?.issueCount ? `${drivers.issueCount} device issue(s) to review.` : 'No urgent actions detected.'}`
    : healthScore >= 50
      ? `Optimization opportunities found. Prioritize ${findings.filter(f=>f.severity==='warning'||f.severity==='critical').map(f=>f.title).slice(0,2).join('; ') || 'cleanup'}.`
      : `System needs attention. Address critical findings first for responsiveness and stability.`;

  return {
    schemaVersion: 1,
    scanId: uid('scan'),
    startedAtMs, completedAtMs, durationMs: completedAtMs - startedAtMs,
    healthScore, grade: gradeForScore(healthScore), subscores, findings, recommendations, summary,
    system: {
      hostname: inventory?.hostname || os.hostname(),
      os: inventory?.os || os.type(),
      platform: process.platform,
      release: inventory?.osVersion || os.release(),
      arch: os.arch(),
      cpuModel: inventory?.cpu.brand || os.cpus()[0]?.model || 'Unknown CPU',
      totalMemoryGb: +((inventory?.memory.totalBytes || totalMem) / 1024 ** 3).toFixed(1),
    },
    modules: {
      inventory: inventory || undefined,
      drivers: drivers || undefined,
      startup: startup || undefined,
      services: services || undefined,
      power: power || undefined,
      network: network || undefined,
      storage: { disks: fsSize.map(d => ({ fs: d.fs, mount: d.mount, type: d.type, size: d.size, used: d.used, available: d.available, use: d.use })) },
      macos: macos || undefined,
    },
  };
}
