/**
 * Animated circuit-board traces. Pure SVG + CSS so it costs almost nothing,
 * and it freezes automatically for reduced-motion users.
 */
export function CircuitBackdrop({ intensity = 1, className = "" }: { intensity?: number; className?: string }) {
  const traces = [
    { d: "M0 120 H220 L260 160 H520 L560 120 H900", len: 980, color: "var(--cyan)", delay: 0 },
    { d: "M0 420 H140 L190 370 H460 L500 410 H760 L800 450 H1200", len: 1300, color: "var(--violet)", delay: 0.8 },
    { d: "M1200 220 H980 L940 260 H700 L660 220 H480", len: 760, color: "var(--cyan)", delay: 1.6 },
    { d: "M1200 620 H1020 L980 580 H640 L600 620 H300 L260 660 H0", len: 1300, color: "var(--violet)", delay: 0.4 },
    { d: "M380 0 V90 L420 130 V300", len: 330, color: "var(--volt)", delay: 2.2 },
    { d: "M860 800 V680 L820 640 V520", len: 300, color: "var(--cyan)", delay: 1.1 },
  ];
  const nodes = [
    [260, 160], [560, 120], [190, 370], [500, 410], [800, 450], [940, 260], [660, 220], [980, 580], [600, 620], [420, 130], [820, 640],
  ];
  return (
    <svg
      aria-hidden
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
      viewBox="0 0 1200 800"
      preserveAspectRatio="xMidYMid slice"
      style={{ opacity: 0.55 * intensity }}
    >
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="rgba(120,170,255,0.06)" strokeWidth="1" />
        </pattern>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width="1200" height="800" fill="url(#grid)" />
      {traces.map((t, i) => (
        <g key={i}>
          <path d={t.d} fill="none" stroke="rgba(120,170,255,0.10)" strokeWidth="2" />
          <path
            d={t.d}
            fill="none"
            stroke={t.color}
            strokeWidth="2"
            strokeLinecap="round"
            filter="url(#glow)"
            className="trace-path"
            style={{ ["--trace-len" as string]: t.len, animationDelay: `${t.delay}s` } as React.CSSProperties}
          />
        </g>
      ))}
      {nodes.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r="4"
          fill="var(--cyan)"
          className="pulse-dot"
          style={{ animationDelay: `${(i % 5) * 0.45}s` }}
        />
      ))}
    </svg>
  );
}
