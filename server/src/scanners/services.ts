import { runPwshJson } from '../powershell.js';
import { scanServicesMac } from './macos/services.js';

export interface ServiceIssue { name: string; displayName: string; status: string; startType: string; suggestion: string; }
export interface ServicesScanResult {
  running: number;
  autoNotRunning: ServiceIssue[];
  summary: string;
  loaded?: number;
  disabled?: number;
}

export async function scanServices(): Promise<ServicesScanResult> {
  if (process.platform === 'darwin') return scanServicesMac();
  const raw = await runPwshJson<any[]>(`Get-CimInstance Win32_Service | Where-Object { $_.StartMode -eq 'Auto' -and $_.State -ne 'Running' } | Select-Object Name,DisplayName,State,StartMode -First 40`);
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const ignored = /edgeupdate|gupdate|googleupdate|mapsbroker|remoteRegistry/i;
  const issues = arr.filter(s => !ignored.test(String(s.Name))).slice(0, 20).map(s => ({
    name: String(s.Name),
    displayName: String(s.DisplayName || s.Name),
    status: String(s.State),
    startType: String(s.StartMode),
    suggestion: 'Automatic service not running. Check if needed; restart or set manual if unnecessary.',
  }));
  const runningRaw = await runPwshJson<any>('(Get-Service | Where-Object {$_.Status -eq "Running"}).Count');
  const running = typeof runningRaw === 'number' ? runningRaw : Number(runningRaw || 0);
  return { running, autoNotRunning: issues, summary: issues.length ? `${issues.length} auto-start services are not running.` : 'Auto-start services look consistent.' };
}
