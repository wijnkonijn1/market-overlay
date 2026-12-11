import React, { useMemo } from 'react';
import type { SparklineData } from '../../shared/types';

/**
 * Mini chart. `baseline` (previous close for 1D) is drawn dashed; the line is
 * green when the last point is at/above the baseline (or the first point).
 */
export function Sparkline({
  data,
  baseline,
  width = 64,
  height = 22,
}: {
  data?: SparklineData;
  baseline?: number;
  width?: number;
  height?: number;
}) {
  const geo = useMemo(() => {
    const pts = (data?.points ?? []).filter((p) => Number.isFinite(p.close) && Number.isFinite(p.date));
    if (pts.length < 2) return null;
    // Downsample to ~2 points per pixel.
    const step = Math.max(1, Math.floor(pts.length / (width * 2)));
    const s = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    const closes = s.map((p) => p.close);
    const ref = baseline != null && Number.isFinite(baseline) ? baseline : closes[0];
    let min = Math.min(...closes, ref);
    let max = Math.max(...closes, ref);
    if (max === min) {
      max += 1;
      min -= 1;
    }
    const t0 = s[0].date;
    const t1 = s[s.length - 1].date || t0 + 1;
    const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * (width - 2) + 1;
    const y = (v: number) => height - 1 - ((v - min) / (max - min)) * (height - 2);
    const d = s.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.close).toFixed(1)}`).join('');
    return { d, baseY: y(ref), up: closes[closes.length - 1] >= ref };
  }, [data, baseline, width, height]);

  if (!geo) return <div className="spark spark-empty" style={{ width, height }} />;
  return (
    <svg className={`spark ${geo.up ? 'up' : 'down'}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <line x1="0" x2={width} y1={geo.baseY} y2={geo.baseY} className="spark-base" />
      <path d={geo.d} className="spark-line" />
    </svg>
  );
}
