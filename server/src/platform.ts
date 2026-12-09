import os from 'node:os';
import { detectElevated, whichMany } from './shell.js';
import type { CapabilityMatrix, OsFamily, PlatformProfile } from './types.js';

export function osFamily(): OsFamily {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'macos';
  return 'linux';
}

const TOOL_PURPOSE: Record<string, string> = {
  node: 'Runtime for the local API and scan engines.',
  powershell: 'CIM/WMI inventory, services, devices, startup and network queries.',
  powercfg: 'Read/switch Windows power plans and inspect sleep behaviour.',
  netsh: 'Wi-Fi link details and nearby 2.4/5/6GHz BSSID scan.',
  nbtstat: 'NetBIOS name resolution for LAN devices.',
  arp: 'Neighbour cache used to build the topology map.',
  system_profiler: 'Hardware, display, USB, power and Wi-Fi inventory.',
  pmset: 'Power source, Low Power Mode, sleep and thermal throttling.',
  launchctl: 'LaunchAgents/LaunchDaemons and service state.',
  plutil: 'Parse LaunchAgent plists safely as JSON.',
  networksetup: 'Network service, DNS and interface configuration.',
  airport: 'Legacy Wi-Fi link details (fallback on older macOS).',
  wdutil: 'Detailed Wi-Fi diagnostics on modern macOS.',
  route: 'Default gateway and interface discovery.',
  'dns-sd': 'Bonjour/mDNS device discovery (optional).',
  mdutil: 'Spotlight indexing state.',
  memory_pressure: 'macOS memory pressure percentage.',
  sysctl: 'Kernel/hardware facts and swap usage.',
  ioreg: 'Battery health, cycle count and hardware registry.',
  sw_vers: 'macOS product version and build.',
  csrutil: 'System Integrity Protection status.',
  spctl: 'Gatekeeper assessment status.',
  systemctl: 'Linux services.',
  ip: 'Linux interfaces, routes and neighbours.',
  ss: 'Linux socket/service visibility.',
  nmcli: 'Linux NetworkManager Wi-Fi details.',
};

function toolsFor(family: OsFamily): string[] {
  if (family === 'windows') return ['node', 'powershell', 'powercfg', 'netsh', 'nbtstat', 'arp'];
  if (family === 'macos') {
    return [
      'node', 'system_profiler', 'pmset', 'launchctl', 'plutil', 'networksetup', 'airport', 'wdutil',
      'arp', 'route', 'dns-sd', 'mdutil', 'memory_pressure', 'sysctl', 'ioreg', 'sw_vers', 'csrutil', 'spctl',
    ];
  }
  return ['node', 'systemctl', 'ip', 'ss', 'arp', 'nmcli'];
}

