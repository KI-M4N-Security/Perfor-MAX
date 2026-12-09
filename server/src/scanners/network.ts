import si from 'systeminformation';
import { runPwshJson, runPwsh } from '../powershell.js';
import { scanNetworkMac } from './macos/network.js';

export interface WifiInfo {
  connected: boolean;
  ssid?: string;
  bssid?: string;
  radioType?: string;
  band?: '2.4GHz' | '5GHz' | '6GHz' | 'unknown';
  channel?: number;
  signalPercent?: number;
  rssiDbm?: number;
  noiseDbm?: number;
  rxMbps?: number;
  txMbps?: number;
  authentication?: string;
  recommendation?: string;
  bands?: WifiBandOption[];
  bestBand?: string;
  bandAdvice?: string;
  phymode?: string;
}

export interface NetworkScanResult {
  adapters: Array<{ name: string; type: string; status: string; ipv4?: string; speed?: string; mac?: string }>;
  defaultGateway?: string;
  dnsServers: string[];
  latencyMs: number | null;
  wifi?: WifiInfo;
  issues: string[];
  summary: string;
  localIp?: string;
  interfaceName?: string;
  platformNotes?: string[];
}

export interface WifiBandOption {
  ssid: string;
  bssid?: string;
  band: '2.4GHz'|'5GHz'|'6GHz'|'unknown';
  channel?: number;
  signalPercent?: number;
  rssiDbm?: number;
  phymode?: string;
}

export function parseNetshBands(text: string): WifiBandOption[] {
  const options: WifiBandOption[] = [];
  if (!text) return options;
  const blocks = text.split(/^(?=SSID\s+\d+\s*:)/mi);
  for (const block of blocks) {
    const ssid = block.match(/^SSID\s+\d+\s*:\s*(.+)$/mi)?.[1]?.trim();
    if (!ssid) continue;
    const bssidLines = block.split(/^(?=BSSID\s+\d+\s*:)/mi).slice(1);
    for (const b of bssidLines) {
      const bssid = b.match(/^BSSID\s+\d+\s*:\s*([0-9a-f:]+)/mi)?.[1]?.trim();
      const sig = b.match(/^\s*(?:Signal|Señal)\s*:\s*(\d+)%/mi)?.[1];
      const ch = b.match(/^\s*(?:Channel|Canal)\s*:\s*(\d+)/mi)?.[1];
      const channel = ch ? parseInt(ch, 10) : undefined;
      const band: WifiBandOption['band'] = channel ? (channel <= 14 ? '2.4GHz' : channel <= 177 ? '5GHz' : '6GHz') : 'unknown';
      options.push({ ssid, bssid, band, channel, signalPercent: sig ? parseInt(sig, 10) : undefined });
    }
  }
  return options;
}

function parseNetshWlan(text: string): WifiInfo {
  const get = (re: RegExp) => text.match(re)?.[1]?.trim();
  const ssid = get(/^\s*SSID\s*:\s*(.+)$/mi);
  const bssid = get(/^\s*BSSID\s*:\s*(.+)$/mi);
  const radioType = get(/^\s*(?:Radio type|Tipo de radio)\s*:\s*(.+)$/mi);
  const channelStr = get(/^\s*(?:Channel|Canal)\s*:\s*(\d+)/mi);
  const signalStr = get(/^\s*(?:Signal|Señal)\s*:\s*(\d+)/mi);
  const rxStr = get(/^\s*(?:Receive rate \(Mbps\)|Velocidad de recepción \(Mbps\))\s*:\s*([\d.]+)/mi);
  const txStr = get(/^\s*(?:Transmit rate \(Mbps\)|Velocidad de transmisión \(Mbps\))\s*:\s*([\d.]+)/mi);
  const auth = get(/^\s*(?:Authentication|Autenticación)\s*:\s*(.+)$/mi);
  const state = get(/^\s*(?:State|Estado)\s*:\s*(.+)$/mi);
  const channel = channelStr ? parseInt(channelStr, 10) : undefined;
  const signalPercent = signalStr ? parseInt(signalStr, 10) : undefined;
  const rxMbps = rxStr ? parseFloat(rxStr) : undefined;
  const txMbps = txStr ? parseFloat(txStr) : undefined;
  let band: WifiInfo['band'] = 'unknown';
  if (channel) band = channel <= 14 ? '2.4GHz' : channel <= 177 ? '5GHz' : '6GHz';
  const connected = /connected|conectado/i.test(state || '') || !!ssid;
  let recommendation: string | undefined;
  if (connected && band === '2.4GHz') recommendation = 'Connected on 2.4GHz. For best speed/latency near the router, prefer 5GHz (or 6GHz) when signal is strong; keep 2.4GHz for range/IoT.';
  else if (connected && band === '5GHz') recommendation = 'Connected on 5GHz — good balance of speed and latency. Use 6GHz only if available and signal is strong.';
  else if (connected && band === '6GHz') recommendation = 'Connected on 6GHz — best throughput/latency when in range.';
  return { connected, ssid, bssid, radioType, band, channel, signalPercent, rxMbps, txMbps, authentication: auth, recommendation };
}

