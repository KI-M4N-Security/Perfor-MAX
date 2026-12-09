import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { currentUid, run, runJson } from '../../shell.js';
import type { StartupItem, StartupScanResult } from '../startup.js';

interface PlistInfo {
  Label?: string;
  Program?: string;
  ProgramArguments?: string[];
  RunAtLoad?: boolean;
  KeepAlive?: unknown;
  Disabled?: boolean;
}

function mkId(s: string) {
  return Buffer.from(s).toString('base64url').slice(0, 24);
}

async function disabledLabels(uid: number): Promise<Set<string>> {
  const out = new Set<string>();
  for (const domain of [`gui/${uid}`, `user/${uid}`]) {
    const r = await run('launchctl', ['print-disabled', domain], 6000);
    if (!r.ok) continue;
    for (const line of r.stdout.split(/\r?\n/)) {
      const m = line.match(/^\s*"([^"]+)"\s*=>\s*(true|disabled)\s*$/i);
      if (m?.[1]) out.add(m[1]);
    }
  }
  return out;
}

async function readPlist(file: string): Promise<PlistInfo | null> {
  return runJson<PlistInfo>('plutil', ['-convert', 'json', '-o', '-', file], 5000);
}

function impactFor(name: string, command: string): StartupItem['impact'] {
  const s = `${name} ${command}`.toLowerCase();
  if (/update|helper|tray|cloud|sync|launcher|discord|steam|spotify|teams|onedrive|dropbox|adobe|ccxprocess|backup/.test(s)) return 'medium';
  if (/security|vpn|antivirus|firewall|audio|driver|daemon/.test(s)) return 'high';
  return 'unknown';
}

interface DirSpec {
  dir: string;
  sourceType: StartupItem['sourceType'];
  source: string;
  manageable: boolean;
}

export async function scanStartupMac(): Promise<StartupScanResult> {
  const home = os.homedir();
  const uid = await currentUid();
  const disabled = await disabledLabels(uid);
  const dirs: DirSpec[] = [
    { dir: path.join(home, 'Library', 'LaunchAgents'), sourceType: 'launch-agent-user', source: '~/Library/LaunchAgents', manageable: true },
    { dir: '/Library/LaunchAgents', sourceType: 'launch-agent-system', source: '/Library/LaunchAgents', manageable: false },
    { dir: '/Library/LaunchDaemons', sourceType: 'launch-daemon', source: '/Library/LaunchDaemons', manageable: false },
  ];

  const items: StartupItem[] = [];
  const seen = new Set<string>();

  for (const spec of dirs) {
    let entries: import('node:fs').Dirent[] = [];
    try { entries = await fs.readdir(spec.dir, { withFileTypes: true }); } catch { continue; }
    const plists = entries.filter(e => e.isFile() && e.name.endsWith('.plist')).slice(0, 120);
    const parsed = await Promise.all(plists.map(async (entry) => {
      const file = path.join(spec.dir, entry.name);
      const info = await readPlist(file);
      return { file, entry, info };
    }));
    for (const { file, entry, info } of parsed) {
      const label = String(info?.Label || entry.name.replace(/\.plist$/i, '')).trim();
      if (!label) continue;
      const key = `${spec.sourceType}|${label}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const args = Array.isArray(info?.ProgramArguments) ? info!.ProgramArguments! : [];
      const command = (args.join(' ') || info?.Program || '').trim().slice(0, 240);
      const enabled = info?.Disabled !== true && !disabled.has(label);
      items.push({
        id: mkId(key),
        name: label,
        source: spec.source,
        sourceType: spec.sourceType,
        command,
        enabled,
        impact: impactFor(label, command),
        manageable: spec.manageable,
        path: file,
      });
    }
  }

  items.sort((a, b) => Number(b.manageable) - Number(a.manageable) || Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name));
  const enabled = items.filter(i => i.enabled).length;
  return {
    count: enabled,
    items: items.slice(0, 60),
    summary: `${enabled} enabled startup item(s) across user LaunchAgents, system LaunchAgents and LaunchDaemons. User agents can be toggled reversibly from here.`,
  };
}

/** Resolves the plist path for a label so an enabled agent can be bootstrapped immediately. */
export async function plistPathForLabel(label: string): Promise<string | undefined> {
  const home = os.homedir();
  const dirs = [
    path.join(home, 'Library', 'LaunchAgents'),
    '/Library/LaunchAgents',
    '/Library/LaunchDaemons',
  ];
  for (const dir of dirs) {
    const file = path.join(dir, `${label}.plist`);
    try { await fs.access(file); return file; } catch { /* keep looking */ }
  }
  return undefined;
}
