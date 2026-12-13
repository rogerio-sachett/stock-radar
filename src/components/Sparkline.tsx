interface SparklineProps {
  points: number[];
  isUp: boolean;
  className?: string;
}

export function Sparkline({ points, isUp, className = 'w-full h-11' }: SparklineProps) {
  const safePoints = points.length >= 2 ? points : [1, 1];
  const w = 140;
  const h = 44;
  const pad = 4;
  const min = Math.min(...safePoints);
  const max = Math.max(...safePoints);
  const range = max - min || 1;

  const coords = safePoints
    .map((p, i) => {
      const x = pad + (i / (safePoints.length - 1)) * (w - pad * 2);
      const y =
        max === min
          ? h / 2
          : h - pad - ((p - min) / range) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const stroke = isUp ? 'var(--ra-gain)' : 'var(--ra-loss)';

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`${className} overflow-visible`} aria-hidden="true">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}
