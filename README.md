# Perfor-MAX — Unified Performance Utility (POC)

A striking, local-first **PC / Mac Health & Performance POC**: fast health scan,
explainable score, live telemetry, safe cleanup preview/apply, LAN topology, Wi-Fi
band intelligence and OS-specific tuning.

> **POC mode:** Web-runnable today (Node/TS backend + React frontend). Contracts are
> designed to migrate into the planned **Tauri 2 + Rust** desktop core. No cloud, no
> accounts, no telemetry leaves the machine.

## Platform support

| Capability | Windows | macOS | Linux |
| --- | :---: | :---: | :---: |
| Live telemetry | ✅ | ✅ | ✅ |
| Health scan & scoring | ✅ | ✅ | ✅ |
| Safe cleanup | ✅ | ✅ (incl. Xcode caches) | ✅ |
| Startup read | ✅ | ✅ | ✅ |
| Startup toggle | ✅ (HKCU Run) | ✅ (user LaunchAgents) | — |
| Power tuning | ✅ (power plan) | ✅ (Low Power Mode) | — |
| Extensions/drivers | ✅ (PnP) | ✅ (system extensions, kexts, USB) | — |
| Wi-Fi band scan | ✅ | ✅ | ✅ (NetworkManager) |
| LAN topology + deep sweep | ✅ | ✅ | ✅ |
| DNS flush | ✅ | ✅ | ✅ |
| Keep awake | ✅ | ✅ (`caffeinate`) | — |

The dashboard has an **OS switcher**. It shows the native OS with live data and lets
you preview the other operating-system profiles (setup, toolchain, tuning, limits)
read-only. It cannot remote-control another machine.

## What works today

- **Live telemetry**: CPU, memory, disk I/O, network throughput, process count (2s polling).
- **Health scan**: explainable 0–100 score with weighted subscores and evidence-backed findings.
- **Safe cleanup**: preview reclaimable temp/cache targets, explicit apply, path-allowlisted deletion.
- **Startup management**: reversible toggles for Windows HKCU Run / macOS user LaunchAgents.
- **Network topology**: gateway/self/device map from the local neighbour table, plus opt-in deep `/24` sweep.
- **Wi-Fi intelligence**: band, channel, RSSI and best-band recommendation.
- **macOS deep insights**: memory pressure, swap, thermal limits, battery health, SIP/Gatekeeper/FileVault.
- **Scan history**: in-memory POC history for the current server session.
- **Glassmorphic dashboard**: React 19 + Tailwind 4 + uPlot.

## Architecture (POC)

```text
performance/
  server/
    src/
      index.ts            # Express API
      platform.ts         # OS detection, capabilities, profiles, tool availability
      shell.ts            # Cross-platform command runner (PowerShell / sh)
      telemetry.ts        # Live system metrics
      health.ts           # Scan + scoring + findings
      cleanup.ts          # Preview/apply with allowlisted roots
      actions.ts          # Power, DNS, keep-awake, startup toggles
      scanners/
        *.ts              # Shared contract + Windows implementations
        macos/            # macOS implementations (startup, power, network, ...)
        topology-utils.ts # Shared OUI/DNS/ping-sweep topology helpers
  web/                    # React 19 + Vite + Tailwind 4 + Zustand + uPlot
    src/components/PlatformPanel.tsx
  shared/types.ts         # Shared contracts (future Tauri IPC alignment)
  scripts/macos/          # One-command macOS install + launch
  docs/MACOS.md           # macOS deep-dive guide
```

## Run on Windows

Prereqs: Node.js 20+ (Node 22 LTS recommended).

```powershell
# from the repo root
npm run install:all
npm run dev
```

Or double-click/run `start-poc.ps1`. Open <http://localhost:5173>.

## Run on macOS

```bash
chmod +x scripts/macos/*.sh scripts/macos/*.command
./scripts/macos/install.sh
./scripts/macos/start.command   # or: npm run dev
```

Open <http://localhost:5173>. See **[docs/MACOS.md](docs/MACOS.md)** for permissions,
performance tuning, tool mapping and a real-Mac verification checklist.

## Run on Linux / WSL

```bash
npm run install:all
npm run dev
```

Open <http://localhost:5173>. Linux support is best-effort in the POC.

> WSL note: `/mnt/c` installs are slower. Copy the repo into `~/perfor-max` inside
> WSL for best performance.

## Test on mobile (same network)

1. Run the server and web (web already binds `0.0.0.0`; the API listens on `0.0.0.0`).
2. Find your machine LAN IP (e.g. `192.168.1.x`).
3. Open `http://<LAN-IP>:5173` on your phone.
4. Allow Node ports 5173 and 8787 through the OS firewall if needed.

## API (POC)

- `GET /api/capabilities` — OS family, tool availability, profiles, supported actions
- `GET /api/telemetry`
- `POST /api/health/scan`
- `GET /api/health/latest`
- `GET /api/health/history`
- `POST /api/cleanup/preview` `{ targetIds? }`
- `POST /api/cleanup/apply` `{ previewId }`
- `POST /api/actions/apply` `{ actionId }`
- `POST /api/startup/toggle` `{ name, sourceType, enable }`
- `GET /api/network/topology?deep=1`
- `POST /api/network/device-label` `{ id, name, tag }`

## Safety model

- Cleanup is **preview-first**; nothing is deleted until you confirm.
- Deletion only happens inside known allowlisted target roots returned by preview.
- macOS Trash is **preview-only** and never auto-emptied.
- Startup toggles are reversible and limited to per-user entries.
- Admin-only actions (pmset, DNS on macOS) attempt safely and otherwise report the
  exact manual command; the POC never silently escalates.
- Mutating actions return audit-style IDs; a full rollback/audit DB is planned for the
  Tauri/Rust phase.

## Migration path to PRD architecture

1. **Port core to Rust**: move scoring/cleanup/path policy into `src-tauri`; keep contracts in shared schema.
2. **Swap transport**: replace HTTP fetches with Tauri `invoke` + event streams.
3. **Deepen platform coverage**: more Windows services/Defender/SMART, more macOS BTM/Login Items.
4. **Add Modules B–E**: richer topology, DNS/HOSTS, duplicates, project de-bloater.
5. **Cloud/pro later**: signed blocklist artifacts, licensing, optional backup.

## Known POC limitations

- Scan history is in-memory (resets on server restart).
- Cleanup apply is best-effort and limited to safe temp/cache targets.
- macOS modern Login Items (BTM) are partially opaque; LaunchAgents are the focus.
- Wi-Fi band switching is guided, not automatic (macOS has no safe silent API).
- Not yet packaged as a Tauri desktop installer.
