import { useState } from 'react';
import { Apple, CheckCircle2, Circle, Copy, Info, Monitor, Terminal, Wand2 } from 'lucide-react';
import type { CapabilityMatrix, OsFamily, PlatformProfile } from '../lib/types';

const OS_META: Record<OsFamily, { label: string; icon: React.ReactNode; accent: string; ring: string }> = {
  windows: { label: 'Windows', icon: <Monitor className="w-4 h-4" />, accent: 'text-cyan-200', ring: 'from-cyan-400/25 to-cyan-400/0' },
  macos: { label: 'macOS', icon: <Apple className="w-4 h-4" />, accent: 'text-violet-200', ring: 'from-violet-400/25 to-violet-400/0' },
  linux: { label: 'Linux', icon: <Terminal className="w-4 h-4" />, accent: 'text-emerald-200', ring: 'from-emerald-400/25 to-emerald-400/0' },
};

const SUPPORT_LABELS: Array<[keyof CapabilityMatrix['supports'], string]> = [
  ['cleanup', 'Safe cleanup'],
  ['startupRead', 'Startup read'],
  ['startupToggle', 'Startup toggle'],
  ['powerPlan', 'Power tuning'],
  ['dnsFlush', 'DNS flush'],
  ['wifiBandScan', 'Wi-Fi bands'],
  ['topology', 'Topology'],
  ['deepTopology', 'Deep sweep'],
  ['driverScan', 'Extensions'],
  ['services', 'Services'],
  ['keepAwake', 'Keep awake'],
];

function availabilityFor(capabilities: CapabilityMatrix | null, toolName: string): boolean | undefined {
  if (!capabilities) return undefined;
  const wanted = toolName.toLowerCase();
  const hit = capabilities.tools.find(t => {
    const n = t.name.toLowerCase();
    return n === wanted || wanted.includes(n) || n.includes(wanted);
  });
  return hit?.available;
}

function ProfileColumn({ profile, native, capabilities }: { profile: PlatformProfile; native: boolean; capabilities: CapabilityMatrix | null }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(null), 1400); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <div>
        <div className="text-xs uppercase tracking-wide text-slate-500 mb-2">Native toolchain</div>
        <div className="space-y-2">
          {profile.tools.map(tool => {
            const available = native ? availabilityFor(capabilities, tool.name) : undefined;
            return (
              <div key={tool.name} className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {available === true ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      : available === false ? <Circle className="w-3.5 h-3.5 text-amber-400" />
                        : <Circle className="w-3.5 h-3.5 text-slate-600" />}
                    {tool.name}
                  </div>
                  <button
                    onClick={() => copy(tool.command)}
                    title="Copy command"
                    className="text-slate-500 hover:text-cyan-200 transition"
                  >
                    {copied === tool.command ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <code className="block text-[11px] text-cyan-300/80 mt-1 break-all">{tool.command}</code>
                <div className="text-xs text-slate-400 mt-1">{tool.purpose}</div>
              </div>
            );
          })}
        </div>
        {native && (
          <div className="text-[11px] text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400" /> detected
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 ml-2" /> not found
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500 mb-2 flex items-center gap-1.5"><Wand2 className="w-3.5 h-3.5" /> Setup on this OS</div>
          <ol className="space-y-1.5 text-sm text-slate-300 list-decimal list-inside marker:text-slate-600">
            {profile.setup.map((step, i) => <li key={i} className="leading-snug">{step}</li>)}
          </ol>
        </div>
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500 mb-2">Peak-performance tuning</div>
          <ul className="space-y-1.5 text-sm text-slate-300">
            {profile.tuning.map((tip, i) => <li key={i} className="flex gap-2 leading-snug"><span className="text-emerald-400 mt-0.5">›</span><span>{tip}</span></li>)}
          </ul>
        </div>
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500 mb-2 flex items-center gap-1.5"><Info className="w-3.5 h-3.5" /> Safety & limits</div>
          <ul className="space-y-1.5 text-xs text-slate-400">
            {profile.limitations.map((limit, i) => <li key={i} className="flex gap-2 leading-snug"><span className="text-amber-400">•</span><span>{limit}</span></li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function PlatformPanel({
  capabilities,
  value,
  onChange,
}: {
  capabilities: CapabilityMatrix | null;
  value: OsFamily;
  onChange: (family: OsFamily) => void;
}) {
  const native = capabilities?.nativeFamily ?? value;
  const profile = capabilities?.profiles.find(p => p.id === value);
  const isNative = value === native;
  const meta = OS_META[value];

  return (
    <section className="glass rounded-3xl p-5 md:p-6 mb-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-5">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2"><Wand2 className="w-5 h-5 text-cyan-300" /> Platform Profile</h2>
          <p className="text-sm text-slate-400">Switch the operating-system lens. Live scans always use the machine you are running on; the other profiles are read-only previews.</p>
        </div>
        <div className="inline-flex rounded-2xl bg-black/25 border border-white/10 p-1 gap-1 self-start lg:self-auto">
          {(capabilities?.profiles?.map(p => p.id) ?? (['windows', 'macos', 'linux'] as OsFamily[])).map(family => {
            const m = OS_META[family];
            const active = value === family;
            return (
              <button
                key={family}
                onClick={() => onChange(family)}
                className={`relative inline-flex items-center gap-2 px-3 md:px-4 py-2 rounded-xl text-sm font-medium transition ${active ? `bg-gradient-to-b ${m.ring} text-white border border-white/15` : 'text-slate-400 hover:text-slate-200'}`}
              >
                {m.icon}
                <span>{m.label}</span>
                {family === native && <span className="text-[10px] uppercase tracking-wide text-emerald-300/90 border border-emerald-300/30 rounded-full px-1.5 py-0.5">native</span>}
              </button>
            );
          })}
        </div>
      </div>

      {!isNative && (
        <div className="mb-5 rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-sm text-amber-100 flex gap-2">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            <strong className="font-semibold">{meta.label} preview.</strong> This machine is running <strong>{OS_META[native].label}</strong>, so these steps are a preparation guide. Run the app natively on {meta.label} to collect real data, run scans and apply fixes.
          </span>
        </div>
      )}

      {profile ? (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className={`text-sm ${meta.accent}`}>{profile.tagline}</span>
          </div>
          {capabilities && isNative && (
            <div className="flex flex-wrap gap-2 mb-5">
              {SUPPORT_LABELS.map(([key, label]) => {
                const ok = capabilities.supports[key];
                return (
                  <span key={key} className={`text-[11px] px-2 py-1 rounded-full border ${ok ? 'border-emerald-300/25 bg-emerald-400/10 text-emerald-200' : 'border-white/10 bg-white/[0.03] text-slate-500 line-through'}`}>
                    {label}
                  </span>
                );
              })}
            </div>
          )}
          <ProfileColumn profile={profile} native={isNative} capabilities={capabilities} />
          {capabilities && isNative && capabilities.notes.length > 0 && (
            <div className="mt-5 pt-4 border-t border-white/10 grid md:grid-cols-2 gap-2">
              {capabilities.notes.map((note, i) => (
                <div key={i} className="text-xs text-slate-400 flex gap-2"><Info className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" /><span>{note}</span></div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="text-sm text-slate-400">Platform profile unavailable.</div>
      )}
    </section>
  );
}
