import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Battery, Cpu, HardDrive, MemoryStick, Network, ShieldCheck, Sparkles, Trash2, Gauge, Clock3, AlertTriangle, CheckCircle2, Info, Lock, Thermometer } from 'lucide-react';
import { ScoreGauge } from './components/ScoreGauge';
import { TelemetryChart } from './components/TelemetryChart';
import { TopologyMap } from './components/TopologyMap';
import { DetailDrawer, type DetailItem } from './components/DetailDrawer';
import { PlatformPanel } from './components/PlatformPanel';
import { useAppStore } from './store/useAppStore';
import type { FindingSeverity, OsFamily } from './lib/types';

const fmtBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  const u = ['KB','MB','GB','TB']; let i = -1; let v = n;
  do { v /= 1024; i++; } while (v >= 1024 && i < u.length - 1);
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${u[i]}`;
};
const fmtBps = (n: number) => `${fmtBytes(n)}/s`;
const sevColor: Record<FindingSeverity, string> = { good: 'text-emerald-400', info: 'text-sky-400', warning: 'text-amber-400', critical: 'text-rose-400' };
const SevIcon = ({ s }: { s: FindingSeverity }) => s === 'good' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : s === 'info' ? <Info className="w-4 h-4 text-sky-400" /> : <AlertTriangle className={`w-4 h-4 ${s === 'critical' ? 'text-rose-400' : 'text-amber-400'}`} />;

function Stat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex items-center gap-2 text-slate-400 text-sm">{icon}{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
      {sub && <div className="text-xs text-slate-400 mt-1">{sub}</div>}
    </div>
  );
}

export default function App() {
  const s = useAppStore();
  const [detail, setDetail] = useState<DetailItem | null>(null);
  const [osView, setOsView] = useState<OsFamily | null>(null);
  useEffect(() => { s.init(); }, []);
  useEffect(() => { const t = setInterval(() => s.pollTelemetry(), 2000); return () => clearInterval(t); }, []);

  const t = s.telemetry;
  const report = s.report;
  const topFindings = useMemo(() => (report?.findings || []).slice(0, 6), [report]);
  const nativeFamily = s.capabilities?.nativeFamily ?? 'windows';
  const activeFamily = osView ?? nativeFamily;
  const nativeLabel = s.capabilities?.profiles.find(p => p.id === nativeFamily)?.label ?? 'Windows';
  const isMac = nativeFamily === 'macos';
  const stepsWord = isMac ? 'macOS' : 'Windows';
  const mac = report?.modules?.macos;
  const fmtGB = (bytes?: number) => bytes == null ? '—' : `${(bytes / 1024 ** 3).toFixed(1)} GB`;

  return (
    <div className="min-h-screen grid-bg text-slate-100">
      <div className="max-w-7xl mx-auto px-4 py-6 md:py-10">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass text-xs text-cyan-200 mb-3"><Sparkles className="w-3.5 h-3.5" /> POC · Local-first · {nativeLabel} native</div>
            <h1 className="text-3xl md:text-5xl font-bold tracking-tight">Unified Performance Utility</h1>
            <p className="text-slate-400 mt-2 max-w-2xl">A striking, explainable health scan for your system — built as a testable POC with contracts ready for Tauri/Rust.</p>
          </div>
          <div className="glass rounded-2xl px-4 py-3 text-sm text-slate-300">
            <div><span className="text-slate-500">Host:</span> {s.capabilities?.hostname || '—'}</div>
            <div><span className="text-slate-500">Platform:</span> {nativeLabel} · {s.capabilities?.arch || '—'} · {s.capabilities?.release || ''}</div>
            <div><span className="text-slate-500">Mode:</span> {s.capabilities?.mode || '—'}{s.capabilities ? ` · ${s.capabilities.isElevated ? 'elevated' : 'standard'}` : ''}</div>
          </div>
        </header>

        {s.error && <div className="mb-4 glass rounded-xl px-4 py-3 text-rose-300 border border-rose-400/20">{s.error}</div>}

        <PlatformPanel capabilities={s.capabilities} value={activeFamily} onChange={setOsView} />

        {activeFamily !== nativeFamily && (
          <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-400">
            You are viewing the <span className="text-slate-200">{activeFamily}</span> profile. Live data below still comes from this <span className="text-slate-200">{nativeLabel}</span> machine.
          </div>
        )}

        <section className="grid lg:grid-cols-[360px_1fr] gap-6 mb-6">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-3xl p-6 flex flex-col items-center justify-center">
            <ScoreGauge score={report?.healthScore ?? 0} grade={report?.grade ?? 'No Scan'} />
            <p className="text-sm text-slate-400 text-center mt-4 min-h-[44px]">{report?.summary || 'Run a 5-second diagnostic scan to get your PC Health Index, findings, and safe fixes.'}</p>
            <div className="flex gap-3 mt-5 w-full">
              <button onClick={() => s.scan()} disabled={s.scanning} className="flex-1 rounded-xl px-4 py-3 font-semibold bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-300/30 disabled:opacity-50 transition">
                {s.scanning ? 'Scanning...' : report ? 'Rescan System' : 'Run Health Scan'}
              </button>
            </div>
            {report && <div className="text-xs text-slate-500 mt-3">Scan {report.scanId.slice(0, 12)} · {report.durationMs} ms</div>}
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2"><Activity className="w-5 h-5 text-cyan-300" /> Live Telemetry</h2>
                <p className="text-sm text-slate-400">Real-time system signals, sampled every 2s.</p>
              </div>
              <div className="text-xs text-slate-500">{t ? new Date(t.timestampMs).toLocaleTimeString() : '—'}</div>
            </div>
            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
              <Stat icon={<Cpu className="w-4 h-4" />} label="CPU" value={`${t?.cpuPercent.toFixed(1) ?? '—'}%`} sub={t?.cpuTempC ? `${t.cpuTempC.toFixed(0)}°C` : 'Temp N/A'} />
              <Stat icon={<MemoryStick className="w-4 h-4" />} label="Memory" value={`${t?.memoryUsedPercent.toFixed(1) ?? '—'}%`} sub={t ? `${fmtBytes(t.memoryUsedBytes)} / ${fmtBytes(t.memoryTotalBytes)}` : undefined} />
              <Stat icon={<HardDrive className="w-4 h-4" />} label="Disk I/O" value={t ? fmtBps(t.diskReadBps + t.diskWriteBps) : '—'} sub={t ? `R ${fmtBps(t.diskReadBps)} · W ${fmtBps(t.diskWriteBps)}` : undefined} />
              <Stat icon={<Network className="w-4 h-4" />} label="Network" value={t ? fmtBps(t.netRxBps + t.netTxBps) : '—'} sub={t ? `↓ ${fmtBps(t.netRxBps)} · ↑ ${fmtBps(t.netTxBps)}` : undefined} />
            </div>
            <div className="rounded-2xl bg-black/20 border border-white/5 p-3">
              <TelemetryChart data={s.telemetryHistory} />
            </div>
          </motion.div>
        </section>

        <section className="grid xl:grid-cols-3 gap-6 mb-6">
          <div className="xl:col-span-2 glass rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-emerald-300" /> Findings & Evidence</h2>
              <div className="text-sm text-slate-400">{report ? `${report.findings.length} findings` : 'Awaiting scan'}</div>
            </div>
            <div className="space-y-3">
              {topFindings.length === 0 && <div className="text-slate-400 text-sm">No findings yet. Run a scan to generate explainable diagnostics.</div>}
              {topFindings.map(f => (
                <button key={f.id} onClick={() => setDetail({
                  kind: 'finding', title: f.title, subtitle: f.category, status: f.severity,
                  description: f.detail,
                  fields: [{label:'Evidence', value: f.evidence},{label:'Score impact', value: String(f.scoreImpact)},{label:'Category', value: f.category}],
                  searchQuery: `${f.title} ${f.category} ${stepsWord} performance fix`,
                })} className="w-full text-left rounded-2xl border border-white/8 bg-white/[0.03] p-4 hover:bg-white/[0.06] transition">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5"><SevIcon s={f.severity} /></div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="font-medium">{f.title}</div>
                        <span className={`text-xs uppercase tracking-wide ${sevColor[f.severity]}`}>{f.severity}</span>
                        <span className="text-xs text-slate-500">impact {f.scoreImpact}</span>
                      </div>
                      <div className="text-sm text-slate-300 mt-1">{f.detail}</div>
                      <div className="text-xs text-slate-500 mt-2">Evidence: {f.evidence}</div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="glass rounded-3xl p-6">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4"><Gauge className="w-5 h-5 text-violet-300" /> Subscores</h2>
            <div className="space-y-3">
              {report ? Object.entries(report.subscores).map(([k, v]) => (
                <div key={k}>
                  <div className="flex justify-between text-sm mb-1"><span className="capitalize text-slate-300">{k}</span><span className="text-slate-400">{v}</span></div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${v}%`, background: v >= 75 ? '#34d399' : v >= 50 ? '#fbbf24' : '#fb7185' }} /></div>
                </div>
              )) : <div className="text-slate-400 text-sm">Subscores appear after scan.</div>}
            </div>
            {report && <div className="mt-6 pt-4 border-t border-white/10 text-sm text-slate-300">
              <div className="text-slate-500 text-xs uppercase tracking-wide mb-2">System</div>
              <div>{report.system.cpuModel}</div>
              <div className="text-slate-400">{report.system.os} · {report.system.totalMemoryGb} GB RAM</div>
              <div className="text-slate-500 text-xs uppercase tracking-wide mt-4 mb-2">Recommendations</div>
              <div className="space-y-2">
                {report.recommendations.map(r => (
                  <div key={r.id} className="rounded-xl bg-white/[0.03] border border-white/8 p-3">
                    <div className="font-medium text-sm">{r.title}</div>
                    <div className="text-xs text-slate-400 mt-1">{r.description}</div>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-xs text-slate-500">{r.risk} risk · {r.estimatedGain}</span>
                      {r.safe && r.id !== 'monitor' && r.id !== 'cleanup-temp' && r.id !== 'review-drivers' && r.id !== 'wifi-band' && (
                        <button onClick={() => s.applyRecommendation(r.id)} disabled={s.cleaning} className="text-xs px-2 py-1 rounded-lg bg-cyan-400/15 border border-cyan-300/20 hover:bg-cyan-400/25 disabled:opacity-50">Apply</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>}
          </div>
        </section>

        <section className="grid xl:grid-cols-2 gap-6 mb-6">
          <div className="glass rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold flex items-center gap-2"><Trash2 className="w-5 h-5 text-amber-300" /> Safe Cleanup</h2>
              <button onClick={() => s.previewCleanup()} className="px-3 py-2 rounded-xl bg-white/8 hover:bg-white/12 text-sm border border-white/10">Preview Cleanup</button>
            </div>
            {!s.cleanupPreview && !s.cleanupResult && <div className="text-sm text-slate-400">Preview reclaimable temp/cache files from known safe locations. Nothing is deleted until you confirm.</div>}
            {s.cleanupPreview && (
              <div>
                <div className="text-sm text-slate-300 mb-3">Found {fmtBytes(s.cleanupPreview.totalBytes)} across {s.cleanupPreview.totalFiles} files in {s.cleanupPreview.items.length} targets.</div>
                <div className="space-y-2 max-h-56 overflow-auto pr-1">
                  {s.cleanupPreview.items.map(i => (
                    <div key={i.id} className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2 text-sm">
                      <div><div className="font-medium">{i.label}</div><div className="text-slate-500 text-xs">{i.path}</div></div>
                      <div className="text-right"><div>{fmtBytes(i.sizeBytes)}</div><div className="text-slate-500 text-xs">{i.fileCount} files</div></div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-3 mt-4">
                  <button onClick={() => s.applyCleanup()} disabled={s.cleaning} className="px-4 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/30 disabled:opacity-50">{s.cleaning ? 'Cleaning...' : 'Apply Safe Cleanup'}</button>
                </div>
                <div className="text-xs text-slate-500 mt-3">{s.cleanupPreview.warnings[0]}</div>
              </div>
            )}
            {s.cleanupResult && (
              <div className={`rounded-xl p-4 border ${s.cleanupResult.success ? 'bg-emerald-400/10 border-emerald-300/20 text-emerald-200' : 'bg-rose-400/10 border-rose-300/20 text-rose-200'}`}>
                <div className="font-medium">{s.cleanupResult.success ? 'Cleanup completed' : 'Cleanup finished with warnings'}</div>
                <div className="text-sm mt-1">{s.cleanupResult.message}</div>
                <div className="text-xs mt-2 opacity-80">Audit: {s.cleanupResult.auditEventId}</div>
              </div>
            )}
          </div>

          <div className="glass rounded-3xl p-6">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4"><Clock3 className="w-5 h-5 text-sky-300" /> Scan History</h2>
            <div className="space-y-2 max-h-72 overflow-auto pr-1">
              {s.history.length === 0 && <div className="text-sm text-slate-400">No scans yet. Your local history will appear here.</div>}
              {s.history.map(h => (
                <div key={h.scanId} className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">{h.grade} · {h.healthScore}/100</div>
                    <div className="text-xs text-slate-500">{new Date(h.timestampMs).toLocaleString()} · {h.durationMs}ms</div>
                  </div>
                  <div className="text-xs text-slate-400 max-w-[55%] text-right">{h.summary}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="glass rounded-3xl p-6 mb-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2"><Network className="w-5 h-5 text-cyan-300" /> Network Topology Map</h2>
              <p className="text-sm text-slate-400">Visual local network discovery (ARP/neighbor table). Click nodes for details.</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => s.loadTopology()} className="px-3 py-2 rounded-xl bg-white/8 hover:bg-white/12 text-sm border border-white/10">Scan Network Map</button>
              <button
                onClick={() => s.loadTopology(true)}
                disabled={s.capabilities ? !s.capabilities.supports.deepTopology : false}
                title="Ping every address on the /24 first, then read ARP. Slower but finds quiet devices."
                className="px-3 py-2 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 text-sm border border-cyan-300/25 disabled:opacity-40"
              >Deep Scan</button>
            </div>
          </div>
          {s.topology ? <TopologyMap topology={s.topology} onSelect={(n:any) => setDetail({
            kind: 'network', title: n.label || n.hostname || n.vendor || n.ip, subtitle: `${n.type} · ${n.confidence || 'unknown'} confidence`, status: n.status,
            description: n.note || (n.confidence === 'low' ? 'Device discovered but not confidently identified. Add a label/tag so you can recognize it next scan.' : 'Discovered from local network neighbor table.'),
            fields: [{label:'IP', value:n.ip},{label:'MAC', value:n.mac||'—'},{label:'Vendor', value:n.vendor||'—'},{label:'Hostname', value:n.hostname||'—'},{label:'Interface', value:n.interface||'—'},{label:'Tag', value:n.tag||'—'},{label:'Sources', value:(n.sources||[]).join(', ')||'—'}],
            searchQuery: `${n.vendor || ''} ${n.hostname || ''} ${n.mac || ''} network device`.trim(),
            rename: { id: n.id, name: n.label || '', tag: n.tag || '', onSave: async (name: string, tag: string) => { await s.saveDeviceLabel(n.id, name, tag); setDetail(null); } },
          })} /> : <div className="text-sm text-slate-400">No topology loaded yet. Run a network map scan to visualize devices connected to your local network.</div>}
        </section>

        {report?.modules && (
          <section className="grid xl:grid-cols-2 gap-6 mb-6">
            <div className="glass rounded-3xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><HardDrive className="w-5 h-5 text-cyan-300" /> System Inventory</h2>
              {report.modules.inventory ? (
                <div className="text-sm space-y-2 text-slate-300">
                  <div><span className="text-slate-500">Machine:</span> {report.modules.inventory.manufacturer} {report.modules.inventory.model}</div>
                  <div><span className="text-slate-500">CPU:</span> {report.modules.inventory.cpu.brand} ({report.modules.inventory.cpu.cores}C/{report.modules.inventory.cpu.threads}T @ {report.modules.inventory.cpu.speedGHz}GHz)</div>
                  <div><span className="text-slate-500">RAM:</span> {fmtBytes(report.modules.inventory.memory.totalBytes)}</div>
                  <div><span className="text-slate-500">GPUs:</span> {report.modules.inventory.gpus.map((g:any)=>`${g.name}${g.driverVersion?` (drv ${g.driverVersion})`:''}`).join(', ') || '—'}</div>
                  <div><span className="text-slate-500">Disks:</span> {report.modules.inventory.disks.map((d:any)=>`${d.name} ${d.type} ${fmtBytes(d.sizeBytes)} ${d.health||''}`).join(' · ') || '—'}</div>
                </div>
              ) : <div className="text-slate-400 text-sm">Inventory unavailable.</div>}
            </div>

            <div className="glass rounded-3xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-amber-300" /> {isMac ? 'Extensions & Devices' : 'Drivers & Devices'}</h2>
              <div className="text-sm text-slate-400 mb-2">{report.modules.drivers?.summary || 'No driver scan data.'}</div>
              <div className="flex gap-2 flex-wrap mb-3 text-xs">
                <span className="px-2 py-1 rounded-full bg-rose-400/15 text-rose-300">Critical: {report.modules.drivers?.criticalCount ?? 0}</span>
                <span className="px-2 py-1 rounded-full bg-amber-400/15 text-amber-300">High impact: {report.modules.drivers?.highImpactCount ?? 0}</span>
                <span className="px-2 py-1 rounded-full bg-slate-400/15 text-slate-300">Total: {report.modules.drivers?.issueCount ?? 0}</span>
              </div>
              <div className="space-y-2 max-h-56 overflow-auto pr-1">
                {(report.modules.drivers?.issues || []).slice(0,15).map((d:any, i:number) => {
                  const imp = d.impact || 'medium';
                  const impColor = imp==='critical'?'text-rose-400 bg-rose-400/10':imp==='high'?'text-amber-400 bg-amber-400/10':imp==='medium'?'text-sky-400 bg-sky-400/10':'text-slate-400 bg-slate-400/10';
                  return (
                  <button key={i} onClick={() => setDetail({
                    kind: 'driver', title: d.name, subtitle: d.class || 'Device', status: `${d.status} · ${imp} impact`,
                    description: d.suggestion + (d.problem ? ` (${d.problem})` : ''),
                    fields: [{label:'Impact', value: imp},{label:'Tag', value: d.tag || '—'},{label:'Needs attention', value: d.needsAttention ? 'Yes' : 'No, usually harmless'},{label:'Class', value: d.class || '—'},{label:'Instance ID', value: d.instanceId || '—'},{label:'Problem', value: d.problem || '—'}],
                    searchQuery: isMac ? `${d.name} macOS system extension kext update ${d.status}` : `${d.name} driver Windows 10 11 download fix ${d.status}`,
                    actions: isMac
                      ? [{ label: 'Copy extensions check', onClick: () => navigator.clipboard?.writeText('systemextensionsctl list') }, { label: 'Apple extension guide', href: 'https://support.apple.com/guide/mac-help/mchl768f7291/mac' }]
                      : [{ label: 'Copy devmgmt.msc', onClick: () => navigator.clipboard?.writeText('devmgmt.msc') }, { label: 'Driver update guide', href: 'https://support.microsoft.com/windows/update-drivers-manually-in-windows-ec62f46c-ff14-c91d-eead-d7126dc1f7b6' }],
                  })} className={`w-full text-left rounded-xl border px-3 py-2 text-sm hover:bg-white/[0.06] transition ${d.needsAttention ? 'bg-white/[0.03] border-white/10' : 'bg-white/[0.01] border-white/5 opacity-80'}`}>
                    <div className="flex justify-between gap-2 items-center"><span className="font-medium">{d.name}</span><span className={`text-xs px-2 py-0.5 rounded-full ${impColor}`}>{imp}</span></div>
                    <div className="text-xs text-slate-500 mt-1">{d.tag ? `[${d.tag}] ` : ''}{d.suggestion}</div>
                  </button>);
                })}
                {!report.modules.drivers?.issues?.length && <div className="text-sm text-emerald-400">No device issues detected.</div>}
              </div>
            </div>

            <div className="glass rounded-3xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><Cpu className="w-5 h-5 text-violet-300" /> Startup & Power</h2>
              <div className="text-sm text-slate-300 mb-2"><span className="text-slate-500">Power plan:</span> {report.modules.power?.activePlan || 'Unknown'} {report.modules.power?.isHighPerformance ? <span className="text-emerald-400 ml-2">Performance</span> : <span className="text-amber-400 ml-2">Not performance</span>}</div>
              <div className="text-sm text-slate-300 mb-3"><span className="text-slate-500">Startup entries:</span> {report.modules.startup?.count ?? '—'}</div>
              <div className="space-y-2 max-h-52 overflow-auto pr-1">
                {(report.modules.startup?.items || []).slice(0,12).map((it:any, i:number) => (
                  <button key={i} onClick={() => setDetail({
                    kind: 'startup', title: it.name, subtitle: it.source, status: it.enabled ? 'Enabled' : 'Disabled',
                    description: `Startup entry loaded from ${it.source}. ${it.manageable ? (isMac ? 'You can enable/disable this user LaunchAgent from here (launchctl, reversible).' : 'You can enable/disable this entry from here (HKCU Run, reversible).') : (isMac ? 'This system LaunchAgent/Daemon is read-only in POC mode because it needs admin.' : 'This entry is read-only in POC mode; use system tools for HKLM/admin items.')}`,
                    fields: [{label:'Command', value: it.command || '—'},{label:'Source type', value: it.sourceType},{label:'Impact', value: it.impact},{label:'Manageable here', value: it.manageable ? 'Yes' : 'No (admin/system)'}],
                    searchQuery: `${it.name} startup program ${stepsWord} what is it`,
                    canToggle: !!it.manageable,
                    enabled: !!it.enabled,
                    onToggle: () => s.toggleStartup(it.name, it.sourceType, !it.enabled),
                  })} className="w-full text-left rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2 text-sm flex justify-between gap-3 hover:bg-white/[0.06] transition">
                    <div><div className="font-medium flex items-center gap-2">{it.name} {!it.enabled && <span className="text-xs text-amber-400">disabled</span>}</div><div className="text-xs text-slate-500">{it.source}</div></div>
                    <div className="text-xs text-slate-500">{it.manageable ? (it.enabled ? 'toggle' : 'enable') : it.impact}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="glass rounded-3xl p-6">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><Network className="w-5 h-5 text-sky-300" /> Network & Services</h2>
              <div className="text-sm text-slate-300 mb-2"><span className="text-slate-500">Latency:</span> {report.modules.network?.latencyMs != null ? `${report.modules.network.latencyMs} ms` : 'N/A'} <span className="text-slate-500 ml-3">Gateway:</span> {report.modules.network?.defaultGateway || '—'}</div>
              <div className="text-sm text-slate-300 mb-2"><span className="text-slate-500">DNS:</span> {(report.modules.network?.dnsServers || []).join(', ') || '—'}</div>
              {report.modules.network?.wifi?.connected && (
                <div className="text-sm text-slate-300 mb-2 rounded-xl bg-white/[0.03] border border-white/8 p-3">
                  <div><span className="text-slate-500">Wi-Fi:</span> {report.modules.network.wifi.ssid || '—'} <span className={`ml-2 text-xs px-2 py-0.5 rounded-full ${report.modules.network.wifi.band === '2.4GHz' ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/15 text-emerald-300'}`}>{report.modules.network.wifi.band}</span></div>
                  <div className="text-xs text-slate-400 mt-1">Ch {report.modules.network.wifi.channel || '?'} · Signal {report.modules.network.wifi.signalPercent ?? '?'}% · RX {report.modules.network.wifi.rxMbps ?? '?'} Mbps · TX {report.modules.network.wifi.txMbps ?? '?'} Mbps · {report.modules.network.wifi.radioType || 'radio ?'}</div>
                  {report.modules.network.wifi.recommendation && <div className="text-xs text-slate-500 mt-1">{report.modules.network.wifi.recommendation}</div>}
                  {report.modules.network.wifi.bandAdvice && <div className="text-xs text-cyan-300 mt-1">{report.modules.network.wifi.bandAdvice}</div>}
                  {report.modules.network.wifi.bands?.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {report.modules.network.wifi.bands.map((b:any, i:number) => (
                        <div key={i} className="flex items-center justify-between text-xs text-slate-400">
                          <span>{b.ssid} · {b.band} · ch {b.channel || '?'}</span>
                          <span>{b.signalPercent ?? '?'}%{b.bssid ? ` · ${b.bssid.slice(0,8)}` : ''}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="text-sm text-slate-300 mb-1"><span className="text-slate-500">{isMac ? 'Launch services:' : 'Auto services not running:'}</span> {isMac ? (report.modules.services?.summary || '—') : (report.modules.services?.autoNotRunning?.length ?? 0)}</div>
              {isMac && report.modules.services?.autoNotRunning?.length > 0 && (
                <div className="text-xs text-amber-300/90 mb-2">{report.modules.services.autoNotRunning.length} third-party agent(s) exited with an error.</div>
              )}
              <div className="space-y-2 max-h-52 overflow-auto pr-1">
                {(report.modules.network?.adapters || []).slice(0,8).map((a:any,i:number)=>(
                  <button key={i} onClick={() => setDetail({
                    kind: 'adapter', title: a.name, subtitle: a.type, status: a.status,
                    description: /up/i.test(a.status) ? 'Network adapter is active. If you experience issues, update the driver or reset the adapter.' : (isMac ? 'Adapter is down/disabled. Enable it in System Settings → Network if needed.' : 'Adapter is down/disabled. Enable it in Network Settings or Device Manager if needed.'),
                    fields: [{label:'Speed', value: a.speed || '—'},{label:'MAC', value: a.mac || '—'}],
                    searchQuery: `${a.name} ${a.type} network adapter issue ${stepsWord}`,
                  })} className="w-full text-left rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2 text-sm flex justify-between gap-3 hover:bg-white/[0.06] transition">
                    <div><div className="font-medium">{a.name}</div><div className="text-xs text-slate-500">{a.type}</div></div>
                    <div className={`text-xs ${/up/i.test(a.status)?'text-emerald-400':'text-slate-400'}`}>{a.status}</div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {mac && (
          <section className="glass rounded-3xl p-6 mb-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-5">
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2"><Thermometer className="w-5 h-5 text-violet-300" /> macOS Deep Insights</h2>
                <p className="text-sm text-slate-400">
                  {mac.model || 'Mac'}{mac.chip ? ` · ${mac.chip}` : ''} · macOS {mac.macosVersion || '?'}{mac.build ? ` (${mac.build})` : ''} · {mac.arch}
                  {mac.isAppleSilicon && <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-violet-400/15 text-violet-200 border border-violet-300/20">Apple Silicon</span>}
                </p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => s.applyRecommendation('mac-keep-awake')} disabled={s.cleaning} className="px-3 py-2 rounded-xl bg-white/8 hover:bg-white/12 text-sm border border-white/10 disabled:opacity-50">Keep awake 1h</button>
                <button onClick={() => s.applyRecommendation('flush-dns')} disabled={s.cleaning} className="px-3 py-2 rounded-xl bg-white/8 hover:bg-white/12 text-sm border border-white/10 disabled:opacity-50">Flush DNS</button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
              <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1.5"><MemoryStick className="w-3.5 h-3.5" /> Memory pressure</div>
                <div className={`text-2xl font-semibold mt-1 ${(mac.memoryPressurePercent ?? 0) >= 75 ? 'text-amber-300' : 'text-emerald-300'}`}>{mac.memoryPressurePercent != null ? `${mac.memoryPressurePercent}%` : '—'}</div>
                <div className="text-xs text-slate-400 mt-1">{mac.memoryFreePercent != null ? `${mac.memoryFreePercent}% free` : 'free n/a'} · swap {fmtGB(mac.swapUsedBytes)}</div>
              </div>
              <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1.5"><Thermometer className="w-3.5 h-3.5" /> Thermal</div>
                <div className={`text-2xl font-semibold mt-1 ${mac.thermal?.throttled ? 'text-rose-300' : 'text-emerald-300'}`}>{mac.thermal?.throttled ? 'Throttled' : 'Nominal'}</div>
                <div className="text-xs text-slate-400 mt-1">CPU limit {mac.thermal?.speedLimit ?? '?'}% · {mac.thermal?.availableCpus || '?'} CPUs available</div>
              </div>
              <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1.5"><Battery className="w-3.5 h-3.5" /> Battery</div>
                <div className="text-2xl font-semibold mt-1">{mac.battery?.percent != null ? `${mac.battery.percent}%` : '—'}</div>
                <div className="text-xs text-slate-400 mt-1">{mac.battery?.condition || 'condition n/a'}{mac.battery?.cycleCount != null ? ` · ${mac.battery.cycleCount} cycles` : ''}{mac.battery?.healthPercent != null ? ` · health ~${mac.battery.healthPercent}%` : ''}</div>
              </div>
              <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Security</div>
                <div className="text-sm mt-2 space-y-1">
                  <div className="flex justify-between"><span className="text-slate-400">SIP</span><span className={/disabled/i.test(mac.sip || '') ? 'text-amber-300' : 'text-emerald-300'}>{mac.sip || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">Gatekeeper</span><span className={mac.gatekeeperEnabled === false ? 'text-amber-300' : 'text-emerald-300'}>{mac.gatekeeperEnabled === false ? 'Off' : mac.gatekeeperEnabled ? 'On' : '—'}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">FileVault</span><span className={mac.fileVault === 'Off' ? 'text-amber-300' : 'text-emerald-300'}>{mac.fileVault || '—'}</span></div>
                </div>
              </div>
            </div>

            {mac.notes.length > 0 && (
              <div className="rounded-2xl border border-amber-300/20 bg-amber-400/[0.06] p-4 mb-5">
                <div className="text-xs uppercase tracking-wide text-amber-200/80 mb-2">Signals to act on</div>
                <ul className="space-y-1.5 text-sm text-amber-100/90">
                  {mac.notes.map((n, i) => <li key={i} className="flex gap-2"><span className="text-amber-400">›</span><span>{n}</span></li>)}
                </ul>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-2">
              {mac.commands.map((c, i) => (
                <div key={i} className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{c.label}</span>
                    <button onClick={() => navigator.clipboard?.writeText(c.command)} className="text-slate-500 hover:text-cyan-200 transition"><Info className="w-3.5 h-3.5" /></button>
                  </div>
                  <code className="block text-[11px] text-cyan-300/80 mt-1 break-all">{c.command}</code>
                  <div className="text-xs text-slate-500 mt-1">{c.purpose}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {s.cleanupResult && (
          <div className="fixed bottom-5 right-5 z-40 max-w-md glass rounded-2xl p-4 border border-white/10 shadow-2xl">
            <div className="flex justify-between gap-3">
              <div className={`font-medium ${s.cleanupResult.success ? 'text-emerald-300' : 'text-rose-300'}`}>{s.cleanupResult.success ? 'Action completed' : 'Action needs attention'}</div>
              <button onClick={() => useAppStore.setState({ cleanupResult: null })} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <div className="text-sm text-slate-300 mt-1">{s.cleanupResult.message}</div>
            <div className="text-xs text-slate-500 mt-2">Audit: {s.cleanupResult.auditEventId}</div>
          </div>
        )}
        <DetailDrawer item={detail} onClose={() => setDetail(null)} />
        <footer className="text-xs text-slate-500 flex flex-col md:flex-row gap-2 md:items-center md:justify-between py-4">
          <div>UPU POC — real telemetry, explainable scoring, safe cleanup preview. Designed for migration to Tauri 2 + Rust core.</div>
          <div>Local-first · No cloud · Audit-minded</div>
        </footer>
      </div>
    </div>
  );
}
