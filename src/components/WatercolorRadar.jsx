import { useId } from "react";

// 8-axis "paint bleed" radar: each child is a soft, organic blob (never a petal
// shape), drawn with a smooth closed curve plus one blurred under-wash and an
// offset pooling layer. The blur filter is static (no animation) to stay light
// on low-end Android WebViews.

const TAU = Math.PI * 2;

// Closed Catmull-Rom spline -> cubic Bezier path through the given points.
function smoothClosedPath(pts) {
  const n = pts.length;
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    // uniform Catmull-Rom -> cubic Bezier control points
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + " Z";
}

/**
 * axes:   [{ key, label }]               (8 entries)
 * series: [{ id, name, color, values }]  values: { [axisKey]: 0..100 }
 * faded:  render as a dim sample preview
 */
export default function WatercolorRadar({ axes, series, size = 320, faded = false }) {
  const uid = useId().replace(/:/g, "");
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.3;
  const n = axes.length;

  const angle = (i) => -Math.PI / 2 + (i * TAU) / n;
  const pt = (i, v, wobble = 0) => {
    const r = R * (0.2 + 0.8 * (Math.max(0, Math.min(100, v)) / 100)) * (1 + wobble);
    return [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
  };

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width="100%"
      style={{ maxWidth: size, display: "block", margin: "0 auto", overflow: "visible" }}
      role="img"
      aria-label={axes.map((a) => a.label).join(", ")}
    >
      <defs>
        <filter id={`wc-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation={size * 0.016} />
        </filter>
      </defs>

      {/* guide net: rings + spokes, kept soft so the watercolor stays the hero */}
      <circle cx={cx} cy={cy} r={R} fill="none" stroke="#d8ccc0" strokeWidth="1" strokeDasharray="2 5" />
      <circle cx={cx} cy={cy} r={R * 0.8} fill="none" stroke="#e6dbd0" strokeWidth="1" strokeDasharray="2 6" opacity="0.8" />
      <circle cx={cx} cy={cy} r={R * 0.6} fill="none" stroke="#e6dbd0" strokeWidth="1" strokeDasharray="2 6" />
      <circle cx={cx} cy={cy} r={R * 0.4} fill="none" stroke="#e6dbd0" strokeWidth="1" strokeDasharray="2 6" opacity="0.8" />
      <circle cx={cx} cy={cy} r={R * 0.2} fill="none" stroke="#ece2d8" strokeWidth="1" strokeDasharray="2 6" opacity="0.8" />
      {axes.map((a, i) => (
        <line key={`spoke-${a.key}`}
          x1={cx + Math.cos(angle(i)) * R * 0.2} y1={cy + Math.sin(angle(i)) * R * 0.2}
          x2={cx + Math.cos(angle(i)) * R} y2={cy + Math.sin(angle(i)) * R}
          stroke="#e0d4c8" strokeWidth="1" strokeDasharray="2 5" opacity="0.9" />
      ))}

      <g opacity={faded ? 0.42 : 1}>
        {series.map((s, si) => {
          const base = axes.map((a, i) => pt(i, s.values[a.key] ?? 0));
          const pool = axes.map((a, i) => pt(i, s.values[a.key] ?? 0, 0.07 * Math.sin(i * 2.1 + si * 1.7)));
          return (
            <g key={s.id}>
              <path d={smoothClosedPath(pool)} fill={s.color} opacity="0.28" filter={`url(#wc-${uid})`} />
              <path d={smoothClosedPath(base)} fill={s.color} opacity="0.46" />
              <path d={smoothClosedPath(pool)} fill={s.color} opacity="0.16" />
              {base.map((p, i) => (
                <circle key={i} cx={p[0]} cy={p[1]} r={size * 0.011} fill={s.color} opacity="0.9" />
              ))}
            </g>
          );
        })}
      </g>

      {/* axis labels */}
      {axes.map((a, i) => {
        const lr = R * 1.3;
        const x = cx + Math.cos(angle(i)) * lr;
        const y = cy + Math.sin(angle(i)) * lr;
        const c = Math.cos(angle(i));
        const anchor = Math.abs(c) < 0.3 ? "middle" : c > 0 ? "start" : "end";
        const ic = size * 0.075;                 // category icon size
        // icon sits just outside the label, away from the chart
        const ix = anchor === "middle" ? x - ic / 2
                 : anchor === "start" ? x
                 : x - ic;
        const iy = y - ic - size * 0.012;        // icon above, label below
        return (
          <g key={a.key}>
            <image
              href={`${process.env.PUBLIC_URL || ""}/img/icons/cat-${a.key.toLowerCase()}.webp`}
              x={ix} y={iy} width={ic} height={ic}
              clipPath={`circle(${ic / 2}px at ${ic / 2}px ${ic / 2}px)`}
              style={{ pointerEvents: "none" }}
            />
            <text
              x={x}
              y={y + size * 0.012}
              textAnchor={anchor}
              dominantBaseline="middle"
              fontSize={size * 0.047}
              fontWeight="700"
              fill="#574e6e"
              style={{ fontFamily: "'DM Sans','Nanum Gothic',sans-serif" }}
            >
              {a.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
