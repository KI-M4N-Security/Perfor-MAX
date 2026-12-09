import { Laptop, Router, Smartphone, Tv, Cpu, HelpCircle, Wifi } from 'lucide-react';

type Node = { id: string; ip: string; mac?: string; hostname?: string; vendor?: string; type: string; status: string; note?: string; label?: string; tag?: string; confidence?: string };

const iconFor = (t: string) => {
  if (t === 'router') return <Router className="w-5 h-5" />;
  if (t === 'self' || t === 'pc') return <Laptop className="w-5 h-5" />;
  if (t === 'phone') return <Smartphone className="w-5 h-5" />;
  if (t === 'tv') return <Tv className="w-5 h-5" />;
  if (t === 'iot') return <Cpu className="w-5 h-5" />;
  if (t === 'virtual') return <Wifi className="w-5 h-5" />;
  return <HelpCircle className="w-5 h-5" />;
};

export function TopologyMap({ topology, onSelect }: { topology: any; onSelect?: (n: Node) => void }) {
  const nodes: Node[] = topology?.nodes || [];
  const gw = nodes.find(n => n.type === 'router') || nodes[0];
  const self = nodes.find(n => n.type === 'self');
  const others = nodes.filter(n => n !== gw && n !== self);
  const cx = 340, cy = 180;
  const radius = Math.min(150, 70 + others.length * 10);
  const placed = others.map((n, i) => {
    const a = (Math.PI * 2 * i) / Math.max(others.length, 1) - Math.PI / 2;
    return { ...n, x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius };
  });
  const center = gw ? { ...gw, x: cx, y: cy } : { id: 'gw', ip: '?', type: 'router', status: 'unknown', x: cx, y: cy } as any;
  const selfPos = self ? { ...self, x: cx, y: cy + radius + 60 } : null;
  const all = [center, ...placed, ...(selfPos?[selfPos]:[])];

  return (
    <div className="w-full overflow-auto">
      <svg viewBox="0 0 680 390" className="w-full h-auto min-w-[560px]">
        <defs>
          <linearGradient id="lineg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#6ee7ff" stopOpacity="0.5"/><stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.2"/></linearGradient>
        </defs>
        {placed.map(n => <line key={n.id+'l'} x1={center.x} y1={center.y} x2={n.x} y2={n.y} stroke="url(#lineg)" strokeWidth="1.5" />)}
        {selfPos && <line x1={center.x} y1={center.y} x2={selfPos.x} y2={selfPos.y} stroke="#34d399" strokeOpacity="0.5" strokeWidth="2" />}
        {all.map((n: any) => {
          const label = n.label || n.hostname || n.vendor || n.type;
          const stroke = n.type==='self'?'#34d399':n.type==='router'?'#6ee7ff':n.confidence==='low'?'#fbbf24':'rgba(255,255,255,0.18)';
          return (
            <g key={n.id} transform={`translate(${n.x},${n.y})`} onClick={() => onSelect?.(n)} className="cursor-pointer">
              <circle r="28" fill="rgba(255,255,255,0.06)" stroke={stroke} strokeWidth="2" />
              <foreignObject x="-12" y="-12" width="24" height="24"><div className="text-slate-200 flex items-center justify-center">{iconFor(n.type)}</div></foreignObject>
              <text y="44" textAnchor="middle" fill="#cbd5e1" fontSize="11">{String(label).slice(0,18)}</text>
              <text y="56" textAnchor="middle" fill="#64748b" fontSize="10">{n.ip}{n.tag ? ` · ${n.tag}` : ''}</text>
            </g>
          );
        })}
      </svg>
      <div className="text-xs text-slate-500 mt-2 flex gap-4 flex-wrap"><span><span className="inline-block w-2 h-2 rounded-full bg-cyan-300 mr-1"></span>Gateway</span><span><span className="inline-block w-2 h-2 rounded-full bg-emerald-400 mr-1"></span>This device</span><span><span className="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1"></span>Low confidence / needs ID</span></div>
    </div>
  );
}
