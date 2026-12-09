import { useEffect, useState } from 'react';
import { X, Search, Copy, ExternalLink, Power, Tag } from 'lucide-react';

export interface DetailItem {
  kind: 'startup' | 'driver' | 'service' | 'network' | 'finding' | 'adapter';
  title: string;
  subtitle?: string;
  status?: string;
  description?: string;
  fields?: Array<{ label: string; value: string }>;
  searchQuery?: string;
  canToggle?: boolean;
  enabled?: boolean;
  onToggle?: () => void;
  actions?: Array<{ label: string; onClick?: () => void; href?: string }>;
  rename?: { id: string; name?: string; tag?: string; onSave: (name: string, tag: string) => void };
}

export function DetailDrawer({ item, onClose }: { item: DetailItem | null; onClose: () => void }) {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  useEffect(() => { setName(item?.rename?.name || ''); setTag(item?.rename?.tag || ''); }, [item?.rename?.id, item?.rename?.name, item?.rename?.tag]);
  if (!item) return null;
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); } catch {} };
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(item.searchQuery || item.title)}`;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-xl h-full glass border-l border-white/10 p-6 overflow-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <div className="text-xs uppercase tracking-wide text-cyan-300 mb-2">{item.kind}</div>
            <h3 className="text-2xl font-semibold">{item.title}</h3>
            {item.subtitle && <div className="text-slate-400 mt-1">{item.subtitle}</div>}
          </div>
          <button onClick={onClose} className="p-2 rounded-lg bg-white/5 hover:bg-white/10"><X className="w-4 h-4" /></button>
        </div>
        {item.status && <div className="mb-4 text-sm"><span className="text-slate-500">Status:</span> <span className="text-slate-200">{item.status}</span></div>}
        {item.description && <p className="text-slate-300 mb-5 leading-relaxed">{item.description}</p>}
        <div className="space-y-2 mb-6">
          {(item.fields || []).map((f, i) => (
            <div key={i} className="rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2 text-sm flex justify-between gap-4">
              <span className="text-slate-500">{f.label}</span>
              <span className="text-slate-200 text-right break-all">{f.value}</span>
            </div>
          ))}
        </div>
        {item.rename && (
          <div className="mb-6 rounded-2xl bg-white/[0.03] border border-white/8 p-4">
            <div className="text-sm font-medium mb-3 flex items-center gap-2"><Tag className="w-4 h-4 text-cyan-300" /> Identify / Tag device</div>
            <div className="space-y-2">
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Friendly name (e.g. Living Room TV)" className="w-full px-3 py-2 rounded-xl bg-black/20 border border-white/10 text-sm outline-none focus:border-cyan-400/40" />
              <input value={tag} onChange={e => setTag(e.target.value)} placeholder="Tag (e.g. trusted, iot, guest)" className="w-full px-3 py-2 rounded-xl bg-black/20 border border-white/10 text-sm outline-none focus:border-cyan-400/40" />
              <button onClick={() => item.rename!.onSave(name, tag)} className="px-3 py-2 rounded-xl bg-cyan-400/15 border border-cyan-300/20 hover:bg-cyan-400/25 text-sm">Save label</button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <a href={searchUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-cyan-400/15 border border-cyan-300/20 hover:bg-cyan-400/25 text-sm"><Search className="w-4 h-4" /> Search online</a>
          <button onClick={() => copy(item.searchQuery || item.title)} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/8 border border-white/10 hover:bg-white/12 text-sm"><Copy className="w-4 h-4" /> Copy name</button>
          {item.canToggle && <button onClick={item.onToggle} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-300/20 hover:bg-amber-400/25 text-sm"><Power className="w-4 h-4" /> {item.enabled ? 'Disable' : 'Enable'}</button>}
          {(item.actions||[]).map((a, i) => a.href ? (
            <a key={i} href={a.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/8 border border-white/10 hover:bg-white/12 text-sm"><ExternalLink className="w-4 h-4" /> {a.label}</a>
          ) : (
            <button key={i} onClick={a.onClick} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/8 border border-white/10 hover:bg-white/12 text-sm">{a.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
