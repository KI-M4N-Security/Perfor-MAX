import os from 'node:os';
import dns from 'node:dns/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runPwshJson } from '../powershell.js';
import { readDeviceLabels } from '../store.js';

const execFileAsync = promisify(execFile);

export interface TopologyNode {
  id: string;
  ip: string;
  mac?: string;
  hostname?: string;
  vendor?: string;
  type: 'router' | 'pc' | 'phone' | 'tv' | 'iot' | 'virtual' | 'unknown' | 'self';
  status: 'online' | 'stale' | 'unknown';
  interface?: string;
  note?: string;
  label?: string;
  tag?: string;
  confidence: 'high' | 'medium' | 'low';
  sources: string[];
}

export interface NetworkTopology {
  generatedAtMs: number;
  localIp?: string;
  gateway?: string;
  subnet?: string;
  nodes: TopologyNode[];
  summary: string;
}

const OUI: Record<string, string> = {
  '00:50:56':'VMware','00:0C:29':'VMware','08:00:27':'VirtualBox','00:15:5D':'Microsoft Hyper-V','00:03:FF':'Microsoft Hyper-V','52:54:00':'QEMU/KVM','02:42':'Docker',
  'B8:27:EB':'Raspberry Pi','DC:A6:32':'Raspberry Pi','D8:3A:DD':'Raspberry Pi','E4:5F:01':'Raspberry Pi','28:CD:C1':'Raspberry Pi',
  'F0:18:98':'Apple','AC:DE:48':'Apple','14:7D:DA':'Apple','A4:83:E7':'Apple','3C:22:FB':'Apple','F2:2F:4B':'Apple','F4:5C:89':'Apple','D0:25:98':'Apple','88:66:5A':'Apple','A8:51:AB':'Apple','7C:D1:C3':'Apple','34:12:98':'Apple','C8:69:CD':'Apple','70:56:81':'Apple',
  '00:1A:2B':'Cisco','28:6F:7F':'Cisco','44:AD:D9':'Cisco','00:1B:2B':'Cisco','CC:46:D6':'Cisco','00:1E:13':'Cisco','00:23:EB':'Cisco',
  'FC:FB:FB':'Google','F4:F5:D8':'Google','54:60:09':'Google','3C:5A:B4':'Google','94:EB:2C':'Google Nest','F8:0F:F9':'Google Nest',
  '00:17:88':'Philips Hue','EC:B5:FA':'Philips','00:1F:E1':'Hon Hai/Philips',
  'B0:BE:76':'TP-Link','50:C7:BF':'TP-Link','AC:84:C6':'TP-Link','98:DA:C4':'TP-Link','30:DE:4B':'TP-Link','54:AF:97':'TP-Link','C0:06:C3':'TP-Link','60:32:B1':'TP-Link','A4:2B:B0':'TP-Link',
  '24:4B:FE':'Samsung','8C:71:F8':'Samsung','44:78:3E':'Samsung','BC:72:B1':'Samsung','F0:25:B7':'Samsung','FC:03:9F':'Samsung','E8:50:8B':'Samsung','A0:21:B7':'Samsung',
  '40:B0:76':'ASUSTek','04:92:26':'ASUSTek','F8:32:E4':'ASUSTek','18:31:BF':'ASUSTek','1C:87:2C':'ASUSTek','2C:FD:A1':'ASUSTek','10:7B:44':'ASUSTek',
  '00:E0:4C':'Realtek','00:1C:7F':'Check Point','D4:6A:6A':'Hon Hai/Foxconn','48:5F:99':'Cloud Network Tech',
  '00:23:24':'G-Pro Computer','C8:FF:28':'Liteon','74:40:BB':'Hon Hai','E0:2B:E9':'Intel','3C:7C:3F':'ASUSTek','70:85:C2':'ASRock','B4:2E:99':'Giga-Byte',
  'A8:5E:45':'ASUSTek','00:D8:61':'Micro-Star (MSI)','D4:3D:7E':'Micro-Star (MSI)','2C:4D:54':'ASUSTek','00:1D:60':'ASUSTek',
  '6C:6A:77':'Intel','4C:34:88':'Intel','A0:88:B4':'Intel','80:86:F2':'Intel','B8:08:CF':'Intel','FC:F8:AE':'Intel','24:77:03':'Intel',
  'D4:6D:6D':'Intel','AC:67:84':'Google','CC:F4:11':'Google','70:3A:CB':'Google',
  '00:24:D7':'Intel','D0:57:7B':'Intel','34:13:E8':'Intel','F8:63:3F':'Intel',
  '3C:5C:C4':'Amazon','A4:08:EA':'Amazon','74:C2:46':'Amazon','38:F7:3D':'Amazon','FC:A1:83':'Amazon','50:DC:E7':'Amazon',
  'F8:54:B6':'Amazon','44:65:0D':'Amazon','68:54:FD':'Amazon',
  '00:11:32':'Synology','00:15:99':'Samsung','E8:3A:12':'Samsung',
  '1C:1E:E3':'Samsung','F8:04:2E':'Samsung','5C:49:7D':'Samsung','00:16:6B':'Samsung',
  '10:5A:17':'Tuya Smart','D8:1F:12':'Tuya Smart','68:57:2D':'Tuya Smart','84:E3:42':'Tuya Smart',
  '50:8A:06':'Tuya Smart','C4:4F:33':'Espressif','24:6F:28':'Espressif','7C:9E:BD':'Espressif','A4:CF:12':'Espressif',
  '30:AE:A4':'Espressif','84:CC:A8':'Espressif','BC:DD:C2':'Espressif',
  'D8:F1:5B':'ASUSTek','50:EB:F6':'ASUSTek','04:D4:C4':'ASUSTek',
  'E0:19:95':'Nokia/Orange','88:1F:A1':'Apple','5C:52:1E':'Nintendo','98:B6:E9':'Nintendo',
  '7C:BB:8A':'Nintendo','00:17:AB':'Nintendo','E0:98:61':'Motorola','B0:C5:54':'D-Link','1C:7E:E5':'D-Link',
  'C8:D3:FF':'Hewlett Packard','3C:D9:2B':'Hewlett Packard','00:1A:4B':'Hewlett Packard',
  'F4:30:B9':'Hewlett Packard','6C:C2:17':'Hewlett Packard',
  '00:26:18':'ASUSTek','04:6C:9D':'Cisco','00:1D:D8':'Microsoft','28:18:78':'Microsoft','60:45:BD':'Microsoft',
  '58:82:A8':'Microsoft','7C:ED:8D':'Microsoft','C4:9D:ED':'Microsoft',
  'A0:36:BC':'ASUSTek','FC:34:97':'ASUSTek','74:D0:2B':'ASUSTek',
  'D4:5D:64':'ASUSTek','B0:6E:BF':'ASUSTek','38:2C:4A':'ASUSTek',
  '70:4F:57':'TP-Link','78:8C:B5':'TP-Link','D8:0D:17':'TP-Link',
  '8C:90:D3':'Nokia','C0:4A:00':'TP-Link','5C:A6:E6':'TP-Link',
  '90:9A:4A':'TP-Link','30:B5:C2':'TP-Link','14:CC:20':'TP-Link',
  'B4:B0:24':'TP-Link','E8:48:B8':'TP-Link','A0:F3:C1':'TP-Link',
  '50:D4:F7':'TP-Link','E4:C3:2A':'TP-Link','54:C8:0F':'TP-Link',
  'C4:71:54':'TP-Link','74:DA:88':'TP-Link','B0:4E:26':'TP-Link',
  '00:0F:FF':'Orange/Livebox','8C:0F:6F':'Orange','34:8A:AE':'Orange/Sagemcom',
  '44:1E:98':'Orange/Sagemcom','68:A3:78':'Freebox/Orange','18:83:BF':'Arcadyan/Orange',
  '5C:DC:96':'Arcadyan','E8:AD:A6':'Sagemcom','7C:03:AB':'Sagemcom','F4:0E:83':'Sagemcom',
  '00:1B:2F':'Netgear','20:0C:C8':'Netgear','28:C6:8E':'Netgear','A0:40:A0':'Netgear','C0:3F:0E':'Netgear',
  '84:1B:5E':'Netgear','B0:7F:B9':'Netgear','E0:46:9A':'Netgear',
  'D8:EB:97':'TP-Link','C0:25:E9':'TP-Link',
  'E4:5E:1B':'Google','30:FD:38':'Google','A4:77:33':'Google',
};

