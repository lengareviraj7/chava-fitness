import React, { useMemo, useState } from 'react';
import { formatINR } from '../../utils/money.js';

const SVG_W = 560;
const SVG_H = 160;
const PAD_X = 14;
const PAD_TOP = 18;
const PAD_BOTTOM = 12;

/**
 * Generates a smooth monotone-like cubic Bezier SVG path through points without overshooting below baseline.
 */
function buildSmoothPaths(points, baseY) {
  if (!points.length) {
    return { linePath: '', areaPath: '' };
  }
  if (points.length === 1) {
    const p = points[0];
    return {
      linePath: `M ${p.x} ${p.y}`,
      areaPath: `M ${p.x} ${p.y} L ${p.x} ${baseY} Z`,
    };
  }

  let line = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    line += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }

  const first = points[0];
  const last = points[points.length - 1];
  const area = `${line} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`;

  return { linePath: line, areaPath: area };
}

function formatCompactINR(paise) {
  const rupees = (paise || 0) / 100;
  if (rupees >= 100000) return `₹${(rupees / 100000).toFixed(1)}L`;
  if (rupees >= 1000) return `₹${(rupees / 1000).toFixed(1)}k`;
  return `₹${Math.round(rupees)}`;
}

export function SalesOverviewChart({ series = [], period = 'week' }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const safeSeries = useMemo(() => {
    if (series && series.length > 0) return series;
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => ({
      label,
      fullLabel: label,
      salesPaise: 0,
      billsCount: 0,
      isCurrent: false,
    }));
  }, [series]);

  const maxSales = useMemo(() => {
    const peak = Math.max(...safeSeries.map((pt) => pt.salesPaise || 0), 0);
    return peak > 0 ? peak : 100000; // ₹1,000 baseline ceiling when all 0
  }, [safeSeries]);

  const baseY = SVG_H - PAD_BOTTOM;
  const usableH = baseY - PAD_TOP;
  const usableW = SVG_W - PAD_X * 2;

  const coords = useMemo(() => {
    const count = safeSeries.length;
    return safeSeries.map((pt, idx) => {
      const x = count === 1 ? SVG_W / 2 : PAD_X + (idx / (count - 1)) * usableW;
      const ratio = maxSales > 0 ? (pt.salesPaise || 0) / maxSales : 0;
      const y = baseY - ratio * usableH;
      return { ...pt, idx, x, y };
    });
  }, [safeSeries, maxSales, baseY, usableH, usableW]);

  const { linePath, areaPath } = useMemo(
    () => buildSmoothPaths(coords, baseY),
    [coords, baseY]
  );

  // Default highlight: current bucket (today/this month), or latest non-zero bucket
  const defaultActiveIdx = useMemo(() => {
    const curIdx = coords.findIndex((c) => c.isCurrent);
    if (curIdx !== -1) return curIdx;
    for (let i = coords.length - 1; i >= 0; i--) {
      if ((coords[i].salesPaise || 0) > 0) return i;
    }
    return coords.length - 1;
  }, [coords]);

  const activePoint =
    hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[defaultActiveIdx];

  function handlePointerMove(e) {
    if (!coords.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = Math.abs(coords[i].x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
  }

  // Axis labels: show all for week/year, sparse ticks for month (28-31 days)
  const axisLabels = useMemo(() => {
    if (period !== 'month') {
      return coords.map((c) => ({ idx: c.idx, label: c.label, show: true }));
    }
    const lastIdx = coords.length - 1;
    return coords.map((c, idx) => {
      const dayNum = Number(c.label);
      const show = idx === 0 || idx === lastIdx || dayNum % 5 === 0;
      return { idx, label: c.label, show };
    });
  }, [coords, period]);

  const peakPoint = useMemo(() => {
    let best = null;
    for (const c of coords) {
      if ((c.salesPaise || 0) > 0 && (!best || c.salesPaise > best.salesPaise)) {
        best = c;
      }
    }
    return best;
  }, [coords]);

  return (
    <div className="w-full relative mt-2 select-none">
      {/* Interactive Floating Readout */}
      {activePoint && (
        <div className="flex items-center justify-between text-[11px] mb-2 px-1">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-[#B6F23B] animate-pulse" />
            <span className="font-semibold text-white">
              {activePoint.fullLabel || activePoint.label}
            </span>
            <span className="text-[#9BA79A]">
              · {activePoint.billsCount || 0} bill{activePoint.billsCount === 1 ? '' : 's'}
            </span>
          </div>
          <span className="font-mono font-bold text-[#B6F23B]">
            {formatINR(activePoint.salesPaise || 0)}
          </span>
        </div>
      )}

      <div
        className="w-full h-40 sm:h-48 relative cursor-crosshair"
        onMouseMove={handlePointerMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Subtle Y-Axis Scale Labels */}
        <div className="pointer-events-none absolute left-1 top-1 bottom-2 flex flex-col justify-between text-[9px] font-mono text-[#9BA79A]/70 z-10">
          <span>{formatCompactINR(maxSales)}</span>
          <span>{formatCompactINR(Math.round(maxSales / 2))}</span>
          <span>₹0</span>
        </div>

        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible"
        >
          <defs>
            <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#B6F23B" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#B6F23B" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Subtle Horizontal Grid Lines */}
          <line
            x1={PAD_X}
            y1={PAD_TOP}
            x2={SVG_W - PAD_X}
            y2={PAD_TOP}
            stroke="rgba(255,255,255,0.05)"
            strokeDasharray="4 4"
          />
          <line
            x1={PAD_X}
            y1={PAD_TOP + usableH / 2}
            x2={SVG_W - PAD_X}
            y2={PAD_TOP + usableH / 2}
            stroke="rgba(255,255,255,0.05)"
            strokeDasharray="4 4"
          />
          <line
            x1={PAD_X}
            y1={baseY}
            x2={SVG_W - PAD_X}
            y2={baseY}
            stroke="rgba(255,255,255,0.08)"
          />

          {/* Vertical Hover / Active Crosshair */}
          {activePoint && (
            <line
              x1={activePoint.x}
              y1={PAD_TOP}
              x2={activePoint.x}
              y2={baseY}
              stroke="rgba(182, 242, 59, 0.35)"
              strokeWidth="1.2"
              strokeDasharray="3 3"
              className="transition-all duration-150"
            />
          )}

          {/* Area Fill */}
          <path
            d={areaPath}
            fill="url(#salesGradient)"
            className="transition-all duration-500 ease-out"
          />

          {/* Main Glowing Curve */}
          <path
            d={linePath}
            fill="none"
            stroke="#B6F23B"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-all duration-500 ease-out"
          />

          {/* Non-zero point dots */}
          {coords.map(
            (pt) =>
              (pt.salesPaise || 0) > 0 && (
                <circle
                  key={pt.dateKey || pt.idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={activePoint?.idx === pt.idx ? 5.5 : 3.5}
                  fill="#B6F23B"
                  stroke="#050805"
                  strokeWidth="2"
                  className="transition-all duration-300 ease-out"
                />
              )
          )}

          {/* Active Point Outer Pulse Ring */}
          {activePoint && (
            <g className="transition-all duration-200 ease-out">
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="10"
                fill="rgba(182, 242, 59, 0.16)"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="5"
                fill="#B6F23B"
                stroke="#050805"
                strokeWidth="2.5"
              />
            </g>
          )}

          {/* Peak Badge Marker (if distinct from activePoint) */}
          {peakPoint && peakPoint.idx !== activePoint?.idx && (
            <circle
              cx={peakPoint.x}
              cy={peakPoint.y}
              r="4"
              fill="#FFFFFF"
              stroke="#050805"
              strokeWidth="2"
            />
          )}
        </svg>
      </div>

      {/* X-Axis Labels */}
      <div className="flex justify-between text-[10px] font-semibold text-[#9BA79A] mt-2 px-1">
        {axisLabels.map((item) => (
          <button
            key={item.idx}
            type="button"
            onMouseEnter={() => setHoverIdx(item.idx)}
            onClick={() => setHoverIdx(item.idx)}
            className={`transition-colors ${
              activePoint?.idx === item.idx ? 'text-[#B6F23B] font-bold' : 'text-[#9BA79A]'
            } ${item.show ? 'opacity-100' : 'opacity-0 pointer-events-none hidden sm:inline'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
