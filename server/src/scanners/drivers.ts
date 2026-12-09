import { runPwshJson } from '../powershell.js';
import { scanDriversMac } from './macos/drivers.js';

export interface DriverIssue {
  status: string;
  class?: string;
  name: string;
  instanceId?: string;
  problem?: string;
  suggestion: string;
  impact: 'critical' | 'high' | 'medium' | 'low';
  needsAttention: boolean;
  tag: string;
}

export interface DriverScanResult {
  totalDevices: number;
  issueCount: number;
  criticalCount: number;
  highImpactCount: number;
  issues: DriverIssue[];
  summary: string;
}

function assess(name: string, cls: string | undefined, status: string, code: any): Pick<DriverIssue, 'impact'|'needsAttention'|'tag'|'suggestion'> {
  const n = `${name} ${cls || ''}`.toLowerCase();
  const isError = status === 'Error';
  const isNetwork = /network|wifi|ethernet|realtek|intel.*wireless|wlan|bluetooth.*adapter/.test(n);
  const isDisplay = /display|nvidia|amd|radeon|graphics|gpu/.test(n);
  const isStorage = /storage|disk|nvme|sata|raid|volume/.test(n);
  const isAudio = /audio|sound|realtek audio/.test(n);
  const isBtPeripheral = /bluetooth|a2dp|avrcp|hands-free|peripheral|nap|sms|nearbysharing/.test(n) && !/adapter|radio/.test(n);

  if (isError && (isNetwork || isDisplay || isStorage)) return { impact: 'critical', needsAttention: true, tag: 'Action needed', suggestion: 'Critical device error affecting core hardware. Reinstall OEM driver or check hardware.' };
  if (isError) return { impact: 'high', needsAttention: true, tag: 'Action needed', suggestion: 'Device reports error. Update/reinstall driver from manufacturer; disable if unused.' };
  if (isNetwork) return { impact: 'high', needsAttention: true, tag: 'Network', suggestion: 'Network-related device issue may affect connectivity/performance. Reinstall OEM driver.' };
  if (isDisplay || isStorage) return { impact: 'high', needsAttention: true, tag: 'Performance', suggestion: 'Core hardware issue can affect performance/stability. Update driver from OEM.' };
  if (isAudio) return { impact: 'medium', needsAttention: true, tag: 'Audio', suggestion: 'Audio device issue. Update driver if you use audio; otherwise can wait.' };
  if (isBtPeripheral) return { impact: 'low', needsAttention: false, tag: 'Bluetooth peripheral', suggestion: 'Usually a stale/inactive Bluetooth device. Harmless; remove from Bluetooth settings if unused.' };
  if (code === 28) return { impact: 'medium', needsAttention: true, tag: 'Missing driver', suggestion: 'Driver not installed (Code 28). Install correct manufacturer driver if device is needed.' };
  return { impact: 'medium', needsAttention: status !== 'Unknown', tag: 'Review', suggestion: 'Check Device Manager; update or remove if unused.' };
}

const rank: Record<DriverIssue['impact'], number> = { critical: 0, high: 1, medium: 2, low: 3 };

export async function scanDrivers(): Promise<DriverScanResult> {
  if (process.platform === 'darwin') return scanDriversMac();
  const raw = await runPwshJson<any[]>('Get-PnpDevice -Status Error,Degraded,Unknown -ErrorAction SilentlyContinue | Select-Object Status,Class,FriendlyName,InstanceId,ConfigManagerErrorCode | Select-Object -First 80');
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const issues: DriverIssue[] = arr.map(d => {
    const name = String(d.FriendlyName || d.InstanceId || 'Unknown device');
    const status = String(d.Status || 'Unknown');
    const cls = d.Class ? String(d.Class) : undefined;
    const a = assess(name, cls, status, d.ConfigManagerErrorCode);
    return { status, class: cls, name, instanceId: d.InstanceId ? String(d.InstanceId) : undefined, problem: d.ConfigManagerErrorCode ? `ConfigManager code ${d.ConfigManagerErrorCode}` : undefined, ...a };
  }).sort((a,b) => rank[a.impact] - rank[b.impact] || a.name.localeCompare(b.name));

  const criticalCount = issues.filter(i => i.impact === 'critical').length;
  const highImpactCount = issues.filter(i => i.impact === 'high' || i.impact === 'critical').length;
  return {
    totalDevices: 0,
    issueCount: issues.length,
    criticalCount,
    highImpactCount,
    issues: issues.slice(0, 40),
    summary: issues.length === 0 ? 'No device/driver issues detected.' : `${issues.length} device(s) flagged: ${criticalCount} critical, ${highImpactCount - criticalCount} high impact, ${issues.length - highImpactCount} low/info.`,
  };
}