const ouiCache = new Map<string, string | null>();

function normMac(mac?: string) {
  if (!mac) return undefined;
  return mac.toUpperCase().replace(/-/g, ':');
}

function localOuiVendor(mac?: string): string | undefined {
  const m = normMac(mac);
  if (!m) return undefined;
  const parts = m.split(':');
  if (parts.length < 3) return undefined;
  const p3 = parts.slice(0, 3).join(':');
  if (OUI[p3]) return OUI[p3];
  const p2 = parts.slice(0, 2).join(':');
  if (OUI[p2]) return OUI[p2];
  if (m.startsWith('02:') || m.startsWith('06:') || m.startsWith('0A:') || m.startsWith('0E:')) return 'Locally administered';
  return undefined;
}

async function onlineOuiVendor(mac?: string): Promise<string | undefined> {
  const m = normMac(mac);
  if (!m) return undefined;
  const p3 = m.split(':').slice(0, 3).join(':');
  if (ouiCache.has(p3)) return ouiCache.get(p3) || undefined;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1800);
    const res = await fetch(`https://api.maclookup.app/v2/macs/${encodeURIComponent(m)}?format=json`, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
    clearTimeout(t);
    if (!res.ok) { ouiCache.set(p3, null); return undefined; }
    const data: any = await res.json();
    const vendor = data?.company || data?.vendor || data?.name;
    if (typeof vendor === 'string' && vendor.trim()) { ouiCache.set(p3, vendor.trim()); return vendor.trim(); }
  } catch {}
  ouiCache.set(p3, null);
  return undefined;
}

