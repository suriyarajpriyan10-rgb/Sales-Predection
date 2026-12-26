export function ArchitectureDiagramSvg() {
  const nodes = [
    { x: 16, y: 38, w: 148, h: 68, title: '1. Raw Data Layer', sub: 'Retail CSV Upload\nor Sample Dataset' },
    { x: 196, y: 38, w: 158, h: 68, title: '2. Preprocessing', sub: 'Date Parse · Dedup\nMedian Imputation' },
    { x: 386, y: 38, w: 158, h: 68, title: '3. Feature Engine', sub: 'Calendar · Cyclical\nLags · Rolling Means' },
    { x: 576, y: 38, w: 158, h: 68, title: '4. ML & Time Series', sub: 'LR · Tree · RF · GBT\nChronological Split' },
    { x: 766, y: 38, w: 148, h: 68, title: '5. Forecast & UI', sub: 'Recursive Horizon\nKPIs · CSV · Report' },
  ];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox="0 0 930 146"
        className="w-full min-w-[680px] h-auto"
        role="img"
        aria-label="System Architecture Pipeline Diagram"
      >
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#64748b" />
          </marker>
        </defs>
        <rect x="0" y="0" width="930" height="146" rx="10" fill="#f8fafc" stroke="#e2e8f0" />
        {nodes.map((n, i) => (
          <g key={n.title}>
            <rect
              x={n.x}
              y={n.y}
              width={n.w}
              height={n.h}
              rx="8"
              fill={i === 3 ? '#eff6ff' : '#ffffff'}
              stroke={i === 3 ? '#1d4ed8' : '#cbd5e1'}
              strokeWidth={i === 3 ? 1.5 : 1}
            />
            <text
              x={n.x + n.w / 2}
              y={n.y + 26}
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill={i === 3 ? '#1e40af' : '#0f172a'}
            >
              {n.title}
            </text>
            {n.sub.split('\n').map((line, li) => (
              <text
                key={li}
                x={n.x + n.w / 2}
                y={n.y + 44 + li * 14}
                textAnchor="middle"
                fontSize="10.5"
                fill="#475569"
              >
                {line}
              </text>
            ))}
            {i < nodes.length - 1 && (
              <line
                x1={n.x + n.w + 2}
                y1={n.y + n.h / 2}
                x2={nodes[i + 1].x - 4}
                y2={nodes[i + 1].y + n.h / 2}
                stroke="#64748b"
                strokeWidth="1.5"
                markerEnd="url(#arrow)"
              />
            )}
          </g>
        ))}
        <text x="465" y="128" textAnchor="middle" fontSize="10.5" fill="#64748b">
          Feedback loop: Holdout residuals (MAE, MSE, RMSE, Zero-Safe MAPE) guide best-model selection and estimated uncertainty bands.
        </text>
      </svg>
    </div>
  );
}
