import React from 'react';

interface MiniSparklineProps {
  values: number[];
  variant?: 'area' | 'spike';
  strokeColor?: string;
  fillColor?: string;
  height?: number;
}

export const MiniSparkline = React.memo(function MiniSparkline({
  values,
  variant = 'area',
  strokeColor = '#0ECB81',
  fillColor = 'rgba(14, 203, 129, 0.14)',
  height = 28,
}: MiniSparklineProps) {
  const width = 120;
  const padY = 3;

  if (values.length === 0) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-7 w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="#1F2636"
          strokeWidth={1.5}
        />
      </svg>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;

  if (variant === 'spike') {
    const step = width / Math.max(values.length, 1);
    const barWidth = Math.max(3, step * 0.56);
    const dParts: string[] = [];

    values.slice(0, 14).forEach((v, idx) => {
      const norm = span > 0 ? (v - min) / span : v > 0 ? 0.6 : 0.15;
      const barHeight = Math.max(3, norm * (height - padY * 2));
      const x = idx * step + (step - barWidth) / 2;
      const y = height - padY - barHeight;
      dParts.push(`M${x.toFixed(1)} ${y.toFixed(1)}h${barWidth.toFixed(1)}v${barHeight.toFixed(1)}h-${barWidth.toFixed(1)}Z`);
    });

    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-7 w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d={dParts.join('')} fill={strokeColor} />
      </svg>
    );
  }

  const points = values.map((v, i) => {
    const x = values.length === 1 ? width : (i / (values.length - 1)) * width;
    const norm = span > 0 ? (v - min) / span : 0.5;
    const y = height - padY - norm * (height - padY * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
    .join(' ');
  const areaPath = `${linePath} L${width} ${height} L0 ${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={areaPath} fill={fillColor} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
});
