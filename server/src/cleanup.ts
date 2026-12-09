import os from 'node:os';
import path from 'node:path';
import type { ActionResult, CleanupItem, CleanupPreview } from './types.js';
import { dirSize, now, pathExists, safeRemoveChildren, uid } from './utils.js';

interface TargetDef { id: string; label: string; path: string; category: CleanupItem['category']; safe: boolean; description: string; }

function getTargets(): TargetDef[] {
  if (process.platform === 'win32') {
    const temp = process.env.TEMP || process.env.TMP || path.join(os.homedir(), 'AppData', 'Local', 'Temp');
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return [
      { id: 'user-temp', label: 'User Temp Files', path: temp, category: 'temp', safe: true, description: 'Temporary files created by apps and installers.' },
      { id: 'win-recent', label: 'Recent Items Cache', path: path.join(localApp, 'Microsoft', 'Windows', 'Recent'), category: 'cache', safe: true, description: 'Recent file shortcuts/cache (does not delete your files).' },
      { id: 'chrome-cache', label: 'Chrome Cache', path: path.join(localApp, 'Google', 'Chrome', 'User Data', 'Default', 'Cache'), category: 'browser', safe: true, description: 'Browser cache files that can be rebuilt automatically.' },
      { id: 'edge-cache', label: 'Edge Cache', path: path.join(localApp, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'), category: 'browser', safe: true, description: 'Browser cache files that can be rebuilt automatically.' },
    ];
  }
  const home = os.homedir();
  if (process.platform === 'darwin') {
    return [
      { id: 'user-caches', label: 'User Library Caches', path: path.join(home, 'Library', 'Caches'), category: 'cache', safe: true, description: 'Per-user app caches. Apps rebuild them automatically; quit heavy apps first.' },
      { id: 'user-logs', label: 'User Logs & Diagnostics', path: path.join(home, 'Library', 'Logs'), category: 'logs', safe: true, description: 'User-level logs and crash reports. Safe to remove; new logs are recreated.' },
      { id: 'tmp', label: 'System Temp (/tmp)', path: '/tmp', category: 'temp', safe: true, description: 'Temporary files; active files may be recreated by running apps.' },
      { id: 'var-tmp', label: 'Var Temp (/private/var/tmp)', path: '/private/var/tmp', category: 'temp', safe: true, description: 'Persistent temporary files.' },
      { id: 'xcode-derived', label: 'Xcode DerivedData', path: path.join(home, 'Library', 'Developer', 'Xcode', 'DerivedData'), category: 'cache', safe: true, description: 'Xcode build products. Rebuilt automatically on the next build.' },
      { id: 'core-sim-cache', label: 'CoreSimulator Caches', path: path.join(home, 'Library', 'Developer', 'CoreSimulator', 'Caches'), category: 'cache', safe: true, description: 'iOS Simulator caches. Recreated as needed.' },
      { id: 'xcode-device-support', label: 'Xcode iOS DeviceSupport', path: path.join(home, 'Library', 'Developer', 'Xcode', 'iOS DeviceSupport'), category: 'cache', safe: true, description: 'Device symbols re-downloaded when an iPhone/iPad reconnects.' },
      { id: 'trash', label: 'Trash', path: path.join(home, '.Trash'), category: 'trash', safe: false, description: 'Review manually. Emptying Trash is never automatic because files may still be needed.' },
    ];
  }
  return [
    { id: 'tmp', label: 'System Temp (/tmp)', path: '/tmp', category: 'temp', safe: true, description: 'Temporary files; active files may be recreated by running apps.' },
    { id: 'user-cache', label: 'User Cache', path: path.join(home, '.cache'), category: 'cache', safe: true, description: 'Application cache files that can usually be rebuilt.' },
    { id: 'var-tmp', label: 'Var Temp (/var/tmp)', path: '/var/tmp', category: 'temp', safe: true, description: 'Persistent temporary files.' },
  ];
}

const previews = new Map<string, CleanupPreview>();

export async function previewCleanup(targetIds?: string[]): Promise<CleanupPreview> {
  const defs = getTargets().filter(t => !targetIds || targetIds.includes(t.id));
  const items: CleanupItem[] = [];
  for (const def of defs) {
    if (!(await pathExists(def.path))) continue;
    const size = await dirSize(def.path, 4000);
    items.push({ id: def.id, label: def.label, path: def.path, category: def.category, sizeBytes: size.bytes, fileCount: size.files, safe: def.safe, description: def.description });
  }
  const preview: CleanupPreview = {
    previewId: uid('preview'),
    createdAtMs: now(),
    items,
    totalBytes: items.reduce((a, i) => a + i.sizeBytes, 0),
    totalFiles: items.reduce((a, i) => a + i.fileCount, 0),
    warnings: ['Cleanup removes files inside selected known temp/cache locations only. Close apps for best results.'],
  };
  previews.set(preview.previewId, preview);
  return preview;
}

export async function applyCleanup(previewId: string): Promise<ActionResult> {
  const preview = previews.get(previewId);
  if (!preview) return { actionId: uid('action'), success: false, message: 'Preview not found or expired. Run preview again.', rollbackToken: null, auditEventId: uid('audit'), timestampMs: now() };
  const allowedRoots = preview.items.map(i => i.path);
  let bytes = 0, files = 0;
  const errors: string[] = [];
  for (const item of preview.items.filter(i => i.safe)) {
    try {
      const r = await safeRemoveChildren(item.path, allowedRoots);
      bytes += r.bytes; files += r.files;
    } catch (e: any) {
      errors.push(`${item.label}: ${e.message || String(e)}`);
    }
  }
  previews.delete(previewId);
  return {
    actionId: uid('action'),
    success: errors.length === 0,
    message: errors.length === 0 ? `Cleanup completed. Reclaimed ~${(bytes/1024/1024).toFixed(1)} MB.` : `Cleanup completed with warnings: ${errors.join('; ')}`,
    bytesReclaimed: bytes,
    filesRemoved: files,
    rollbackToken: null,
    auditEventId: uid('audit'),
    timestampMs: now(),
  };
}
