import { spawn } from 'node:child_process';
import { runPwsh } from './powershell.js';
import { run, currentUid } from './shell.js';
import { now, uid } from './utils.js';
import type { ActionResult } from './types.js';
import { plistPathForLabel } from './scanners/macos/startup.js';

async function toggleStartupWindows(name: string, sourceType: string, enable: boolean): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (sourceType !== 'hkcu-run') {
    return { actionId: 'startup-toggle', success: false, message: 'Only HKCU Run entries can be toggled in this POC. HKLM/admin items require elevated flow.', auditEventId, timestampMs: now() };
  }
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

async function toggleStartupMac(name: string, sourceType: string, enable: boolean): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (sourceType !== 'launch-agent-user') {
    return {
      actionId: 'startup-toggle', success: false, auditEventId, timestampMs: now(),
      message: 'This macOS POC only toggles user LaunchAgents (~/Library/LaunchAgents). System LaunchAgents/Daemons need admin and are shown as read-only for safety.',
    };
  }
  const userId = await currentUid();
  const domain = `gui/${userId}`;
  const target = `${domain}/${name}`;

  const r = await run('launchctl', [enable ? 'enable' : 'disable', target], 8000);
  if (!r.ok) {
    return {
      actionId: 'startup-toggle', success: false, auditEventId, timestampMs: now(),
      message: `Could not ${enable ? 'enable' : 'disable'} "${name}": ${r.stderr || r.stdout || 'launchctl failed'}.`,
    };
  }

  let bootstrapped = false;
  if (enable) {
    const plist = await plistPathForLabel(name);
    if (plist) {
      const boot = await run('launchctl', ['bootstrap', domain, plist], 8000);
      bootstrapped = boot.ok || /already bootstrapped|service already loaded|in progress/i.test(`${boot.stderr} ${boot.stdout}`);
    }
  } else {
    await run('launchctl', ['bootout', target], 5000); // best effort; disable already prevents future load
  }

  return {
    actionId: 'startup-toggle',
    success: true,
    rollbackToken: uid('rb'),
    auditEventId,
    timestampMs: now(),
    message: `LaunchAgent "${name}" ${enable ? 'enabled' : 'disabled'} for ${domain}.${enable && bootstrapped ? ' Bootstrapped for this session.' : ''}`.trim(),
  };
}

export async function toggleStartup(name: string, sourceType: string, enable: boolean): Promise<ActionResult> {
  if (process.platform === 'win32') return toggleStartupWindows(name, sourceType, enable);
  if (process.platform === 'darwin') return toggleStartupMac(name, sourceType, enable);
  return { actionId: 'startup-toggle', success: false, message: 'Startup management is only implemented for Windows and macOS in this POC.', auditEventId: uid('audit'), timestampMs: now() };
}

async function applyPowerPlan(): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (process.platform === 'win32') {
    const out = await runPwsh(`$hp='8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'; $cur=powercfg /getactivescheme; if($cur -match $hp){ 'already' } else { powercfg /setactive $hp; if($LASTEXITCODE -ne 0){ powercfg /setactive SCHEME_MIN; 'set-min' } else { 'set-hp' } }`, 15000);
    const ok = /set-hp|set-min|already/.test(out);
    return { actionId: 'power-plan', success: ok, message: out.includes('already') ? 'High Performance plan already active.' : ok ? 'Power plan switched to High Performance.' : `Failed to switch power plan: ${out}`, rollbackToken: uid('rb'), auditEventId, timestampMs: now() };
  }
  if (process.platform === 'darwin') {
    const r = await run('pmset', ['-a', 'lowpowermode', '0'], 10000);
    if (r.ok) {
      return { actionId: 'power-plan', success: true, message: 'Low Power Mode disabled for all power sources (pmset -a lowpowermode 0).', rollbackToken: uid('rb'), auditEventId, timestampMs: now() };
    }
    const msg = /not authorized|operation not permitted|must be root/i.test(`${r.stderr} ${r.stdout}`)
      ? 'Disabling Low Power Mode requires admin. Run: `sudo pmset -a lowpowermode 0` (or toggle in System Settings → Battery).'
      : `Could not change power mode: ${r.stderr || r.stdout || 'pmset failed'}`;
    return { actionId: 'power-plan', success: false, message: msg, auditEventId, timestampMs: now() };
  }
  return { actionId: 'power-plan', success: false, message: 'Power plan switch is not implemented for this OS in the POC.', auditEventId, timestampMs: now() };
}

async function applyFlushDns(): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (process.platform === 'win32') {
    const out = await runPwsh('ipconfig /flushdns', 15000);
    const ok = /successfully|correctamente/i.test(out);
    return { actionId: 'flush-dns', success: ok, message: ok ? 'DNS cache flushed successfully.' : `DNS flush result: ${out.slice(0,200)}`, rollbackToken: null, auditEventId, timestampMs: now() };
  }
  if (process.platform === 'darwin') {
    const a = await run('dscacheutil', ['-flushcache'], 10000);
    const b = await run('killall', ['-HUP', 'mDNSResponder'], 10000);
    if (a.ok && b.ok) {
      return { actionId: 'flush-dns', success: true, message: 'macOS DNS cache flushed (dscacheutil + mDNSResponder).', rollbackToken: null, auditEventId, timestampMs: now() };
    }
    const needsAdmin = /not permitted|operation not permitted|must be root/i.test(`${a.stderr} ${a.stdout} ${b.stderr} ${b.stdout}`);
    return {
      actionId: 'flush-dns', success: false, auditEventId, timestampMs: now(),
      message: needsAdmin
        ? 'DNS flush requires admin on macOS. Run: `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`'
        : `DNS flush result: ${[a.stderr, b.stderr].filter(Boolean).join(' | ') || 'failed'}`,
    };
  }
  const r = await run('resolvectl', ['flush-caches'], 10000);
  return { actionId: 'flush-dns', success: r.ok, message: r.ok ? 'DNS cache flushed (resolvectl).' : `DNS flush not available: ${r.stderr || r.stdout}`, rollbackToken: null, auditEventId, timestampMs: now() };
}

async function applyMacKeepAwake(): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (process.platform !== 'darwin') return { actionId: 'mac-keep-awake', success: false, message: 'Keep-awake is macOS-only.', auditEventId, timestampMs: now() };
  try {
    const child = spawn('caffeinate', ['-dimsu', '-t', '3600'], { detached: true, stdio: 'ignore' });
    child.unref();
    return { actionId: 'mac-keep-awake', success: true, message: 'Mac will stay awake for 1 hour (caffeinate -dimsu -t 3600).', rollbackToken: null, auditEventId, timestampMs: now() };
  } catch (e: any) {
    return { actionId: 'mac-keep-awake', success: false, message: `Could not start caffeinate: ${e?.message || String(e)}`, auditEventId, timestampMs: now() };
  }
}

export async function applyAction(actionId: string): Promise<ActionResult> {
  const auditEventId = uid('audit');
  if (actionId === 'power-plan') return applyPowerPlan();
  if (actionId === 'flush-dns') return applyFlushDns();
  if (actionId === 'mac-keep-awake') return applyMacKeepAwake();
  return { actionId, success: false, message: `Action "${actionId}" is not implemented as an automatic fix in this POC.`, auditEventId, timestampMs: now() };
}
