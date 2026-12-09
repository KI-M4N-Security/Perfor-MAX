import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = path.join(process.cwd(), 'data');
const DEVICE_LABELS = path.join(DATA_DIR, 'device-labels.json');

async function ensure() { await fs.mkdir(DATA_DIR, { recursive: true }); }

export async function readDeviceLabels(): Promise<Record<string, { name?: string; tag?: string; notes?: string }>> {
  await ensure();
  try { return JSON.parse(await fs.readFile(DEVICE_LABELS, 'utf8')); } catch { return {}; }
}

export async function writeDeviceLabel(id: string, patch: { name?: string; tag?: string; notes?: string }) {
  await ensure();
  const all = await readDeviceLabels();
  all[id] = { ...(all[id] || {}), ...patch };
  await fs.writeFile(DEVICE_LABELS, JSON.stringify(all, null, 2), 'utf8');
  return all[id];
}
