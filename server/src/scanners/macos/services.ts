import { currentUid, run } from '../../shell.js';
import type { ServicesScanResult, ServiceIssue } from '../services.js';

function isUserRelevant(label: string) {
  if (!label) return false;
  if (label.startsWith('com.apple.')) return false;
  if (label.startsWith('application.com.apple.')) return false;
  return true;
}

export async function scanServicesMac(): Promise<ServicesScanResult> {
  const uid = await currentUid();
  const [list, disabledRaw] = await Promise.all([
    run('launchctl', ['list'], 10000),
    run('launchctl', ['print-disabled', `gui/${uid}`], 6000),
  ]);

  let loaded = 0;
  let running = 0;
  const issues: ServiceIssue[] = [];

  for (const line of list.stdout.split(/\r?\n/)) {
    if (!line.trim() || /^PID\s+Status\s+Label/i.test(line)) continue;
    const parts = line.trim().split(/\t+|\s{2,}/);
    if (parts.length < 3) continue;
    const pid = parts[0];
    const status = parts[1];
    const label = parts.slice(2).join(' ').trim();
    if (!label) continue;
    loaded += 1;
    if (pid !== '-') running += 1;
    const exitCode = Number(status);
    if (isUserRelevant(label) && status !== '-' && Number.isFinite(exitCode) && exitCode !== 0) {
      issues.push({
        name: label,
        displayName: label,
        status: `exit ${exitCode}`,
        startType: pid === '-' ? 'on-demand' : 'running',
        suggestion: 'LaunchAgent last exited with a non-zero status. Check its logs or disable it from the Startup panel if it is not needed.',
      });
    }
  }

  let disabled = 0;
  for (const line of disabledRaw.stdout.split(/\r?\n/)) {
    if (/^\s*"[^"]+"\s*=>\s*(true|disabled)\s*$/i.test(line)) disabled += 1;
  }

  return {
    running,
    loaded,
    disabled,
    autoNotRunning: issues.slice(0, 20),
    summary: issues.length
      ? `${loaded} user launch agent(s) loaded, ${running} running, ${disabled} disabled. ${issues.length} third-party agent(s) reported a non-zero exit status.`
      : `${loaded} user launch agent(s) loaded, ${running} running, ${disabled} disabled. No failing third-party agents detected.`,
  };
}
