import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { TelemetrySnapshot } from '../lib/types';

interface Props { data: TelemetrySnapshot[]; }

export function TelemetryChart({ data }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const opts: uPlot.Options = {
      width: ref.current.clientWidth || 600,
      height: 220,
      legend: { show: true },
      scales: { x: { time: true }, y: { min: 0, max: 100 } },
      axes: [
        { stroke: '#94a3b8', grid: { stroke: 'rgba(255,255,255,0.06)' } },
        { stroke: '#94a3b8', grid: { stroke: 'rgba(255,255,255,0.06)' }, values: (_, v) => v.map(n => n + '%') },
      ],
      series: [
        {},
        { label: 'CPU %', stroke: '#6ee7ff', width: 2, fill: 'rgba(110,231,255,0.08)' },
        { label: 'Memory %', stroke: '#8b5cf6', width: 2, fill: 'rgba(139,92,246,0.08)' },
      ],
    };
    const p = new uPlot(opts, [[], [], []], ref.current);
    plot.current = p;
    const ro = new ResizeObserver(() => { if (ref.current && plot.current) plot.current.setSize({ width: ref.current.clientWidth, height: 220 }); });
    ro.observe(ref.current);
    return () => { ro.disconnect(); p.destroy(); plot.current = null; };
  }, []);

  useEffect(() => {
    if (!plot.current) return;
    const x = data.map(d => d.timestampMs / 1000);
    const cpu = data.map(d => d.cpuPercent);
    const mem = data.map(d => d.memoryUsedPercent);
    plot.current.setData([x, cpu, mem]);
  }, [data]);

  return <div ref={ref} className="w-full" />;
}
