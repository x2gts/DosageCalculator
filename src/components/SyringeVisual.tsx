import type { SyringeCapacity } from '../types';
import { formatNumber } from '../utils/calculations';

interface SyringeVisualProps {
  units: number;
  volumeMl: number;
  capacity: SyringeCapacity;
  valid: boolean;
}

export function SyringeVisual({ units, volumeMl, capacity, valid }: SyringeVisualProps) {
  const isOverflow = valid && units > capacity;
  const clampedUnits = valid ? Math.max(0, Math.min(units, capacity)) : 0;
  const fillRatio = clampedUnits / capacity;

  // SVG coordinate constants
  const barrelLeft = 104;
  const barrelWidth = 430;
  const barrelRight = barrelLeft + barrelWidth;
  const barrelTop = 66;
  const barrelHeight = 62;
  const barrelBottom = barrelTop + barrelHeight;

  const fillWidth = fillRatio * barrelWidth;
  const plungerEdgeX = barrelLeft + fillWidth;

  // Tick configuration depending on syringe capacity (all U-100: 100 units = 1 mL)
  const majorStep = capacity === 100 ? 10 : 5;
  const minorStep = capacity === 100 ? 2 : 1;
  const mediumStep = capacity === 100 ? 5 : 5;

  const ticks: Array<{ u: number; kind: 'major' | 'medium' | 'minor' }> = [];
  for (let u = 0; u <= capacity; u += minorStep) {
    if (u % majorStep === 0) {
      ticks.push({ u, kind: 'major' });
    } else if (u % mediumStep === 0) {
      ticks.push({ u, kind: 'medium' });
    } else {
      ticks.push({ u, kind: 'minor' });
    }
  }

  // Keep callout badge within SVG bounds
  const badgeWidth = 176;
  const badgeCenterX = Math.max(
    barrelLeft + badgeWidth / 2 - 20,
    Math.min(barrelRight - badgeWidth / 2 + 20, plungerEdgeX)
  );

  const liquidColor = isOverflow ? '#EF4444' : '#0D9488';
  const liquidHighlight = isOverflow ? '#FCA5A5' : '#5EEAD4';

  return (
    <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-bold tracking-wide text-teal-800 uppercase border border-teal-200">
            U-100 Syringe Guide
          </span>
          <span className="text-sm font-medium text-slate-600">
            {capacity} units ({formatNumber(capacity / 100, 1)} mL) max
          </span>
        </div>
        <span className="text-xs font-semibold text-slate-500">100 units = 1.0 mL</span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox="0 0 680 185"
          className="h-auto w-full min-w-[460px]"
          role="img"
          aria-label={
            valid
              ? `U-100 insulin syringe showing ${formatNumber(units, 1)} units (${formatNumber(volumeMl, 3)} millilitres) on a ${capacity}-unit syringe`
              : `Empty ${capacity}-unit U-100 insulin syringe`
          }
        >
          {/* Pointer badge at plunger leading edge */}
          {valid && (
            <g>
              <rect
                x={badgeCenterX - badgeWidth / 2}
                y={8}
                width={badgeWidth}
                height={34}
                rx={10}
                fill={isOverflow ? '#B91C1C' : '#0F766E'}
              />
              <text
                x={badgeCenterX}
                y={29}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="13.5"
                fontWeight="700"
              >
                {isOverflow
                  ? `OVERFLOW: ${formatNumber(units, 1)} U`
                  : `Draw to ${formatNumber(units, 1)} units`}
              </text>
              <line
                x1={plungerEdgeX}
                y1={42}
                x2={plungerEdgeX}
                y2={barrelTop - 2}
                stroke={isOverflow ? '#B91C1C' : '#0F766E'}
                strokeWidth="2.5"
                strokeDasharray="4 3"
              />
              <polygon
                points={`${plungerEdgeX - 6},${barrelTop - 8} ${plungerEdgeX + 6},${barrelTop - 8} ${plungerEdgeX},${barrelTop - 1}`}
                fill={isOverflow ? '#B91C1C' : '#0F766E'}
              />
            </g>
          )}

          {/* Needle tip (left) */}
          <line
            x1="12"
            y1={barrelTop + barrelHeight / 2}
            x2="66"
            y2={barrelTop + barrelHeight / 2}
            stroke="#64748B"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Needle hub (orange cap typical of U-100 insulin syringes) */}
          <rect
            x="66"
            y={barrelTop + 17}
            width="24"
            height={barrelHeight - 34}
            rx="4"
            fill="#F97316"
            stroke="#C2410C"
            strokeWidth="1.5"
          />
          <rect
            x="90"
            y={barrelTop + 10}
            width="14"
            height={barrelHeight - 20}
            rx="2"
            fill="#E2E8F0"
            stroke="#94A3B8"
            strokeWidth="1.5"
          />

          {/* Syringe barrel background */}
          <rect
            x={barrelLeft}
            y={barrelTop}
            width={barrelWidth}
            height={barrelHeight}
            rx="4"
            fill="var(--subtle)"
            stroke="var(--muted)"
            strokeWidth="1.8"
          />

          {/* Liquid fill inside barrel */}
          {valid && fillWidth > 0 && (
            <g>
              <rect
                x={barrelLeft + 1}
                y={barrelTop + 2}
                width={Math.max(0, fillWidth - 1)}
                height={barrelHeight - 4}
                fill={liquidColor}
                fillOpacity="0.28"
              />
              <rect
                x={barrelLeft + 1}
                y={barrelTop + 6}
                width={Math.max(0, fillWidth - 1)}
                height={10}
                fill={liquidHighlight}
                fillOpacity="0.45"
              />
            </g>
          )}

          {/* Plunger rod extending to the right */}
          <rect
            x={plungerEdgeX + 18}
            y={barrelTop + barrelHeight / 2 - 7}
            width={Math.max(24, 650 - (plungerEdgeX + 18))}
            height="14"
            rx="3"
            fill="#CBD5E1"
            stroke="#64748B"
            strokeWidth="1.5"
          />
          {/* Plunger thumb pad */}
          <rect
            x="646"
            y={barrelTop + 4}
            width="14"
            height={barrelHeight - 8}
            rx="4"
            fill="#94A3B8"
            stroke="#475569"
            strokeWidth="1.5"
          />

          {/* Rubber plunger stopper (leading edge aligns EXACTLY with plungerEdgeX) */}
          <g>
            <rect
              x={plungerEdgeX}
              y={barrelTop + 3}
              width="18"
              height={barrelHeight - 6}
              rx="3"
              fill="#1E293B"
            />
            {/* Highlight line on leading edge so user knows exactly where to align */}
            <line
              x1={plungerEdgeX}
              y1={barrelTop + 2}
              x2={plungerEdgeX}
              y2={barrelBottom - 2}
              stroke={isOverflow ? '#EF4444' : '#0F766E'}
              strokeWidth="3.5"
            />
          </g>

          {/* Finger flange at right end of barrel */}
          <rect
            x={barrelRight}
            y={barrelTop - 16}
            width="12"
            height={barrelHeight + 32}
            rx="4"
            fill="#E2E8F0"
            stroke="#475569"
            strokeWidth="2"
          />

          {/* Tick marks and unit numbers */}
          {ticks.map(({ u, kind }) => {
            const x = barrelLeft + (u / capacity) * barrelWidth;
            const tickLen = kind === 'major' ? 22 : kind === 'medium' ? 15 : 9;
            const strokeColor = kind === 'major' ? 'var(--ink)' : 'var(--muted)';
            const strokeW = kind === 'major' ? 1.8 : 1.1;

            return (
              <g key={u}>
                <line
                  x1={x}
                  y1={barrelBottom}
                  x2={x}
                  y2={barrelBottom - tickLen}
                  stroke={strokeColor}
                  strokeWidth={strokeW}
                />
                {kind === 'major' && (
                  <text
                    x={x}
                    y={barrelBottom + 21}
                    textAnchor="middle"
                    fill="var(--ink)"
                    fontSize="12.5"
                    fontWeight="600"
                  >
                    {u}
                  </text>
                )}
              </g>
            );
          })}

          {/* Axis label */}
          <text
            x={barrelLeft + barrelWidth / 2}
            y={175}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="12"
            fontWeight="500"
          >
            Insulin Syringe Markings (U-100 Units)
          </text>
        </svg>
      </div>

      <p className="mt-2 text-xs text-slate-600">
        <strong>How to read:</strong> Pull the plunger back until the{' '}
        <span className="font-semibold text-teal-800">front edge of the black rubber stopper</span>{' '}
        (closest to the needle) lines up directly with the target unit mark.
      </p>
    </div>
  );
}
