import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runPwshJson } from '../powershell.js';
import { readDeviceLabels } from '../store.js';
import {
  addSelfAndGateway, guessType, localOuiVendor, normMac, onlineOuiVendor, pingSweep,
  reverseDns, sortTopologyNodes, type NetworkTopology, type TopologyNode,
} from './topology-utils.js';
import { scanTopologyMac } from './macos/topology.js';

const execFileAsync = promisify(execFile);

export type { NetworkTopology, TopologyNode } from './topology-utils.js';

async function nbtstatName(ip: string): Promise<string | undefined> {
  if (process.platform !== 'win32') return undefined;
  try {
    const { stdout } = await execFileAsync('nbtstat', ['-A', ip], { timeout: 1800, windowsHide: true });
    const m = stdout.match(/^\s*([^\s<]+)\s*<00>\s*UNIQUE\s*Registered/im);
    if (m?.[1] && !m[1].includes('__MSBROWSE__')) return m[1].trim();
  } catch { /* no NetBIOS name */ }
  return undefined;
}

async function scanTopologyWindows(deep: boolean): Promise<NetworkTopology> {
  const ipconfig = await runPwshJson<any[]>(
    `Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway } | Select-Object InterfaceAlias,@{n='IPv4';e={$_.IPv4Address.IPAddress}},@{n='Gateway';e={$_.IPv4DefaultGateway.NextHop}} -First 5`,
  );
  const cfg = Array.isArray(ipconfig) ? ipconfig : ipconfig ? [ipconfig] : [];
  const localIp = cfg[0]?.IPv4;
  const gateway = cfg[0]?.Gateway;
  const interfaceName = cfg[0]?.InterfaceAlias;

  if (deep && localIp) await pingSweep(localIp).catch(() => undefined);

  const [neighbors, labels] = await Promise.all([
    runPwshJson<any[]>(`Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -notlike '224.*' -and $_.IPAddress -notlike '239.*' } | Select-Object IPAddress,LinkLayerAddress,State,InterfaceAlias -First 150`),
    readDeviceLabels().catch(() => ({} as Record<string, any>)),
  ]);
  const neigh = Array.isArray(neighbors) ? neighbors : neighbors ? [neighbors] : [];

  const candidates = neigh
    .map(n => ({ ip: String(n.IPAddress || ''), mac: normMac(String(n.LinkLayerAddress || '')) || undefined, state: String(n.State || ''), iface: String(n.InterfaceAlias || '') }))
    .filter(n => n.ip && n.ip !== '255.255.255.255' && !n.ip.endsWith('.255'));

  const unique = new Map<string, typeof candidates[0]>();
  for (const c of candidates) if (!unique.has(c.ip)) unique.set(c.ip, c);

  const ips = [...unique.keys()].slice(0, 60);
  const [rdnsEntries, nbtEntries] = await Promise.all([
    Promise.all(ips.map(async ip => [ip, await reverseDns(ip)] as const)),
    Promise.all(ips.map(async ip => [ip, await nbtstatName(ip)] as const)),
  ]);
  const rdns = Object.fromEntries(rdnsEntries);
  const nbt = Object.fromEntries(nbtEntries);

  const vendorEntries = await Promise.all([...unique.entries()].map(async ([ip, n]) => {
    let vendor = localOuiVendor(n.mac);
    let vendorSource: string | null = vendor ? 'oui-local' : null;
    if (!vendor && n.mac) { vendor = await onlineOuiVendor(n.mac); if (vendor) vendorSource = 'oui-online'; }
    return [ip, { vendor, vendorSource }] as const;
  }));
  const vendorMap = Object.fromEntries(vendorEntries);

  const nodes: TopologyNode[] = [];
  for (const [ip, n] of unique) {
    const sources: string[] = ['neighbor-table'];
    const v = vendorMap[ip];
    const vendor = v?.vendor;
    if (v?.vendorSource) sources.push(v.vendorSource);
    const hostname = rdns[ip] || nbt[ip];
    if (rdns[ip]) sources.push('rdns');
    if (nbt[ip]) sources.push('nbtstat');
    let type = ip === localIp ? 'self' : guessType(hostname, vendor, ip, n.iface, gateway);
    const status = /Reachable|Permanent/i.test(n.state) ? 'online' : /Stale/i.test(n.state) ? 'stale' : 'unknown';
    const id = n.mac ? `mac:${n.mac.toLowerCase()}` : `ip:${ip}`;
    const saved = labels[id] || labels[`ip:${ip}`] || {};
    let confidence: TopologyNode['confidence'] = (hostname && vendor) ? 'high' : (hostname || vendor) ? 'medium' : 'low';
    let note = ip === gateway ? 'Default gateway' : type === 'virtual' ? 'Virtual/WSL/Hyper-V adapter' : saved.name ? 'User-identified device' : undefined;
    if (ip === '100.100.100.100' || ip.startsWith('100.64.')) { type = 'virtual'; confidence = 'high'; note = 'Tailscale/CGNAT control or tunnel address'; sources.push('heuristic'); }
    nodes.push({ id, ip, mac: n.mac, hostname, vendor, type, status, interface: n.iface, note, label: saved.name, tag: saved.tag, confidence, sources });
  }

  addSelfAndGateway(nodes, { localIp, gateway, labels, interfaceName });
  sortTopologyNodes(nodes);
  const unknown = nodes.filter(n => n.confidence === 'low' && n.type !== 'self').length;
  return {
    generatedAtMs: Date.now(), localIp, gateway,
    subnet: localIp ? localIp.replace(/\.\d+$/, '.0/24') : undefined,
    nodes,
    summary: `${nodes.length} node(s) discovered. ${unknown} still need manual identification/tagging.${deep ? ' Deep sweep enabled.' : ''}`,
  };
}

export async function scanTopology(deep = false): Promise<NetworkTopology> {
  if (process.platform === 'darwin') return scanTopologyMac(deep);
  return scanTopologyWindows(deep);
}
