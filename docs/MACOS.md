# Perfor-MAX on macOS

This POC is Windows-first but now ships a **native macOS scanner path** with the same
contracts, scoring and UI. The OS switcher in the dashboard lets you inspect the
Windows, macOS and Linux profiles. Live telemetry and scans always use the machine
the server is running on; the other profiles are read-only preparation guides.

## Requirements

- macOS 12 Monterey or newer (13+ recommended).
- Node.js **20+**, ideally native **arm64** on Apple Silicon (Node 22 LTS recommended).
- Xcode Command Line Tools are optional; some Developer cache targets only appear if
  Xcode/Simulator are installed.

Check you are running native Node (not Rosetta):

```bash
uname -m            # arm64 on Apple Silicon, x86_64 on Intel
node -p process.arch # should print arm64 on Apple Silicon
```

If `process.arch` prints `x64` on an arm64 Mac, you are under Rosetta. Install a
native Node (`brew install node`, or `nvm install 22 && nvm use 22`) for best
performance and battery life.

## One-command install

From the repository root:

```bash
chmod +x scripts/macos/*.sh scripts/macos/*.command
./scripts/macos/install.sh
```

The installer verifies Node, warns about Rosetta, and installs server + web
dependencies.

## Run

```bash
./scripts/macos/start.command   # double-clickable from Finder
# or
./scripts/macos/start.sh        # from Terminal
# or
npm run dev                     # from the repo root
```

Open <http://localhost:5173>. The API listens on <http://localhost:8787>.

> If macOS Gatekeeper blocks the `.command` file, right-click it → **Open**, or run
> `chmod +x` again followed by `./scripts/macos/start.sh`.

## Permissions that improve coverage

Scanning works as a normal user. Some data needs extra access:

| Goal | Action |
| --- | --- |
| Full cache/log visibility | System Settings → Privacy & Security → **Full Disk Access** → add Terminal/iTerm |
| Chrome/Safari cache sizes | Same Full Disk Access usually enough |
| Disable Low Power Mode | `sudo pmset -a lowpowermode 0` (the app tries without sudo and reports the command if blocked) |
| Flush DNS | `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder` |
| Approve system extensions | System Settings → General → Login Items & Extensions (or Privacy & Security) |

Run the server with `sudo` **only** if you deliberately want the admin actions to
succeed. Normal scanning never requires root.

## What is scanned on macOS

| Windows tool | macOS equivalent | Used for |
| --- | --- | --- |
| PowerShell + CIM | `system_profiler`, `sysctl`, `sw_vers`, `ioreg` | Hardware, CPU/GPU, Wi-Fi, USB, battery |
| `powercfg` | `pmset`, `ioreg AppleSmartBattery` | Power source, Low Power Mode, thermal limits, battery health |
| `Get-Service` | `launchctl list`, `launchctl print-disabled` | User agents, loaded/running/disabled counts |
| Startup registry | `launchctl` + `plutil` on `~/Library/LaunchAgents` | Reversible per-user startup toggles |
| `Get-PnpDevice` | `systemextensionsctl list`, `kmutil showloaded`, `system_profiler SPUSBDataType` | System extensions, kexts, USB devices |
| `netsh wlan` | `system_profiler SPAirPortDataType` (+ `airport` fallback) | SSID, channel, band, RSSI, nearby BSSIDs |
| `Get-NetNeighbor` / `nbtstat` | `route`, `arp -an`, `dscacheutil`, mDNS | Gateway and LAN topology |
| `ipconfig /flushdns` | `dscacheutil -flushcache` + `killall -HUP mDNSResponder` | DNS cache flush |
| Temp cleanup | `~/Library/Caches`, `~/Library/Logs`, `/tmp`, `/private/var/tmp` | Reclaimable cache/log space |
| Developer cleanup | `Xcode/DerivedData`, `CoreSimulator/Caches`, `iOS DeviceSupport` | Large, safely rebuildable developer caches |

### Startup toggling

Only **user LaunchAgents** (`~/Library/LaunchAgents`) are toggled, via:

```bash
launchctl disable gui/$UID/<label>
launchctl enable  gui/$UID/<label>
```

System LaunchAgents and LaunchDaemons are shown **read-only** because they require
admin and are riskier. Modern macOS Login Items (BTM) are partially opaque to
scripts, so this POC focuses on LaunchAgents, which are reversible and auditable.

### Network topology and deep scan

The normal scan reads the ARP cache. **Deep Scan** first sends one ping to every
address in the local `/24` (bounded, 32 concurrent, ~400 ms timeout) to populate the
cache, then reads ARP. It is opt-in because it is slower and touches many hosts.

### Wi-Fi band guidance

macOS does not expose a safe public API to silently force a band. Perfor-MAX reads
the current channel/RSSI and nearby BSSIDs for the same SSID, then recommends the
best viable band (5 GHz/6 GHz near the router, 2.4 GHz for range/IoT). Band
switching remains a guided manual action.

## Performance tuning checklist (macOS)

1. **Disable Low Power Mode on AC** — the biggest single responsiveness win.
2. **Trim Login Items / user LaunchAgents** from the Startup panel.
3. **Keep ≥15% disk free**; avoid running heavy builds from external/network volumes.
4. **Prefer 5 GHz/6 GHz near the router**; use 2.4 GHz for range and IoT.
5. **Watch thermals** with `pmset -g therm`; keep vents clear, avoid closed-lid loads.
6. **Use native arm64 apps**; Rosetta/Intel builds run hotter and slower.
7. Optional: exclude this repo from Spotlight and Time Machine if local I/O is noisy.

Useful manual commands:

```bash
pmset -g                 # active power settings
pmset -g therm           # CPU speed/scheduler limits
pmset -g batt            # power source and charge
memory_pressure -Q       # memory pressure percentage
sysctl vm.swapusage      # swap used/total
ioreg -rn AppleSmartBattery | grep -E 'CycleCount|Condition|MaxCapacity'
system_profiler SPAirPortDataType | less   # Wi-Fi detail
```

## Troubleshooting

- **Dashboard shows no Wi-Fi block** — expected on Ethernet-only Macs, or Wi-Fi is
  off. The rest of the scan still works.
- **Some tools show "not found"** — older macOS removed `airport`; Perfor-MAX falls
  back to `system_profiler`. Kext/system-extension reporting also varies by version.
- **Cleanup shows 0 bytes** — Full Disk Access is probably missing for your terminal.
- **Admin action says "requires admin"** — run the exact command in the message; the
  POC never silently escalates.
- **Port already in use** — stop the other process or run `PORT=8788 npm --prefix server run dev`.

## Verification checklist on a real Mac

1. `./scripts/macos/install.sh` completes without errors.
2. `npm run dev`, open the dashboard, confirm the header says **macOS native**.
3. Run **Health Scan**; the macOS Deep Insights panel should show model, chip, macOS
   version, memory pressure, thermal and battery data (if a battery exists).
4. Run **Scan Network Map**, then **Deep Scan**, and confirm nodes appear.
5. Toggle a user LaunchAgent from the Startup panel and confirm it flips.
6. Preview cleanup, confirm paths are macOS paths, apply only if comfortable.
