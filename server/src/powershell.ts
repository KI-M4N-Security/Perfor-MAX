import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function runPwshJson<T>(script: string, timeoutMs = 15000): Promise<T | null> {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
      `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; ${script} | ConvertTo-Json -Depth 6 -Compress`
    ], { timeout: timeoutMs, maxBuffer: 1024 * 1024 * 4, windowsHide: true });
    const text = stdout.trim();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function runPwsh(script: string, timeoutMs = 15000): Promise<string> {
  if (process.platform !== 'win32') return '';
  try {
    const { stdout } = await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
      `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; ${script}`
    ], { timeout: timeoutMs, maxBuffer: 1024 * 1024 * 2, windowsHide: true });
    return stdout.trim();
  } catch {
    return '';
  }
}
