import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RunResult {
  stdout: string;
  stderr: string;
  code: number;
  ok: boolean;
}

/**
 * Cross-platform command runner. Never throws: callers get an ok flag plus
 * captured stdout/stderr so scanners can degrade gracefully on any OS.
 */
export async function run(
  cmd: string,
  args: string[] = [],
  timeoutMs = 15000,
  maxBuffer = 8 * 1024 * 1024,
): Promise<RunResult> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: timeoutMs,
      maxBuffer,
      windowsHide: true,
    });
    return { stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim(), code: 0, ok: true };
  } catch (e: any) {
    return {
      stdout: String(e?.stdout || '').trim(),
      stderr: String(e?.stderr || e?.message || '').trim(),
      code: typeof e?.code === 'number' ? e.code : -1,
      ok: false,
    };
  }
}

/** Runs a shell script through PowerShell on Windows, /bin/sh elsewhere. */
export async function runShell(script: string, timeoutMs = 15000): Promise<RunResult> {
  if (process.platform === 'win32') {
    return run(
      'powershell.exe',
      [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
        `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; ${script}`,
      ],
      timeoutMs,
    );
  }
  return run('/bin/sh', ['-lc', script], timeoutMs);
}

/** Runs a command and parses JSON stdout (e.g. `plutil -convert json`). */
export async function runJson<T>(cmd: string, args: string[] = [], timeoutMs = 15000): Promise<T | null> {
  const r = await run(cmd, args, timeoutMs);
  if (!r.ok || !r.stdout) return null;
  try { return JSON.parse(r.stdout) as T; } catch { return null; }
}

const whichCache = new Map<string, boolean>();

export async function which(bin: string): Promise<boolean> {
  if (whichCache.has(bin)) return whichCache.get(bin)!;
  let available = false;
  if (process.platform === 'win32') {
    const r = await run('where.exe', [bin], 4000);
    available = r.ok && !!r.stdout;
  } else {
    const r = await run('/bin/sh', ['-lc', `command -v ${JSON.stringify(bin)} >/dev/null 2>&1`], 4000);
    available = r.ok;
  }
  whichCache.set(bin, available);
  return available;
}

export async function whichMany(bins: string[]): Promise<Record<string, boolean>> {
  const entries = await Promise.all(bins.map(async (b) => [b, await which(b)] as const));
  return Object.fromEntries(entries);
}

export function isRoot(): boolean {
  return typeof process.getuid === 'function' && process.getuid() === 0;
}

/** Detects elevation for the current process (safe/false when unknown). */
export async function detectElevated(): Promise<boolean> {
  if (process.platform === 'win32') {
    const r = await runShell(
      `$id=[Security.Principal.WindowsIdentity]::GetCurrent(); $p=New-Object Security.Principal.WindowsPrincipal($id); if($p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){'1'}else{'0'}`,
      6000,
    );
    return r.stdout.trim() === '1';
  }
  return isRoot();
}

export async function currentUid(): Promise<number> {
  if (typeof process.getuid === 'function') return process.getuid();
  const r = await run('id', ['-u'], 4000);
  const n = Number(r.stdout.trim());
  return Number.isFinite(n) ? n : 501;
}