const WINDOWS_PROFILE: PlatformProfile = {
  id: 'windows',
  label: 'Windows',
  tagline: 'Deep CIM/PowerShell scanning with reversible HKCU startup toggles.',
  tools: [
    { name: 'PowerShell + CIM', command: 'Get-CimInstance Win32_*', purpose: 'Inventory, services, devices, startup and network state.' },
    { name: 'powercfg', command: 'powercfg /getactivescheme', purpose: 'Detect and switch High/Ultimate Performance plans.' },
    { name: 'netsh wlan', command: 'netsh wlan show networks mode=bssid', purpose: 'Read 2.4/5/6GHz BSSIDs and recommend the best band.' },
    { name: 'Get-NetNeighbor', command: 'Get-NetNeighbor -AddressFamily IPv4', purpose: 'Build the LAN topology map from the neighbour cache.' },
    { name: 'Get-PnpDevice', command: 'Get-PnpDevice -Status Error,Degraded,Unknown', purpose: 'Flag devices with driver/config errors by impact.' },
    { name: 'HKCU Run', command: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', purpose: 'Reversibly disable per-user startup entries.' },
    { name: 'nbtstat', command: 'nbtstat -A <ip>', purpose: 'Recover NetBIOS hostnames for stubborn LAN devices.' },
  ],
  setup: [
    'Install Node.js 20+ (Node 22 LTS recommended).',
    'Run .\\start-poc.ps1 or `npm run dev:server` + `npm run dev:web`.',
    'Allow Node through Windows Firewall if you want to test from a phone on the same LAN.',
    'Run the terminal as Administrator only when you need system-level actions; the POC degrades gracefully without it.',
  ],
  tuning: [
    'Use High/Ultimate Performance while plugged in (the app can switch it for you).',
    'Trim startup load: disable non-essential HKCU Run entries from the Startup panel.',
    'Update GPU, Wi-Fi and storage drivers from the OEM, not generic updaters.',
    'Prefer 5GHz/6GHz when close to the router; keep 2.4GHz for range and IoT.',
    'Keep at least 10–15% of the system disk free and confirm TRIM is enabled on SSDs.',
  ],
  limitations: [
    'POC startup toggling is limited to HKCU Run entries (reversible).',
    'HKLM services, registry-wide edits and driver installs are intentionally deferred.',
    'Administrator-only actions report a clear message instead of silently failing.',
  ],
};

const MACOS_PROFILE: PlatformProfile = {
  id: 'macos',
  label: 'macOS',
  tagline: 'Native Apple Silicon/Intel scanning via launchd, pmset, system_profiler and ARP.',
  tools: [
    { name: 'system_profiler', command: 'system_profiler SPAirPortDataType -json', purpose: 'Wi-Fi link, nearby networks, hardware, displays and USB devices.' },
    { name: 'pmset', command: 'pmset -g / pmset -g therm', purpose: 'Power source, Low Power Mode, sleep and thermal throttling.' },
    { name: 'launchctl', command: 'launchctl list / print-disabled', purpose: 'User agents, service health and reversible startup toggles.' },
    { name: 'plutil', command: 'plutil -convert json -o - <plist>', purpose: 'Safely parse LaunchAgent/LaunchDaemon definitions.' },
    { name: 'route + arp', command: 'route -n get default && arp -an', purpose: 'Gateway, interface and LAN topology discovery.' },
    { name: 'systemextensionsctl', command: 'systemextensionsctl list', purpose: 'Detect third-party system extensions awaiting approval.' },
    { name: 'kmutil', command: 'kmutil showloaded --list-only', purpose: 'List loaded kernel extensions and flag third-party kexts.' },
    { name: 'mdutil + memory_pressure', command: 'mdutil -s / ; memory_pressure -Q', purpose: 'Spotlight indexing and real memory pressure.' },
    { name: 'sysctl + ioreg', command: 'sysctl vm.swapusage ; ioreg -rn AppleSmartBattery', purpose: 'Swap pressure, battery health and cycle count.' },
  ],
  setup: [
    'Install Node.js 20+ natively for your architecture. Homebrew: `brew install node`; or use nvm. Confirm `node -p process.arch` prints `arm64` on Apple Silicon (not `x64` under Rosetta).',
    'Clone the repo, then run `chmod +x scripts/macos/*.sh scripts/macos/*.command` once.',
    'Run `./scripts/macos/install.sh` to install server and web dependencies.',
    'Start with `./scripts/macos/start.command` (double-clickable) or `npm run dev`.',
    'Grant Full Disk Access to Terminal/iTerm in System Settings → Privacy & Security → Full Disk Access for complete cache and launchd visibility. The app degrades gracefully without it.',
    'Allow incoming connections for Node in System Settings → Network → Firewall if you want to test from a phone.',
    'Some pmset/DNS actions need admin. Run the server with `sudo` only when you intentionally want those actions; ordinary scanning needs no root.',
  ],
  tuning: [
    'Disable Low Power Mode while plugged in (System Settings → Battery, or `sudo pmset -a lowpowermode 0`).',
    'Reduce Login Items and user LaunchAgents from the Startup panel; the app uses `launchctl disable/enable` and is reversible.',
    'Keep at least 15% disk free; avoid running the project from a slow network/external volume.',
    'Prefer 5GHz/6GHz when near the router. 6GHz needs a Wi-Fi 6E/7 router and Mac.',
    'Watch thermal throttling with `pmset -g therm`; keep vents clear and avoid stacked closed-lid workloads.',
    'Use native arm64 builds of Node and apps. Intel/Rosetta apps cost battery and heat on Apple Silicon.',
    'Optional: if heavy local I/O is noisy, exclude the project folder from Spotlight and Time Machine.',
  ],
  limitations: [
    'Wi-Fi band switching is guided, not automatic: macOS does not expose a safe public API for silent band steering.',
    'pmset and DNS cache actions may require admin; the app reports exact commands when blocked.',
    'Modern Login Items (BTM) are partially opaque; the POC focuses on LaunchAgents, which are reversible and auditable.',
    'Kernel/system extension reporting varies across macOS versions; unsupported tools are marked unavailable.',
  ],
};

const LINUX_PROFILE: PlatformProfile = {
  id: 'linux',
  label: 'Linux',
  tagline: 'Best-effort parity using iproute2, systemd and NetworkManager.',
  tools: [
    { name: 'iproute2', command: 'ip addr / ip route / ip neigh', purpose: 'Interfaces, routes and neighbour discovery.' },
    { name: 'systemd', command: 'systemctl list-units', purpose: 'Service health.' },
    { name: 'NetworkManager', command: 'nmcli device wifi list', purpose: 'Wi-Fi networks and bands.' },
  ],
  setup: [
    'Install Node.js 20+ from your distro or NodeSource.',
    'Run `npm run install:all`, then `npm run dev:server` and `npm run dev:web`.',
    'Use `sudo` only for system-level actions; scanning works as a normal user.',
  ],
  tuning: [
    'Use the performance CPU governor on AC power if supported.',
    'Trim systemd services and autostart entries you do not need.',
    'Prefer 5GHz/6GHz when close to the router.',
  ],
  limitations: [
    'Linux support is best-effort in the POC; no reversible startup toggles yet.',
    'Wi-Fi band reporting depends on NetworkManager and driver support.',
  ],
};

export function platformProfiles(): PlatformProfile[] {
  return [WINDOWS_PROFILE, MACOS_PROFILE, LINUX_PROFILE];
}

function supportsFor(family: OsFamily): CapabilityMatrix['supports'] {
  if (family === 'windows') {
    return {
      cleanup: true, startupRead: true, startupToggle: true, powerPlan: true, dnsFlush: true,
      wifiBandScan: true, topology: true, deepTopology: true, driverScan: true, services: true, keepAwake: true,
    };
  }
  if (family === 'macos') {
    return {
      cleanup: true, startupRead: true, startupToggle: true, powerPlan: true, dnsFlush: true,
      wifiBandScan: true, topology: true, deepTopology: true, driverScan: true, services: true, keepAwake: true,
    };
  }
  return {
    cleanup: true, startupRead: true, startupToggle: false, powerPlan: false, dnsFlush: true,
    wifiBandScan: true, topology: true, deepTopology: true, driverScan: false, services: true, keepAwake: false,
  };
}

export async function getCapabilities(): Promise<CapabilityMatrix> {
  const family = osFamily();
  const names = toolsFor(family);
  const [available, elevated] = await Promise.all([whichMany(names), detectElevated()]);
  return {
    schemaVersion: 1,
    os: os.type(),
    platform: process.platform,
    family,
    nativeFamily: family,
    release: os.release(),
    arch: os.arch(),
    hostname: os.hostname(),
    isElevated: elevated,
    canCleanupTemp: true,
    canReadStartup: true,
    canExportReport: true,
    mode: 'web-poc',
    tools: names.map((name) => ({ name, available: !!available[name], purpose: TOOL_PURPOSE[name] || 'Platform utility.' })),
    supports: supportsFor(family),
    profiles: platformProfiles(),
    notes: family === 'macos'
      ? ['Some pmset/DNS actions may need admin; scanning never requires root.', 'Grant Full Disk Access to your terminal for complete visibility.']
      : family === 'windows'
        ? ['Startup toggles are limited to HKCU Run and are reversible.', 'Run as Administrator only for system-level actions.']
        : ['Linux support is best-effort in this POC.'],
  };
}
