import si from 'systeminformation';
import { run, runJson } from '../../shell.js';
import { clamp } from '../../utils.js';
import type { NetworkScanResult, WifiBandOption, WifiInfo } from '../network.js';

interface ParsedChannel { channel?: number; band: WifiInfo['band']; widthMhz?: number }

function parseChannel(text?: string): ParsedChannel {
  if (!text) return { band: 'unknown' };
  const channel = Number(text.match(/(\d+)/)?.[1]) || undefined;
  const widthMhz = Number(text.match(/(\d+)\s*MHz/i)?.[1]) || undefined;
  let band: WifiInfo['band'] = 'unknown';
  if (/6\s*GHz|6E/i.test(text)) band = '6GHz';
  else if (/5\s*GHz/i.test(text)) band = '5GHz';
  else if (/2(\.4)?\s*GHz/i.test(text)) band = '2.4GHz';
  else if (channel) band = channel <= 14 ? '2.4GHz' : channel <= 177 ? '5GHz' : '6GHz';
  return { channel, band, widthMhz };
}

function parseSignal(text?: string): { rssiDbm?: number; noiseDbm?: number; signalPercent?: number } {
  if (!text) return {};
  const rssi = Number(text.match(/(-?\d+)\s*dBm/i)?.[1]);
  const noise = text.match(/\/\s*(-?\d+)\s*dBm/i)?.[1];
  const rssiDbm = Number.isFinite(rssi) ? rssi : undefined;
  return {
    rssiDbm,
    noiseDbm: noise ? Number(noise) : undefined,
    signalPercent: rssiDbm != null ? clamp(Math.round(2 * (rssiDbm + 100)), 0, 100) : undefined,
  };
}

function bandFromString(text?: string): WifiInfo['band'] {
  return parseChannel(text).band;
}

function cleanSecurity(value?: string) {
  return value ? value.replace(/^spairport_security_mode_/, '').replace(/_/g, ' ').toUpperCase() : undefined;
}

function cleanPhy(value?: string) {
  return value ? value.replace(/^spairport_phymode_/, '').replace(/_/g, ' ') : undefined;
}

function fromProfilerNetwork(net: any): WifiBandOption {
  const ch = parseChannel(net?.spairport_network_channel);
  const sig = parseSignal(net?.spairport_signal_noise);
  return {
    ssid: String(net?._name || ''),
    bssid: net?.spairport_network_bssid ? String(net.spairport_network_bssid) : undefined,
    band: ch.band ?? 'unknown',
    channel: ch.channel,
    signalPercent: sig.signalPercent,
    rssiDbm: sig.rssiDbm,
    phymode: cleanPhy(net?.spairport_network_phymode),
  };
}

