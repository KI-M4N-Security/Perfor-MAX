import { run, runJson } from '../../shell.js';
import type { DriverIssue, DriverScanResult } from '../drivers.js';

const rank: Record<DriverIssue['impact'], number> = { critical: 0, high: 1, medium: 2, low: 3 };

function push(issues: DriverIssue[], issue: DriverIssue) {
  if (!issues.find(i => i.name === issue.name && i.status === issue.status)) issues.push(issue);
}

function flattenProfiler(node: any, out: any[]) {
  if (!node || typeof node !== 'object') return;
  if (typeof node._name === 'string') out.push(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const child of value) flattenProfiler(child, out);
  }
}

async function scanSystemExtensions(issues: DriverIssue[]) {
  const r = await run('systemextensionsctl', ['list'], 8000);
  if (!r.ok) return { total: 0, thirdParty: 0 };
  let total = 0;
  let thirdParty = 0;
  for (const line of r.stdout.split(/\r?\n/)) {
    if (!/\[[^\]]+\]/.test(line)) continue;
    const bundle = line.match(/([A-Za-z0-9][A-Za-z0-9._-]*\.[A-Za-z0-9._-]+)\s+\(([^)]*)\)/);
    const state = line.match(/\[([^\]]+)\]/)?.[1]?.trim();
    if (!bundle?.[1] || !state) continue;
    total += 1;
    const name = bundle[1];
    const isApple = name.startsWith('com.apple.');
    if (!isApple) thirdParty += 1;
    if (/waiting for user|waiting to upgrade|requires approval|needs approval/i.test(state)) {
      push(issues, {
        status: 'Needs approval',
        class: 'System Extension',
        name,
        instanceId: bundle[2],
        problem: state,
        suggestion: 'Open System Settings → General → Login Items & Extensions (or Privacy & Security) and approve this system extension. Until approved it may not function.',
        impact: 'high',
        needsAttention: true,
        tag: 'Action needed',
      });
    } else if (!isApple && /activated|enabled/i.test(state)) {
      push(issues, {
        status: 'Third-party',
        class: 'System Extension',
        name,
        instanceId: bundle[2],
        problem: state,
        suggestion: 'Third-party system extension is active. Keep it updated with its vendor, especially after macOS upgrades.',
        impact: 'low',
        needsAttention: false,
        tag: 'Vendor extension',
      });
    } else if (!isApple && /terminated|uninstall|disabled/i.test(state)) {
      push(issues, {
        status: 'Inactive',
        class: 'System Extension',
        name,
        instanceId: bundle[2],
        problem: state,
        suggestion: 'System extension is inactive. Remove it or reinstall the vendor app if the device is needed.',
        impact: 'medium',
        needsAttention: true,
        tag: 'Review',
      });
    }
  }
  return { total, thirdParty };
}

async function scanKexts(issues: DriverIssue[]) {
  const r = await run('kmutil', ['showloaded', '--list-only'], 9000);
  if (!r.ok) return { total: 0, thirdParty: 0 };
  let total = 0;
  let thirdParty = 0;
  for (const line of r.stdout.split(/\r?\n/)) {
    const m = line.match(/([A-Za-z0-9][A-Za-z0-9._-]*\.[A-Za-z0-9._-]+)\s+\(([^)]*)\)/);
    if (!m?.[1]) continue;
    total += 1;
    const name = m[1];
    if (name.startsWith('com.apple.')) continue;
    thirdParty += 1;
    push(issues, {
      status: 'Loaded',
      class: 'Kernel Extension',
      name,
      instanceId: m[2],
      suggestion: 'Third-party kernel extension is loaded. Verify vendor support before major macOS upgrades; old kexts can cause instability or boot issues.',
      impact: 'low',
      needsAttention: false,
      tag: 'Third-party kext',
    });
  }
  return { total, thirdParty };
}

async function scanUsb(issues: DriverIssue[]) {
  const data = await runJson<any>('system_profiler', ['SPUSBDataType', '-json'], 9000);
  const items: any[] = [];
  flattenProfiler(data?.SPUSBDataType || [], items);
  const devices = items.filter(i => i._name && !/USB\s*\d*\.?\d*\s*Bus|USB Bus/i.test(i._name));
  let unknown = 0;
  for (const d of devices.slice(0, 60)) {
    if (/unknown|unidentified|no name|unnamed/i.test(String(d._name))) {
      unknown += 1;
      push(issues, {
        status: 'Unknown',
        class: 'USB',
        name: String(d._name),
        suggestion: 'USB device reports no usable identity. Reconnect it, try another port/cable, or remove it if unused.',
        impact: 'medium',
        needsAttention: true,
        tag: 'USB',
      });
    }
  }
  return { total: devices.length, unknown };
}

export async function scanDriversMac(): Promise<DriverScanResult> {
  const issues: DriverIssue[] = [];
  const [ext, kext, usb] = await Promise.all([
    scanSystemExtensions(issues).catch(() => ({ total: 0, thirdParty: 0 })),
    scanKexts(issues).catch(() => ({ total: 0, thirdParty: 0 })),
    scanUsb(issues).catch(() => ({ total: 0, unknown: 0 })),
  ]);

  issues.sort((a, b) => rank[a.impact] - rank[b.impact] || a.name.localeCompare(b.name));
  const criticalCount = issues.filter(i => i.impact === 'critical').length;
  const highImpactCount = issues.filter(i => i.impact === 'high' || i.impact === 'critical').length;
  const parts = [
    `${ext.total} system extension(s)`,
    `${kext.total} kext(s) loaded (${kext.thirdParty} third-party)`,
    `${usb.total} USB device(s)`,
  ];
  return {
    totalDevices: ext.total + kext.total + usb.total,
    issueCount: issues.length,
    criticalCount,
    highImpactCount,
    issues: issues.slice(0, 40),
    summary: issues.length
      ? `${parts.join(' · ')}. ${issues.length} item(s) flagged: ${criticalCount} critical, ${highImpactCount - criticalCount} high impact, ${issues.length - highImpactCount} informational.`
      : `${parts.join(' · ')}. No extension or device issues detected.`,
  };
}
