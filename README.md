# Unified Performance Utility (UPU) — POC

A striking, local-first **PC Health & Performance POC** built to validate the core experience from the PRD: fast health scan, explainable score, live telemetry, and safe cleanup preview/apply.

> **POC mode:** Web-runnable today (Node/TS backend + React frontend). Contracts are designed to migrate into the planned **Tauri 2 + Rust** desktop core.

## What works today

- **Live telemetry**: CPU, memory, disk I/O, network throughput, process count (2s polling).
- **5-second health scan**: explainable 0–100 score with weighted subscores and evidence-backed findings.
- **Safe cleanup**: preview reclaimable temp/cache targets, explicit apply, path-allowlisted deletion.
- **Scan history**: in-memory POC history for the current server session.
- **Glassmorphic dashboard**: striking, readable UI built with React + Tailwind + uPlot.

## Architecture (POC)

```text
performance/
  server/                 # Node/TS API (systeminformation, safe cleanup, scoring)
    src/
      index.ts            # Express API
      telemetry.ts        # Live system metrics
      health.ts           # Scan + scoring + findings
      cleanup.ts          # Preview/apply with allowlisted roots
  web/                    # React 19 + Vite + Tailwind 4 + Zustand + uPlot
    src/
      components/
      lib/
      store/
  shared/
    types.ts              # Shared contracts (future Tauri IPC alignment)
```

## Run on Windows

Prereqs: Node.js 20+ (tested with Node 22/npm 11).

```powershell
# Terminal 1 - API
cd server
npm install
npm run dev

# Terminal 2 - Web
cd web
npm install
npm run dev
```

Open: http://localhost:5173

## Run on WSL (Ubuntu)

Prereqs: Node.js 18+ / npm installed in WSL.

```bash
# from repo root
cd /mnt/c/Users/Suricatos/Desktop/DCBOT/fedora/performance

# Terminal 1
cd server && npm install && npm run dev

# Terminal 2
cd web && npm install && npm run dev -- --host 0.0.0.0
```

Open: http://localhost:5173

> WSL note: `/mnt/c` installs are slower. For best performance copy the repo into `~/upu-poc` inside WSL.

## Test on mobile (same network)

1. Run server and web with host exposed (`web` already uses `host: 0.0.0.0`; server listens on `0.0.0.0`).
2. Find your machine LAN IP (e.g. `192.168.1.x`).
3. Open `http://<LAN-IP>:5173` on your phone.
4. Ensure firewall allows ports 5173 and 8787, or proxy only 5173 and keep API local.

## API (POC)

- `GET /api/capabilities`
- `GET /api/telemetry`
- `POST /api/health/scan`
- `GET /api/health/latest`
- `GET /api/health/history`
- `POST /api/cleanup/preview`
- `POST /api/cleanup/apply` `{ previewId }`

## Safety model

- Cleanup is **preview-first**.
- Deletion only happens inside known allowlisted target roots returned by preview.
- POC does not edit registry/services/HOSTS/DNS.
- Mutating actions return audit-style IDs; full rollback/audit DB is planned for Tauri/Rust phase.

## Migration path to PRD architecture

1. **Port core to Rust**: move scoring/cleanup/path policy into `src-tauri` crate; keep contracts in shared schema.
2. **Swap transport**: replace HTTP fetches with Tauri `invoke` + event streams.
3. **Add Windows depth**: startup registry/services, elevation, Defender status, disk SMART where available.
4. **Add Modules B-E**: network topology, DNS/HOSTS, duplicates, project de-bloater.
5. **Cloud/pro later**: signed blocklist artifacts, licensing, optional backup.

## Known POC limitations

- Scan history is in-memory (resets on server restart).
- Cleanup apply is best-effort and limited to safe temp/cache targets.
- Startup count is an approximation in web mode.
- No elevation/admin actions; capability matrix reports conservative defaults.
- Not yet packaged as Tauri desktop installer.