async function reverseDns(ip: string): Promise<string | undefined> {
  try { const r = await Promise.race([dns.reverse(ip), new Promise<string[]>((_, rej) => setTimeout(() => rej(new Error('timeout')), 1200))]); return Array.isArray(r) ? r[0] : undefined; } catch { return undefined; }
}

async function nbtstatName(ip: string): Promise<string | undefined> {
  if (process.platform !== 'win32') return undefined;
  try {
    const { stdout } = await execFileAsync('nbtstat', ['-A', ip], { timeout: 1800, windowsHide: true });
    const m = stdout.match(/^\s*([^\s<]+)\s*<00>\s*UNIQUE\s*Registered/im);
    if (m?.[1] && !m[1].includes('__MSBROWSE__')) return m[1].trim();
  } catch {}
  return undefined;
}

function guessType(hostname?: string, vendor?: string, ip?: string, iface?: string, gateway?: string): TopologyNode['type'] {
  if (ip && gateway && ip === gateway) return 'router';
  const s = `${hostname || ''} ${vendor || ''} ${iface || ''}`.toLowerCase();
  if (/vmware|hyper-v|virtualbox|qemu|docker|wsl|vethernet|virtual|hyperv/.test(s)) return 'virtual';
  if (/router|gateway|openwrt|fritz|tplink|asus|ubiquiti|mikrotik|livebox|bbox|freebox|sagemcom|arcadyan/.test(s)) return 'router';
  if (/iphone|ipad|android|pixel|galaxy|xiaomi|redmi|phone|mobile|oneplus/.test(s)) return 'phone';
  if (/tv|bravia|samsung tv|lgwebos|firetv|chromecast|roku|appletv|shield/.test(s)) return 'tv';
  if (/raspberry|espressif|sonoff|tuya|shelly|camera|iot|home|nest|echo|alexa|tasmota|hue/.test(s)) return 'iot';
  if (/pc|desktop|laptop|windows|macbook|dell|hp|lenovo|msi|workstation|intel|realtek|gigabyte|asrock/.test(s)) return 'pc';
  return 'unknown';
}

export async function scanTopology(): Promise<NetworkTopology> {
  const [neighbors, ipconfig, labels] = await Promise.all([
    runPwshJson<any[]>(`Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -notlike '224.*' -and $_.IPAddress -notlike '239.*' } | Select-Object IPAddress,LinkLayerAddress,State,InterfaceAlias -First 150`),
    runPwshJson<any[]>(`Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway } | Select-Object InterfaceAlias,@{n='IPv4';e={$_.IPv4Address.IPAddress}},@{n='Gateway';e={$_.IPv4DefaultGateway.NextHop}} -First 5`),
    readDeviceLabels().catch(() => ({} as Record<string, any>)),
  ]);
  const neigh = Array.isArray(neighbors) ? neighbors : neighbors ? [neighbors] : [];
  const cfg = Array.isArray(ipconfig) ? ipconfig : ipconfig ? [ipconfig] : [];
  const localIp = cfg[0]?.IPv4;
  const gateway = cfg[0]?.Gateway;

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

  if (localIp && !nodes.find(n => n.ip === localIp)) {
    const selfId = `ip:${localIp}`;
    nodes.unshift({ id: selfId, ip: localIp, hostname: os.hostname(), type: 'self', status: 'online', note: 'This device', confidence: 'high', sources: ['local'], ...(labels[selfId] || {}) });
  }
  if (gateway && !nodes.find(n => n.ip === gateway)) {
    nodes.unshift({ id: `ip:${gateway}`, ip: gateway, type: 'router', status: 'online', note: 'Default gateway', confidence: 'medium', sources: ['gateway'], ...(labels[`ip:${gateway}`] || {}) });
  }

  nodes.sort((a, b) => {
    const pri = (n: TopologyNode) => n.type === 'self' ? 0 : n.type === 'router' ? 1 : n.type === 'virtual' ? 3 : 2;
    return pri(a) - pri(b) || ({ high: 0, medium: 1, low: 2 }[a.confidence] - { high: 0, medium: 1, low: 2 }[b.confidence]);
  });
  const unknown = nodes.filter(n => n.confidence === 'low' && n.type !== 'self').length;
  return { generatedAtMs: Date.now(), localIp, gateway, subnet: localIp ? localIp.replace(/\.\d+$/, '.0/24') : undefined, nodes, summary: `${nodes.length} node(s) discovered. ${unknown} still need manual identification/tagging.` };
}
