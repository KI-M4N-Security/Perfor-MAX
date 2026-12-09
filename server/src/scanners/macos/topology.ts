import { run } from '../../shell.js';
import { readDeviceLabels } from '../../store.js';
import {
  addSelfAndGateway, guessType, localOuiVendor, normMac, onlineOuiVendor, pingSweep,
  reverseDns, sortTopologyNodes, type NetworkTopology, type TopologyNode,
} from '../topology-utils.js';

function padMac(mac: string): string | undefined {
  const clean = mac.trim();
  if (!clean || /incomplete/i.test(clean)) return undefined;
  const parts = clean.split(':');
  if (parts.length !== 6) return undefined;
  return parts.map(p => p.padStart(2, '0')).join(':').toUpperCase();
}

async function directoryServiceName(ip: string): Promise<string | undefined> {
  const r = await run('dscacheutil', ['-q', 'host', '-a', 'ip_address', ip], 1800);
  if (!r.ok) return undefined;
  const name = r.stdout.match(/^name:\s*(.+)$/im)?.[1]?.trim();
  if (name && !/^\d+\.\d+\.\d+\.\d+$/.test(name)) return name;
  return undefined;
}

interface ArpEntry { ip: string; mac?: string; iface?: string }

function parseArp(text: string): ArpEntry[] {
  const entries: ArpEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\S+\s+\(([\d.]+)\)\s+at\s+([0-9a-fA-F:]+|\(incomplete\))\s+on\s+(\S+)/);
    if (!m) continue;
    const ip = m[1];
    if (ip.startsWith('224.') || ip.startsWith('239.') || ip.endsWith('.255') || ip === '255.255.255.255') continue;
    entries.push({ ip, mac: padMac(m[2]), iface: m[3] });
  }
  return entries;
}

export async function scanTopologyMac(deep = false): Promise<NetworkTopology> {
  const route = await run('route', ['-n', 'get', 'default'], 6000);
  const gateway = route.stdout.match(/^\s*gateway:\s*(\S+)/im)?.[1];
  const interfaceName = route.stdout.match(/^\s*interface:\s*(\S+)/im)?.[1];

  let localIp: string | undefined;
  if (interfaceName) {
    const r = await run('ipconfig', ['getifaddr', interfaceName], 4000);
    localIp = r.stdout || undefined;
  }
  if (!localIp) {
    const ifconfig = await run('ifconfig', [], 6000);
    localIp = ifconfig.stdout.match(/^\s+inet\s+(\d+\.\d+\.\d+\.\d+)/m)?.[1];
  }

  if (deep && localIp) await pingSweep(localIp).catch(() => undefined);

  const [arp, labels] = await Promise.all([
    run('arp', ['-an'], 9000),
    readDeviceLabels().catch(() => ({} as Record<string, any>)),
  ]);

  const unique = new Map<string, ArpEntry>();
  for (const entry of parseArp(arp.stdout)) if (!unique.has(entry.ip)) unique.set(entry.ip, entry);

  const entries = [...unique.values()].slice(0, 80);
  const names = await Promise.all(entries.map(async (entry) => {
    const [rdns, dscache] = await Promise.all([
      reverseDns(entry.ip),
      directoryServiceName(entry.ip),
    ]);
    return [entry.ip, { name: dscache || rdns, rdns: !!rdns, dscache: !!dscache }] as const;
  }));
  const nameMap = Object.fromEntries(names);

  const vendors = await Promise.all(entries.map(async (entry) => {
    let vendor = localOuiVendor(entry.mac);
    let source: string | null = vendor ? 'oui-local' : null;
    if (!vendor && entry.mac) { vendor = await onlineOuiVendor(entry.mac); if (vendor) source = 'oui-online'; }
    return [entry.ip, { vendor, source }] as const;
  }));
  const vendorMap = Object.fromEntries(vendors);

  const nodes: TopologyNode[] = [];
  for (const entry of entries) {
    const sources: string[] = ['arp'];
    const info = nameMap[entry.ip];
    const hostname = info?.name;
    if (info?.dscache) sources.push('dscacheutil');
    if (info?.rdns) sources.push('rdns');
    const v = vendorMap[entry.ip];
    if (v?.source) sources.push(v.source);

    let type = entry.ip === localIp ? 'self' : guessType(hostname, v?.vendor, entry.ip, entry.iface, gateway);
    let confidence: TopologyNode['confidence'] = (hostname && v?.vendor) ? 'high' : (hostname || v?.vendor) ? 'medium' : 'low';
    const id = entry.mac ? `mac:${entry.mac.toLowerCase()}` : `ip:${entry.ip}`;
    const saved = labels[id] || labels[`ip:${entry.ip}`] || {};
    let note = entry.ip === gateway ? 'Default gateway' : type === 'virtual' ? 'Virtual/VPN adapter' : saved.name ? 'User-identified device' : undefined;
    if (entry.ip === '100.100.100.100' || entry.ip.startsWith('100.64.')) {
      type = 'virtual'; confidence = 'high'; note = 'Tailscale/CGNAT control or tunnel address'; sources.push('heuristic');
    }
    nodes.push({
      id, ip: entry.ip, mac: entry.mac, hostname, vendor: v?.vendor, type,
      status: entry.mac ? 'online' : 'stale', interface: entry.iface, note,
      label: saved.name, tag: saved.tag, confidence, sources,
    });
  }

  addSelfAndGateway(nodes, { localIp, gateway, labels, interfaceName });
  sortTopologyNodes(nodes);
  const unknown = nodes.filter(n => n.confidence === 'low' && n.type !== 'self').length;
  return {
    generatedAtMs: Date.now(), localIp, gateway,
    subnet: localIp ? localIp.replace(/\.\d+$/, '.0/24') : undefined,
    nodes,
    summary: `${nodes.length} node(s) discovered via ARP${deep ? ' after a bounded ping sweep' : ''}. ${unknown} still need manual identification/tagging.`,
  };
}
