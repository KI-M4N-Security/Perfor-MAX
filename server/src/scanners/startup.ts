import { runPwshJson } from '../powershell.js';
import { scanStartupMac } from './macos/startup.js';

export interface StartupItem {
  id: string;
  name: string;
  source: string;
  sourceType: 'hkcu-run' | 'hklm-run' | 'startup-folder' | 'launch-agent-user' | 'launch-agent-system' | 'launch-daemon' | 'other';
  command?: string;
  enabled: boolean;
  impact: 'low'|'medium'|'high'|'unknown';
  manageable: boolean;
  path?: string;
}

export interface StartupScanResult { count: number; items: StartupItem[]; summary: string; }

function mkId(s: string) { return Buffer.from(s).toString('base64url').slice(0, 24); }

export async function scanStartup(): Promise<StartupScanResult> {
  if (process.platform === 'darwin') return scanStartupMac();
  return scanStartupWindows();
}

async function scanStartupWindows(): Promise<StartupScanResult> {
  const raw = await runPwshJson<any[]>(`$items=@();
    try { Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue | ForEach-Object { $_.PSObject.Properties | Where-Object {$_.Name -notlike 'PS*'} | ForEach-Object { $items += [pscustomobject]@{Name=$_.Name; Command=[string]$_.Value; Location='HKCU Run'; SourceType='hkcu-run'; Enabled=$true} } } } catch {}
    try { Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunDisabledByUPU' -ErrorAction SilentlyContinue | ForEach-Object { $_.PSObject.Properties | Where-Object {$_.Name -notlike 'PS*'} | ForEach-Object { $items += [pscustomobject]@{Name=$_.Name; Command=[string]$_.Value; Location='HKCU Run (disabled)'; SourceType='hkcu-run'; Enabled=$false} } } } catch {}
    try { Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue | ForEach-Object { $_.PSObject.Properties | Where-Object {$_.Name -notlike 'PS*'} | ForEach-Object { $items += [pscustomobject]@{Name=$_.Name; Command=[string]$_.Value; Location='HKLM Run'; SourceType='hklm-run'; Enabled=$true} } } } catch {}
    try { Get-CimInstance Win32_StartupCommand -ErrorAction SilentlyContinue | ForEach-Object { $items += [pscustomobject]@{Name=$_.Name; Command=[string]$_.Command; Location=[string]$_.Location; SourceType='other'; Enabled=$true} } } catch {}
    $items | Select-Object -First 80`);
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const seen = new Set<string>();
  const items: StartupItem[] = [];
  for (const r of arr) {
    const name = String(r.Name || '').trim();
    const cmd = String(r.Command || '').trim();
    const sourceType = (r.SourceType || 'other') as StartupItem['sourceType'];
    const enabled = r.Enabled !== false;
    const key = `${sourceType}|${name}|${cmd}`.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const impact: StartupItem['impact'] = /update|helper|tray|cloud|sync|launcher|discord|steam|spotify|teams|onedrive|adobe|ccxprocess/i.test(name+cmd) ? 'medium' : 'unknown';
    const manageable = sourceType === 'hkcu-run';
    items.push({ id: mkId(key), name, source: String(r.Location || sourceType), sourceType, command: cmd.slice(0, 220), enabled, impact, manageable });
  }
  return { count: items.filter(i=>i.enabled).length, items: items.slice(0, 50), summary: `${items.filter(i=>i.enabled).length} enabled startup entries detected. Review non-essential items to improve boot and idle performance.` };
}
