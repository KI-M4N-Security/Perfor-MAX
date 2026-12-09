import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const uid = (prefix: string) => `${prefix}_${randomUUID()}`;
export const now = () => Date.now();
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function gradeForScore(score: number): 'Excellent' | 'Good' | 'Fair' | 'Poor' | 'Critical' {
  if (score >= 90) return 'Excellent';
  if (score >= 75) return 'Good';
  if (score >= 60) return 'Fair';
  if (score >= 40) return 'Poor';
  return 'Critical';
}

export async function pathExists(p: string) {
  try { await fs.access(p); return true; } catch { return false; }
}

export async function dirSize(target: string, maxEntries = 5000): Promise<{ bytes: number; files: number }> {
  let bytes = 0;
  let files = 0;
  let seen = 0;
  const stack = [target];
  while (stack.length) {
    const current = stack.pop()!;
    let entries;
    try { entries = await fs.readdir(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (++seen > maxEntries) return { bytes, files };
      const full = path.join(current, entry.name);
      try {
        if (entry.isDirectory()) stack.push(full);
        else if (entry.isFile()) {
          const st = await fs.stat(full);
          bytes += st.size;
          files += 1;
        }
      } catch { /* ignore permission/race */ }
    }
  }
  return { bytes, files };
}

export async function safeRemoveChildren(target: string, allowedRoots: string[]): Promise<{ bytes: number; files: number }> {
  const resolvedTarget = path.resolve(target);
  const allowed = allowedRoots.some((r) => resolvedTarget === path.resolve(r) || resolvedTarget.startsWith(path.resolve(r) + path.sep));
  if (!allowed) throw new Error(`Refusing to clean outside allowed roots: ${resolvedTarget}`);
  let bytes = 0;
  let files = 0;
  let entries;
  try { entries = await fs.readdir(resolvedTarget, { withFileTypes: true }); } catch { return { bytes, files }; }
  for (const entry of entries) {
    const full = path.join(resolvedTarget, entry.name);
    const resolved = path.resolve(full);
    if (!allowedRoots.some((r) => resolved.startsWith(path.resolve(r) + path.sep) || resolved === path.resolve(r))) continue;
    try {
      if (entry.isDirectory()) {
        const s = await dirSize(resolved);
        await fs.rm(resolved, { recursive: true, force: true });
        bytes += s.bytes; files += s.files;
      } else if (entry.isFile()) {
        const st = await fs.stat(resolved);
        await fs.rm(resolved, { force: true });
        bytes += st.size; files += 1;
      }
    } catch { /* best effort */ }
  }
  return { bytes, files };
}
