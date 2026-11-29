import { motion } from 'motion/react';
import type { AqiCategoryInfo, AqiStandard, LanguageCode } from '../types/air';
import { getStandardLegend, getStandardMeta } from '../lib/aqi';

interface AqiGaugeProps {
  value: number | null;
  standard: AqiStandard;
  category: AqiCategoryInfo;
  lang?: LanguageCode;
  size?: 'lg' | 'sm';
  showScale?: boolean;
}

export function AqiGauge({
  value,
  standard,
  category,
  lang = 'en',
  size = 'lg',
  showScale = true,
}: AqiGaugeProps) {
  const meta = getStandardMeta(standard);
  const legend = getStandardLegend(standard);
  const maxVal = meta.maxScale;
  const clamped = value === null ? 0 : Math.min(Math.max(value, 0), maxVal);
  const ratio = clamped / maxVal;

  const isLarge = size === 'lg';
  const dim = isLarge ? 236 : 124;
  const stroke = isLarge ? 13 : 9;
  const radius = (dim - stroke * 2 - 14) / 2;
  const center = dim / 2;

  // 240-degree sweep gauge from 150deg to 390deg
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const arcLength = circumference * arcFraction;
  const filledLength = arcLength * ratio;

  // Calibrated tick marks along the 240-degree sweep
  const tickCount = isLarge ? 25 : 13;
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const frac = i / (tickCount - 1);
    const angleDeg = 150 + frac * 240;
    const rad = (angleDeg * Math.PI) / 180;
    const isMajor = i % 6 === 0;
    const outerR = radius + stroke / 2 + (isLarge ? 7 : 4);
    const innerR = outerR - (isMajor ? (isLarge ? 6 : 3.5) : isLarge ? 3 : 2);
    return {
      x1: center + Math.cos(rad) * innerR,
      y1: center + Math.sin(rad) * innerR,
      x2: center + Math.cos(rad) * outerR,
      y2: center + Math.sin(rad) * outerR,
      isMajor,
      active: frac <= ratio && value !== null,
    };
  });

  // Indicator dot position at arc tip
  const tipAngleDeg = 150 + ratio * 240;
  const tipRad = (tipAngleDeg * Math.PI) / 180;
  const tipX = center + Math.cos(tipRad) * radius;
  const tipY = center + Math.sin(tipRad) * radius;

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative inline-flex items-center justify-center select-none shrink-0"
        style={{ width: dim, height: dim }}
        role="img"
        aria-label={
          value !== null
            ? `${meta.name}: ${value}, ${lang === 'hi' ? category.labelHi : category.label}`
            : `${meta.name}: ${lang === 'hi' ? 'डेटा उपलब्ध नहीं' : 'Data unavailable'}`
        }
      >
        {/* Subtle atmospheric halo behind instrument */}
        {isLarge && value !== null && (
          <div
            aria-hidden="true"
            className="absolute inset-6 rounded-full opacity-[0.14] dark:opacity-[0.18] blur-2xl pointer-events-none transition-colors duration-500"
            style={{ backgroundColor: category.color }}
          />
        )}

        <svg
          width={dim}
          height={dim}
          viewBox={`0 0 ${dim} ${dim}`}
          aria-hidden="true"
          focusable="false"
          className="overflow-visible relative z-10"
        >
          {/* Outer calibrated graduations */}
          {ticks.map((tick, idx) => (
            <line
              key={idx}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={tick.active ? category.color : 'currentColor'}
              strokeWidth={tick.isMajor ? 1.5 : 1}
              strokeLinecap="round"
              className={
                tick.active
                  ? 'opacity-80'
                  : 'text-[#142A22]/15 dark:text-[#F2F6EF]/15'
              }
            />
          ))}

          {/* Track arc */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(150 ${center} ${center})`}
            className="text-[#142A22]/[0.08] dark:text-[#F2F6EF]/[0.08]"
          />

          {/* Active AQI arc */}
          <motion.circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={category.color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
            initial={{ strokeDashoffset: arcLength }}
            animate={{ strokeDashoffset: arcLength - filledLength }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            transform={`rotate(150 ${center} ${center})`}
          />

          {/* Calibrated pointer tip */}
          {value !== null && isLarge && (
            <motion.circle
              cx={tipX}
              cy={tipY}
              r={4.5}
              fill="var(--vayu-surface)"
              stroke={category.color}
              strokeWidth={2.5}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.3 }}
            />
          )}
        </svg>

        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center text-center pt-3 z-20"
        >
          <span className="text-[11px] font-medium tracking-wide text-[var(--vayu-muted)]">
            {meta.shortName}
          </span>
          <motion.span
            key={value ?? 'na'}
            initial={{ opacity: 0.4, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className={`font-display font-bold font-mono-num leading-none mt-1.5 ${
              isLarge ? 'text-[3.35rem] tracking-[-0.04em]' : 'text-2xl'
            }`}
            style={{ color: value !== null ? 'var(--vayu-text)' : 'var(--vayu-muted)' }}
          >
            {value !== null ? value : '—'}
          </motion.span>
          <span
            className={`mt-2.5 font-semibold leading-tight max-w-[148px] ${
              isLarge ? 'text-sm' : 'text-[11px]'
            }`}
            style={{ color: category.color }}
          >
            {lang === 'hi' ? category.labelHi : category.label}
          </span>
        </div>
      </div>

      {/* Calibrated Standard Spectrum Bar with Exact Position Marker */}
      {isLarge && showScale && (
        <div className="w-full max-w-[236px] -mt-2 space-y-1.5">
          <div className="relative flex items-center gap-1 h-1.5">
            {legend.map((band) => (
              <div
                key={band.range}
                title={`${band.label} (${band.range})`}
                className="h-full flex-1 rounded-full transition-opacity duration-300"
                style={{
                  backgroundColor: band.color,
                  opacity: band.level === category.level ? 1 : 0.25,
                }}
              />
            ))}
            {value !== null && (
              <span
                aria-hidden="true"
                className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[var(--vayu-surface)] border-2 transition-all duration-500"
                style={{
                  left: `calc(${Math.min(Math.max(ratio * 100, 2), 98)}% - 5px)`,
                  borderColor: category.color,
                }}
              />
            )}
          </div>
          <div className="flex justify-between text-[10px] font-mono-num text-[var(--vayu-muted)]">
            <span>0</span>
            <span>{Math.round(maxVal / 2)}</span>
            <span>{maxVal}+</span>
          </div>
        </div>
      )}
    </div>
  );
}