async function readWifi(prefetched?: any): Promise<WifiInfo | undefined> {
  const profiler = prefetched ?? await runJson<any>('system_profiler', ['SPAirPortDataType', '-json'], 16000);
  const interfaces: any[] = profiler?.SPAirPortDataType?.[0]?.spairport_airport_interfaces || [];
  const active = interfaces.find(i => i?.spairport_airport_current_network_information);
  const current = active?.spairport_airport_current_network_information;

  let airport: Record<string, string> = {};
  if (!current) {
    const legacy = await run('airport', ['-I'], 6000);
    const alt = legacy.ok ? legacy : await run('/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport', ['-I'], 6000);
    if (alt.ok) {
      for (const line of alt.stdout.split(/\r?\n/)) {
        const m = line.match(/^\s*([^:]+):\s*(.+)$/);
        if (m?.[1]) airport[m[1].trim()] = m[2].trim();
      }
    }
  }

  if (!current && !airport.SSID) return undefined;

  const ssid = String(current?._name || airport.SSID || '');
  const ch = parseChannel(current?.spairport_network_channel || airport.channel);
  const sig = parseSignal(current?.spairport_signal_noise);
  const legacyRssi = Number(airport.agrCtlRSSI);
  const legacyNoise = Number(airport.agrCtlNoise);
  const rssiDbm = sig.rssiDbm ?? (Number.isFinite(legacyRssi) ? legacyRssi : undefined);
  const noiseDbm = sig.noiseDbm ?? (Number.isFinite(legacyNoise) ? legacyNoise : undefined);
  const signalPercent = sig.signalPercent ?? (rssiDbm != null ? clamp(Math.round(2 * (rssiDbm + 100)), 0, 100) : undefined);
  const rate = Number(current?.spairport_network_rate || airport.lastTxRate || 0) || undefined;

  const nearby: WifiBandOption[] = [];
  for (const net of active?.spairport_airport_other_local_wireless_networks || []) {
    const item = fromProfilerNetwork(net);
    if (item.ssid) nearby.push(item);
  }
  const currentOption: WifiBandOption = {
    ssid,
    bssid: current?.spairport_network_bssid ? String(current.spairport_network_bssid) : airport.BSSID,
    band: ch.band ?? 'unknown',
    channel: ch.channel,
    signalPercent,
    rssiDbm,
    phymode: cleanPhy(current?.spairport_network_phymode),
  };
  const sameSsid = [currentOption, ...nearby.filter(n => n.ssid === ssid)]
    .sort((a, b) => (b.signalPercent ?? 0) - (a.signalPercent ?? 0))
    .slice(0, 8);

  const bestOverall = sameSsid[0];
  const bestFast = sameSsid
    .filter(b => b.band === '5GHz' || b.band === '6GHz')
    .sort((a, b) => (b.signalPercent ?? 0) - (a.signalPercent ?? 0))[0];
  const fastIsViable = bestFast && (bestFast.signalPercent ?? 0) >= Math.max(35, (bestOverall?.signalPercent ?? 0) - 20);

  let bestBand: string | undefined;
  let bandAdvice: string | undefined;
  if (sameSsid.length > 1) {
    const best = fastIsViable ? bestFast : bestOverall;
    bestBand = best?.band;
    if (best && best.band !== ch.band) {
      bandAdvice = `Your router broadcasts "${ssid}" on ${best.band} (ch ${best.channel ?? '?'}, ${best.signalPercent ?? '?'}% signal). Connecting to that band should improve throughput/latency.`;
    } else if (best) {
      bandAdvice = `You are on the best detected band (${best.band}) for "${ssid}".`;
    }
  } else if (bestFast && ch.band === '2.4GHz' && (bestFast.signalPercent ?? 0) >= 50) {
    bestBand = bestFast.band;
    bandAdvice = `A ${bestFast.band} option was detected for "${ssid}" (${bestFast.signalPercent ?? '?'}% signal). Prefer it when in range.`;
  }

  let recommendation: string | undefined;
  if (ch.band === '2.4GHz') recommendation = 'Connected on 2.4GHz. For best speed/latency near the router, prefer 5GHz (or 6GHz) when signal is strong; keep 2.4GHz for range/IoT.';
  else if (ch.band === '5GHz') recommendation = 'Connected on 5GHz — good balance of speed and latency. Use 6GHz only if available and signal is strong.';
  else if (ch.band === '6GHz') recommendation = 'Connected on 6GHz — best throughput/latency when in range.';

  return {
    connected: true,
    ssid,
    bssid: currentOption.bssid,
    radioType: cleanPhy(current?.spairport_network_phymode) || (airport['802.11 auth'] ? `802.11 ${airport['802.11 auth']}` : undefined),
    band: ch.band,
    channel: ch.channel,
    signalPercent,
    rssiDbm,
    noiseDbm,
    rxMbps: rate,
    txMbps: rate,
    authentication: cleanSecurity(current?.spairport_security_mode),
    recommendation,
    bands: sameSsid,
    bestBand,
    bandAdvice,
    phymode: cleanPhy(current?.spairport_network_phymode),
  };
}

function parseHardwarePorts(text: string): Map<string, string> {
  const map = new Map<string, string>();
  let port: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const p = line.match(/^Hardware Port:\s*(.+)$/i);
    if (p) port = p[1].trim();
    const d = line.match(/^Device:\s*(\S+)$/i);
    if (d && port) map.set(d[1].trim(), port);
  }
  return map;
}

function parseIfconfig(text: string): Map<string, { ip4?: string; status?: string; media?: string }> {
  const map = new Map<string, { ip4?: string; status?: string; media?: string }>();
  let current: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const head = line.match(/^([a-z0-9]+):\s+flags=/i);
    if (head) { current = head[1]; map.set(current, {}); continue; }
    if (!current) continue;
    const entry = map.get(current)!;
    const inet = line.match(/^\s+inet\s+(\d+\.\d+\.\d+\.\d+)/);
    if (inet) entry.ip4 = inet[1];
    const status = line.match(/^\s+status:\s*(\S+)/i);
    if (status) entry.status = status[1];
    const media = line.match(/^\s+media:\s*(.+)$/i);
    if (media) entry.media = media[1].trim();
  }
  return map;
}