export async function scanNetwork(): Promise<NetworkScanResult> {
  if (process.platform === 'darwin') return scanNetworkMac();
  const [netAdapters, gw, dnsRaw, latencyMs, wlanRaw] = await Promise.all([
    runPwshJson<any[]>('Get-NetAdapter -ErrorAction SilentlyContinue | Select-Object Name,Status,LinkSpeed,MacAddress,InterfaceDescription -First 20'),
    si.networkGatewayDefault().catch(() => ''),
    runPwshJson<any[]>('Get-DnsClientServerAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {$_.ServerAddresses} | Select-Object InterfaceAlias,ServerAddresses -First 10'),
    (async () => { const start = Date.now(); try { const c = new AbortController(); const t = setTimeout(() => c.abort(), 2500); await fetch('https://1.1.1.1/cdn-cgi/trace', { signal: c.signal, cache: 'no-store' }); clearTimeout(t); return Date.now() - start; } catch { return null; } })(),
    runPwsh('netsh wlan show interfaces').catch(() => ''),
  ]);

  let adapters = Array.isArray(netAdapters) ? netAdapters : netAdapters ? [netAdapters] : [];
  if (!adapters.length) {
    const ifaces = await si.networkInterfaces().catch(() => []);
    const arr = Array.isArray(ifaces) ? ifaces : [];
    adapters = arr.filter((i: any) => !i.internal).map((i: any) => ({ Name: i.iface, Status: i.operstate || 'unknown', LinkSpeed: i.speed ? `${i.speed} Mbps` : undefined, MacAddress: i.mac, InterfaceDescription: i.type }));
  }
  const mapped = adapters.slice(0, 15).map((a: any) => ({ name: String(a.Name), type: String(a.InterfaceDescription || 'adapter'), status: String(a.Status), speed: a.LinkSpeed, mac: a.MacAddress }));
  const dnsArr = Array.isArray(dnsRaw) ? dnsRaw : dnsRaw ? [dnsRaw] : [];
  const dnsServers = [...new Set(dnsArr.flatMap((d: any) => Array.isArray(d.ServerAddresses) ? d.ServerAddresses : []).filter(Boolean))].slice(0, 8) as string[];
  const wifi = wlanRaw ? parseNetshWlan(wlanRaw) : undefined;
  if (wifi?.connected && wifi.ssid) {
    try {
      const bandRaw = await runPwsh('netsh wlan show networks mode=bssid', 8000);
      const allBands = parseNetshBands(bandRaw);
      const current: WifiBandOption = {
        ssid: wifi.ssid, bssid: wifi.bssid, band: wifi.band || 'unknown',
        channel: wifi.channel, signalPercent: wifi.signalPercent,
      };
      const sameSsid = [current, ...allBands.filter(b => b.ssid === wifi.ssid)]
        .sort((a, b) => (b.signalPercent || 0) - (a.signalPercent || 0))
        .slice(0, 8);
      wifi.bands = sameSsid;
      const bestOverall = sameSsid[0];
      const bestFast = sameSsid
        .filter(b => b.band === '5GHz' || b.band === '6GHz')
        .sort((a, b) => (b.signalPercent || 0) - (a.signalPercent || 0))[0];
      const fastIsViable = bestFast && (bestFast.signalPercent || 0) >= Math.max(35, (bestOverall?.signalPercent || 0) - 20);
      const best = fastIsViable ? bestFast : bestOverall;
      if (best) {
        wifi.bestBand = best.band;
        if (best.band !== wifi.band) wifi.bandAdvice = `Your router broadcasts "${wifi.ssid}" on ${best.band} (ch ${best.channel ?? '?'}, ${best.signalPercent ?? '?'}% signal). Connecting to that band should improve throughput/latency.`;
        else wifi.bandAdvice = `You are on the best detected band (${wifi.band}) for "${wifi.ssid}".`;
      }
    } catch {}
  }

  const issues: string[] = [];
  const bad = mapped.filter(a => /down|disconnected|error|disabled/i.test(a.status));
  if (bad.length) issues.push(`${bad.length} adapter(s) down/disabled.`);
  if (latencyMs === null) issues.push('Internet probe failed.');
  else if (latencyMs > 200) issues.push(`High latency ${latencyMs}ms.`);
  if (wifi?.connected && wifi.band === '2.4GHz' && (wifi.signalPercent || 0) > 60) issues.push('On 2.4GHz with good signal; 5GHz may give better speed/latency.');
  return {
    adapters: mapped,
    defaultGateway: gw || undefined,
    dnsServers,
    latencyMs,
    wifi,
    issues,
    summary: issues.length ? issues.join(' ') : `Network healthy${latencyMs ? ` (${latencyMs}ms)` : ''}.`,
  };
}
