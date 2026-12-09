import { runPwsh } from './powershell.js';
import { now, uid } from './utils.js';
import type { ActionResult } from './types.js';

export async function toggleStartup(name: string, sourceType: string, enable: boolean): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (process.platform !== 'win32') return { actionId: 'startup-toggle', success: false, message: 'Startup management is Windows-only in this POC.', auditEventId, timestampMs: now() };
  if (sourceType !== 'hkcu-run') return { actionId: 'startup-toggle', success: false, message: 'Only HKCU Run entries can be toggled in this POC. HKLM/admin items require elevated flow.', auditEventId, timestampMs: now() };
  const safeName = name.replace(/['`$]/g, '');
  const src = enable ? 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunDisabledByUPU' : 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const dst = enable ? 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' : 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunDisabledByUPU';
  const script = `
    $name='${safeName}';
    $src='${src}'; $dst='${dst}';
    New-Item -Path $dst -Force | Out-Null;
    $v = Get-ItemProperty -Path $src -Name $name -ErrorAction SilentlyContinue;
    if($null -eq $v){ 'not-found' }
    else { $val = $v.$name; New-ItemProperty -Path $dst -Name $name -Value $val -PropertyType String -Force | Out-Null; Remove-ItemProperty -Path $src -Name $name -ErrorAction SilentlyContinue; 'ok' }
  `;
  const out = await runPwsh(script, 15000);
  const ok = out.includes('ok');
  return { actionId: 'startup-toggle', success: ok, message: ok ? `Startup item "${name}" ${enable ? 'enabled' : 'disabled'}.` : `Could not toggle "${name}": ${out || 'not found'}`, rollbackToken: uid('rb'), auditEventId, timestampMs: now() };
}

export async function applyAction(actionId: string): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (actionId === 'power-plan') {
    if (process.platform !== 'win32') return { actionId, success: false, message: 'Power plan switch is only supported on Windows in this POC.', auditEventId, timestampMs: now() };
    // High Performance GUID; if unavailable, try Ultimate/SCHEME_MIN
    const out = await runPwsh(`$hp='8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'; $cur=powercfg /getactivescheme; if($cur -match $hp){ 'already' } else { powercfg /setactive $hp; if($LASTEXITCODE -ne 0){ powercfg /setactive SCHEME_MIN; 'set-min' } else { 'set-hp' } }`, 15000);
    const ok = /set-hp|set-min|already/.test(out);
    return { actionId, success: ok, message: out.includes('already') ? 'High Performance plan already active.' : ok ? 'Power plan switched to High Performance.' : `Failed to switch power plan: ${out}`, rollbackToken: uid('rb'), auditEventId, timestampMs: now() };
  }
  if (actionId === 'flush-dns') {
    if (process.platform !== 'win32') return { actionId, success: false, message: 'DNS flush is only supported on Windows in this POC.', auditEventId, timestampMs: now() };
    const out = await runPwsh('ipconfig /flushdns', 15000);
    const ok = /successfully|correctamente/i.test(out);
    return { actionId, success: ok, message: ok ? 'DNS cache flushed successfully.' : `DNS flush result: ${out.slice(0,200)}`, rollbackToken: null, auditEventId, timestampMs: now() };
  }
  return { actionId, success: false, message: `Action "${actionId}" is not implemented as an automatic fix in this POC.`, auditEventId, timestampMs: now() };
}