export async function scanNetworkMac(): Promise<NetworkScanResult> {
  const profiler = await runJson<any>('system_profiler', ['SPAirPortDataType', '-json'], 16000).catch(() => null);
  const activeIface = profiler?.SPAirPortDataType?.[0]?.spairport_airport_interfaces?.find(
    (i: any) => i?.spairport_airport_current_network_information,
  )?._name;

  const [route, portsRaw, ifconfigRaw, scutil, netIf, wlanRaw] = await Promise.all([
    run('route', ['-n', 'get', 'default'], 6000),
    run('networksetup', ['-listallhardwareports'], 6000),
    run('ifconfig', [], 8000),
    run('scutil', ['--dns'], 8000),
    si.networkInterfaces().catch(() => []),
    readWifi(profiler).catch(() => undefined),
  ]);

  const gateway = route.stdout.match(/^\s*gateway:\s*(\S+)/im)?.[1];
  const defaultIface = route.stdout.match(/^\s*interface:\s*(\S+)/im)?.[1];
  const ports = parseHardwarePorts(portsRaw.stdout);
  const ifaces = parseIfconfig(ifconfigRaw.stdout);
  const netArr = Array.isArray(netIf) ? netIf : [];

  const mapped = netArr
    .filter((n: any) => !n.internal && /^(en|eth|wl)/i.test(String(n.iface)))
    .slice(0, 15)
    .map((n: any) => {
      const info = ifaces.get(String(n.iface));
      const up = info?.status ? info.status === 'active' : /up/i.test(String(n.operstate || ''));
      return {
        name: ports.get(String(n.iface)) || String(n.ifaceName || n.iface),
        type: ports.get(String(n.iface)) ? `macOS ${ports.get(String(n.iface))}` : String(n.type || 'adapter'),
        status: up ? 'Up' : info?.status || String(n.operstate || 'Unknown'),
        ipv4: info?.ip4 || n.ip4,
        speed: n.speed && n.speed > 0 ? `${n.speed} Mbps` : info?.media,
        mac: n.mac,
      };
    });

  const dnsServers = [...new Set(
    scutil.stdout
      .split(/\r?\n/)
      .map(line => line.match(/nameserver\[\d+\]\s*:\s*(\S+)/)?.[1])
      .filter((x): x is string => !!x),
  )].slice(0, 8);

  const localIp = defaultIface ? await run('ipconfig', ['getifaddr', defaultIface], 4000).then(r => r.stdout || undefined) : undefined;
  const latencyMs = await (async () => {
    const start = Date.now();
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 2500);
      await fetch('https://1.1.1.1/cdn-cgi/trace', { signal: c.signal, cache: 'no-store' });
      clearTimeout(t);
      return Date.now() - start;
    } catch { return null; }
  })();

  const wifi = wlanRaw;
  const issues: string[] = [];
  const bad = mapped.filter(a => /down|inactive/i.test(a.status));
  if (bad.length) issues.push(`${bad.length} adapter(s) down/inactive.`);
  if (latencyMs === null) issues.push('Internet probe failed.');
  else if (latencyMs > 200) issues.push(`High latency ${latencyMs}ms.`);
  if (wifi?.connected && wifi.band === '2.4GHz' && (wifi.signalPercent || 0) > 60) {
    issues.push('On 2.4GHz with good signal; 5GHz/6GHz may give better speed/latency.');
  }
  if (wifi?.bandAdvice) issues.push(wifi.bandAdvice);

  return {
    adapters: mapped,
    defaultGateway: gateway,
    dnsServers,
    latencyMs,
    wifi,
    issues,
    summary: issues.length
      ? issues.join(' ')
      : `Network healthy${latencyMs ? ` (${latencyMs}ms)` : ''}${activeIface ? ` on ${activeIface}` : ''}.`,
    localIp,
    interfaceName: defaultIface,
    platformNotes: ['Wi-Fi details from system_profiler; band switching is guided (macOS has no safe silent API).'],
  };
}
