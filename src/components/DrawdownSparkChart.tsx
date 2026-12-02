import { useMemo, useState } from 'react';
import { formatUsd } from '../lib/quant';
import type { VolatilityMetrics } from '../lib/types';

interface DrawdownSparkChartProps {
  volatility: VolatilityMetrics;
  symbol: string;
}

export function DrawdownSparkChart({ volatility, symbol }: DrawdownSparkChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pts = volatility.closes;

  const geom = useMemo(() => {
    if (pts.length < 2) return null;
    const W = 680;
    const H = 148;
    const padY = 14;
    const prices = pts.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || min * 0.02 || 1;

    const coords = pts.map((p, i) => ({
      x: (i / (pts.length - 1)) * W,
      y: padY + (1 - (p.price - min) / range) * (H - padY * 2),
      point: p,
    }));

    const line = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${W},${H} L0,${H} Z`;
    const isUp = pts[pts.length - 1].price >= pts[0].price;

    return { W, H, coords, line, area, isUp };
  }, [pts]);

  if (!geom) return null;
  const active = hoverIdx !== null ? pts[hoverIdx] : pts[pts.length - 1];
  const dateLabel = new Date(active.timestamp * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="spark-box">
      <div className="spark-top mono">
        <span>
          {symbol} 30D Close: <strong>{formatUsd(active.price)}</strong> ({dateLabel})
        </span>
        <span className={volatility.periodReturnPct >= 0 ? 'pos' : 'neg'}>
          {volatility.periodReturnPct >= 0 ? '+' : ''}
          {volatility.periodReturnPct.toFixed(2)}% (30D)
        </span>
      </div>
      <div
        className="spark-canvas"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          setHoverIdx(Math.round(ratio * (pts.length - 1)));
        }}
      >
        <svg viewBox={`0 0 ${geom.W} ${geom.H}`} preserveAspectRatio="none" className="spark-svg">
          <defs>
            <linearGradient id="ddFillUp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ddFillDown" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={geom.area} fill={geom.isUp ? 'url(#ddFillUp)' : 'url(#ddFillDown)'} />
          <path
            d={geom.line}
            fill="none"
            stroke={geom.isUp ? '#10b981' : '#ef4444'}
            strokeWidth="2"
          />
          {hoverIdx !== null && geom.coords[hoverIdx] && (
            <>
              <line
                x1={geom.coords[hoverIdx].x}
                y1={0}
                x2={geom.coords[hoverIdx].x}
                y2={geom.H}
                stroke="#64748b"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <circle
                cx={geom.coords[hoverIdx].x}
                cy={geom.coords[hoverIdx].y}
                r="4"
                fill="#0b0f14"
                stroke={geom.isUp ? '#10b981' : '#ef4444'}
                strokeWidth="2"
              />
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
