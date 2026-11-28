import React, { useId } from 'react';

/**
 * Interactive SVG Line Graph showing test-by-test percentage progression and deltas.
 */
export default function PerformanceLineGraph({ timeline, selectedPoint, onSelectPoint }) {
  const uid = useId().replace(/:/g, '');
  const areaGradId = `perfAreaGrad-${uid}`;
  const lineGradId = `perfLineGrad-${uid}`;

  if (!timeline || timeline.length === 0) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        No evaluation points available for line graph.
      </div>
    );
  }

  const svgWidth = 440;
  const svgHeight = 210;
  const paddingLeft = 45;
  const paddingRight = 28;
  const paddingTop = 30;
  const paddingBottom = 38;

  const plotWidth = svgWidth - paddingLeft - paddingRight;
  const plotHeight = svgHeight - paddingTop - paddingBottom;

  const getY = (pct) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return paddingTop + plotHeight - (clamped / 100) * plotHeight;
  };

  const getX = (index) => {
    if (timeline.length === 1) return paddingLeft + plotWidth / 2;
    return paddingLeft + (index / (timeline.length - 1)) * plotWidth;
  };

  const points = timeline.map((item, i) => ({
    x: getX(i),
    y: getY(item.percentage),
    item
  }));

  let linePath = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cp1x = prev.x + (curr.x - prev.x) / 2;
    const cp1y = prev.y;
    const cp2x = prev.x + (curr.x - prev.x) / 2;
    const cp2y = curr.y;
    linePath += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${curr.x} ${curr.y}`;
  }

  const bottomY = paddingTop + plotHeight;
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${bottomY} L ${points[0].x} ${bottomY} Z`;
  const yAxisTicks = [100, 75, 50, 25, 0];

  return (
    <svg
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
    >
      <defs>
        <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.28" />
          <stop offset="60%" stopColor="#0284c7" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#0284c7" stopOpacity="0.0" />
        </linearGradient>

        <linearGradient id={lineGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="50%" stopColor="#0284c7" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>

      {yAxisTicks.map((pct) => {
        const yPos = getY(pct);
        return (
          <g key={pct}>
            <line
              x1={paddingLeft}
              y1={yPos}
              x2={svgWidth - paddingRight}
              y2={yPos}
              stroke="#e2e8f0"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            <text
              x={paddingLeft - 8}
              y={yPos + 3.5}
              textAnchor="end"
              fontSize="9.5"
              fill="#64748b"
              fontFamily="var(--font-mono)"
              fontWeight="600"
            >
              {pct}%
            </text>
          </g>
        );
      })}

      <line
        x1={paddingLeft}
        y1={bottomY}
        x2={svgWidth - paddingRight}
        y2={bottomY}
        stroke="#cbd5e1"
        strokeWidth="1.5"
      />

      <path d={areaPath} fill={`url(#${areaGradId})`} />

      <path
        d={linePath}
        fill="none"
        stroke={`url(#${lineGradId})`}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {points.map((pt, idx) => {
        const item = pt.item;
        const isSelected = selectedPoint?.title === item.title && selectedPoint?.date === item.date;
        const nodeColor = item.delta > 0 ? '#10b981' : item.delta < 0 ? '#ef4444' : '#2563eb';

        return (
          <g
            key={item.id || item.testId || idx}
            onClick={() => onSelectPoint && onSelectPoint(item)}
            style={{ cursor: onSelectPoint ? 'pointer' : 'default' }}
          >
            <circle
              cx={pt.x}
              cy={pt.y}
              r={isSelected ? '11' : '8'}
              fill="#ffffff"
              stroke={nodeColor}
              strokeWidth={isSelected ? '3' : '2'}
              style={{ transition: 'all 0.2s ease' }}
            />

            <circle
              cx={pt.x}
              cy={pt.y}
              r={isSelected ? '5' : '3.5'}
              fill={nodeColor}
            />

            <text
              x={pt.x}
              y={pt.y - 12}
              textAnchor="middle"
              fontSize="10"
              fontWeight="900"
              fill="#0a1f3d"
              fontFamily="var(--font-mono)"
            >
              {item.percentage}%
            </text>

            {idx > 0 && item.delta !== undefined && (
              <text
                x={pt.x}
                y={pt.y - 23}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill={item.delta >= 0 ? '#15803d' : '#dc2626'}
                fontFamily="var(--font-mono)"
              >
                {item.delta >= 0 ? `+${item.delta}%` : `${item.delta}%`}
              </text>
            )}

            <text
              x={pt.x}
              y={bottomY + 16}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="#475569"
              fontFamily="var(--font-mono)"
            >
              T{idx + 1}
            </text>

            <text
              x={pt.x}
              y={bottomY + 28}
              textAnchor="middle"
              fontSize="7.5"
              fill="#94a3b8"
              fontFamily="var(--font-mono)"
            >
              {item.date ? item.date.split(' ').slice(0, 2).join(' ') : `Test ${idx + 1}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
