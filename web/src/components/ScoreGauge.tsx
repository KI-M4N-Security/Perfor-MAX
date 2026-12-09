interface Props { score: number; grade: string; size?: number; }
const colorFor = (s: number) => s >= 90 ? '#34d399' : s >= 75 ? '#6ee7ff' : s >= 60 ? '#fbbf24' : s >= 40 ? '#fb923c' : '#fb7185';

export function ScoreGauge({ score, grade, size = 220 }: Props) {
  const r = (size / 2) - 14;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const color = colorFor(score);
  return (
    <div className="relative flex items-center justify-center score-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size/2} cy={size/2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="12" fill="none" />
        <circle cx={size/2} cy={size/2} r={r} stroke={color} strokeWidth="12" fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: 'stroke-dashoffset 900ms ease, stroke 400ms ease' }} />
      </svg>
      <div className="absolute text-center">
        <div className="text-5xl font-bold tracking-tight" style={{ color }}>{score}</div>
        <div className="text-xs uppercase tracking-[0.25em] text-slate-400 mt-1">Health Score</div>
        <div className="text-sm mt-2 font-medium" style={{ color }}>{grade}</div>
      </div>
    </div>
  );
}
