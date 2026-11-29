import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { jsPDF } from 'jspdf';
import {
  Check,
  Copy,
  Download,
  Info,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SectionSurface,
} from '../ui/Primitives';
import {
  formatShortDate,
  getAqiCategory,
  getAqiValueForStandard,
  getPrimaryPollutant,
  getStandardLegend,
  getStandardMeta,
} from '../../lib/aqi';
import { copyTextToClipboard } from '../../lib/clipboard';
import { t } from '../../lib/i18n';
import type {
  AirQualityDataset,
  CityLocation,
  UserSettings,
} from '../../types/air';

interface ReportsSectionProps {
  dataset: AirQualityDataset | null;
  favourites: CityLocation[];
  completedTodayCount: number;
  completedGreenCount: number;
  settings: UserSettings;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function ReportsSection({
  dataset,
  favourites,
  completedTodayCount,
  completedGreenCount,
  settings,
  onNotify,
}: ReportsSectionProps) {
  const [copied, setCopied] = useState(false);

  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);
  const lang = settings.language;
  const legend = getStandardLegend(standard);

  const weeklyReport = useMemo(() => {
    if (!dataset) return [];
    const pastHours = dataset.hourly.filter((h) => !h.isForecast);
    const byDay = new Map<
      string,
      { aqis: number[]; pm25s: number[]; pm10s: number[]; no2s: number[]; o3s: number[] }
    >();

    pastHours.forEach((pt) => {
      const dayKey = pt.time.split('T')[0];
      if (!byDay.has(dayKey)) {
        byDay.set(dayKey, { aqis: [], pm25s: [], pm10s: [], no2s: [], o3s: [] });
      }
      const bucket = byDay.get(dayKey)!;
      const aqi = getAqiValueForStandard(pt, standard);
      if (aqi !== null) bucket.aqis.push(aqi);
      if (pt.pm2_5 !== null) bucket.pm25s.push(pt.pm2_5);
      if (pt.pm10 !== null) bucket.pm10s.push(pt.pm10);
      if (pt.nitrogen_dioxide !== null) bucket.no2s.push(pt.nitrogen_dioxide);
      if (pt.ozone !== null) bucket.o3s.push(pt.ozone);
    });

    const avg = (arr: number[]) =>
      arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([dateKey, b]) => {
        const avgAqi = b.aqis.length ? Math.round(b.aqis.reduce((x, y) => x + y, 0) / b.aqis.length) : null;
        const peakAqi = b.aqis.length ? Math.max(...b.aqis) : null;
        return {
          dateKey,
          label: formatShortDate(`${dateKey}T00:00`),
          avgAqi,
          peakAqi,
          avgPm25: avg(b.pm25s),
          avgPm10: avg(b.pm10s),
          avgNo2: avg(b.no2s),
          avgO3: avg(b.o3s),
          color: getAqiCategory(avgAqi, standard).color,
        };
      });
  }, [dataset, standard]);

  const categoryDistribution = useMemo(() => {
    if (!dataset) return [];
    const pastHours = dataset.hourly.filter((h) => !h.isForecast);
    const counts = new Map<number, number>();
    let total = 0;

    pastHours.forEach((pt) => {
      const aqi = getAqiValueForStandard(pt, standard);
      if (aqi === null) return;
      const lvl = getAqiCategory(aqi, standard).level;
      counts.set(lvl, (counts.get(lvl) || 0) + 1);
      total += 1;
    });

    return legend.map((band) => {
      const hrs = counts.get(band.level) || 0;
      return {
        label: band.label,
        range: band.range,
        color: band.color,
        hours: hrs,
        pct: total > 0 ? Math.round((hrs / total) * 100) : 0,
      };
    });
  }, [dataset, standard, legend]);

  const pollutantComparison = useMemo(() => {
    if (!dataset) return [];
    const pastHours = dataset.hourly.filter((h) => !h.isForecast);
    const mean = (vals: Array<number | null>) => {
      const clean = vals.filter((v): v is number => v !== null);
      if (!clean.length) return null;
      return Number((clean.reduce((a, b) => a + b, 0) / clean.length).toFixed(1));
    };
    return [
      { name: 'PM2.5', value: mean(pastHours.map((h) => h.pm2_5)) },
      { name: 'PM10', value: mean(pastHours.map((h) => h.pm10)) },
      { name: 'O₃', value: mean(pastHours.map((h) => h.ozone)) },
      { name: 'NO₂', value: mean(pastHours.map((h) => h.nitrogen_dioxide)) },
      { name: 'SO₂', value: mean(pastHours.map((h) => h.sulphur_dioxide)) },
    ].filter((r) => r.value !== null);
  }, [dataset]);

  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, standard) : null;
  const currentCat = getAqiCategory(currentAqi, standard);
  const primary = dataset ? getPrimaryPollutant(dataset.current.pollutants, standard) : null;

  const weekAvgAqi = useMemo(() => {
    const valid = weeklyReport.map((d) => d.avgAqi).filter((v): v is number => v !== null);
    if (!valid.length) return null;
    return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
  }, [weeklyReport]);

  const weekPeakAqi = useMemo(() => {
    const valid = weeklyReport.map((d) => d.peakAqi).filter((v): v is number => v !== null);
    if (!valid.length) return null;
    return Math.max(...valid);
  }, [weeklyReport]);

  const handleExportPdf = () => {
    if (!dataset) {
      onNotify('Wait for live air quality data to load before exporting.', 'error');
      return;
    }
    try {
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const margin = 44;
      let y = 52;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('VayuAI — Air Quality & Personal Insights Report', margin, y);
      y += 20;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(90, 105, 98);
      doc.text(
        `Location: ${dataset.location.name}, ${dataset.location.country}  |  Standard: ${standardMeta.name}`,
        margin,
        y
      );
      y += 14;
      doc.text(`Generated: ${new Date().toLocaleString()}  |  Source: ${dataset.source.provider}`, margin, y);
      y += 24;

      doc.setTextColor(20, 42, 34);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('1. Current Air Snapshot', margin, y);
      y += 18;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.text(
        `Current ${standardMeta.shortName}: ${currentAqi ?? 'N/A'} (${currentCat.label})   |   Primary Pollutant: ${primary?.formula || 'N/A'}`,
        margin,
        y
      );
      y += 16;
      doc.text(
        `PM2.5: ${dataset.current.pollutants.pm2_5 ?? 'N/A'} ug/m3  |  PM10: ${dataset.current.pollutants.pm10 ?? 'N/A'} ug/m3  |  O3: ${dataset.current.pollutants.ozone ?? 'N/A'} ug/m3  |  NO2: ${dataset.current.pollutants.nitrogen_dioxide ?? 'N/A'} ug/m3`,
        margin,
        y
      );
      y += 18;
      const recLines = doc.splitTextToSize(`Guidance: ${currentCat.recommendation}`, 505);
      doc.text(recLines, margin, y);
      y += recLines.length * 14 + 16;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('2. Past 7-Day Daily Summary (Modelled Data)', margin, y);
      y += 18;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      weeklyReport.forEach((day) => {
        doc.text(
          `${day.label} (${day.dateKey}): Avg ${standardMeta.shortName} ${day.avgAqi ?? 'N/A'} | Peak ${day.peakAqi ?? 'N/A'} | Avg PM2.5 ${day.avgPm25 ?? 'N/A'} ug/m3`,
          margin,
          y
        );
        y += 15;
      });

      y += 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('3. Personal Activity & Saved Locations', margin, y);
      y += 18;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(`Today's daily actions completed: ${completedTodayCount}`, margin, y);
      y += 15;
      doc.text(`Weekly green lifestyle habits completed: ${completedGreenCount}`, margin, y);
      y += 15;
      const favLines = doc.splitTextToSize(
        `Saved cities: ${favourites.map((f) => f.name).join(', ') || 'None'}`,
        505
      );
      doc.text(favLines, margin, y);
      y += favLines.length * 14 + 14;

      doc.setFontSize(8.5);
      doc.setTextColor(110, 120, 115);
      const discLines = doc.splitTextToSize(
        `Disclaimer: ${dataset.source.disclaimer} VayuAI provides environmental awareness guidance and does not replace professional medical advice.`,
        505
      );
      doc.text(discLines, margin, y);

      const safeFileCity =
        dataset.location.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'city';
      doc.save(`vayuai-report-${safeFileCity}.pdf`);
      onNotify('Exported PDF air quality report.', 'success');
    } catch {
      onNotify('Could not generate PDF report in this browser.', 'error');
    }
  };

  const handleCopySummary = async () => {
    if (!dataset) return;
    const summary = [
      `VayuAI Weekly Air Report — ${dataset.location.name}`,
      `Standard: ${standardMeta.name}`,
      `Current AQI: ${currentAqi ?? 'N/A'} (${currentCat.label})`,
      `7-Day Avg AQI: ${weekAvgAqi ?? 'N/A'} | 7-Day Peak: ${weekPeakAqi ?? 'N/A'}`,
      `Personal actions completed today: ${completedTodayCount} | Green habits: ${completedGreenCount}`,
      `Data source: Open-Meteo Air Quality API (7-day modelled history).`,
    ].join('\n');

    const ok = await copyTextToClipboard(summary);
    if (ok) {
      setCopied(true);
      onNotify('Copied report summary to clipboard.', 'success');
      setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify('Could not access clipboard.', 'error');
    }
  };

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={
          <span>
            {dataset?.location.name || t(lang, 'Your City', 'आपका शहर')} ·{' '}
            {t(lang, 'Verified 7-Day Modelled History', 'सत्यापित 7-दिवसीय मॉडल इतिहास')}
          </span>
        }
        title={t(lang, 'Reports & Insights', 'रिपोर्ट व विश्लेषण')}
        subtitle={t(
          lang,
          'Weekly trend analysis, pollutant averages, category distributions, and exportable PDF briefings powered by real Open-Meteo history.',
          'Open-Meteo के 7-दिवसीय वास्तविक इतिहास पर आधारित साप्ताहिक रुझान, प्रदूषक औसत और PDF रिपोर्ट।'
        )}
        actions={
          <>
            <SecondaryButton type="button" onClick={handleCopySummary} disabled={!dataset}>
              {copied ? <Check className="w-4 h-4 text-[var(--vayu-accent)]" /> : <Copy className="w-4 h-4" />}
              {copied ? t(lang, 'Copied', 'कॉपी हुआ') : t(lang, 'Shareable Summary', 'सारांश कॉपी करें')}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={handleExportPdf} disabled={!dataset}>
              <Download className="w-4 h-4" />
              {t(lang, 'Export PDF', 'PDF डाउनलोड करें')}
            </PrimaryButton>
          </>
        }
      />

      {/* Unified 4-Column KPI Strip (Replaces 4 Separate Metric Boxes) */}
      <SectionSurface padding="none" className="overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--vayu-border)]">
          <div className="p-5 sm:p-6">
            <div className="text-xs text-[var(--vayu-muted)]">7-Day Average ({standardMeta.shortName})</div>
            <div className="mt-2 font-display text-3xl font-bold font-mono-num">
              {weekAvgAqi ?? '—'}
            </div>
            <div className="text-xs text-[var(--vayu-muted)] mt-1">
              {weekAvgAqi !== null ? getAqiCategory(weekAvgAqi, standard).label : 'No history'}
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="text-xs text-[var(--vayu-muted)]">7-Day Peak Hour</div>
            <div className="mt-2 font-display text-3xl font-bold font-mono-num">
              {weekPeakAqi ?? '—'}
            </div>
            <div className="text-xs text-[var(--vayu-muted)] mt-1">Highest modelled hour</div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Actions Completed</div>
            <div className="mt-2 font-display text-3xl font-bold font-mono-num text-[var(--vayu-accent)]">
              {completedTodayCount + completedGreenCount}
            </div>
            <div className="text-xs text-[var(--vayu-muted)] mt-1">
              {completedTodayCount} today · {completedGreenCount} green habits
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Saved Locations</div>
            <div className="mt-2 font-display text-3xl font-bold font-mono-num">
              {favourites.length}
            </div>
            <div className="text-xs text-[var(--vayu-muted)] mt-1 truncate">
              {favourites.map((f) => f.name).join(', ')}
            </div>
          </div>
        </div>
      </SectionSurface>

      {/* 7-Day Daily Trend Chart + 7-Day Pollutant Means */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <SectionSurface className="lg:col-span-7">
          <h2 className="font-display text-lg font-semibold tracking-tight">7-Day Daily Average AQI</h2>
          <p className="text-xs text-[var(--vayu-muted)] mt-1 mb-5">
            Computed directly from Open-Meteo past 7-day hourly records ({standardMeta.shortName}).
          </p>
          <div className="h-64 w-full">
            {weeklyReport.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[var(--vayu-muted)]">
                Historical data unavailable for this location.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyReport} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    strokeOpacity={0.45}
                    stroke="currentColor"
                    className="text-[#142A22]/10 dark:text-[#F2F6EF]/10"
                  />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'var(--vayu-elevated)', opacity: 0.4 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as (typeof weeklyReport)[number];
                      return (
                        <div className="vayu-popover rounded-xl px-3.5 py-2.5 text-xs font-mono-num">
                          <div className="font-semibold text-[var(--vayu-text)]">{row.dateKey}</div>
                          <div className="mt-1 text-[var(--vayu-muted)]">Daily Avg: <strong className="text-[var(--vayu-text)]">{row.avgAqi ?? '—'}</strong></div>
                          <div className="text-[var(--vayu-muted)]">Daily Peak: <strong className="text-[var(--vayu-text)]">{row.peakAqi ?? '—'}</strong></div>
                          <div className="text-[var(--vayu-muted)]">Avg PM2.5: {row.avgPm25 ?? '—'} µg/m³</div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="avgAqi" radius={[7, 7, 0, 0]} maxBarSize={42}>
                    {weeklyReport.map((entry) => (
                      <Cell key={entry.dateKey} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </SectionSurface>

        <SectionSurface className="lg:col-span-5">
          <h2 className="font-display text-lg font-semibold tracking-tight">7-Day Mean Pollutants</h2>
          <p className="text-xs text-[var(--vayu-muted)] mt-1 mb-5">
            Average hourly concentrations (µg/m³) over the past 7 days.
          </p>
          <div className="h-64 w-full">
            {pollutantComparison.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[var(--vayu-muted)]">
                Pollutant history unavailable for this location.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pollutantComparison} layout="vertical" margin={{ top: 4, right: 18, left: 6, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    horizontal={false}
                    strokeOpacity={0.45}
                    stroke="currentColor"
                    className="text-[#142A22]/10 dark:text-[#F2F6EF]/10"
                  />
                  <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: 'var(--vayu-text)' }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip
                    cursor={{ fill: 'var(--vayu-elevated)', opacity: 0.4 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as { name: string; value: number | null };
                      return (
                        <div className="vayu-popover rounded-xl px-3.5 py-2 text-xs font-mono-num">
                          <div className="font-semibold text-[var(--vayu-text)]">{row.name}</div>
                          <div className="text-[var(--vayu-muted)] mt-0.5">
                            7-Day Mean: <strong className="text-[var(--vayu-text)]">{row.value ?? '—'} µg/m³</strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="value" fill="var(--vayu-accent)" radius={[0, 7, 7, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </SectionSurface>
      </div>

      {/* Category Distribution */}
      <SectionSurface className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight">
            7-Day AQI Category Distribution ({standardMeta.shortName})
          </h2>
          <p className="text-xs text-[var(--vayu-muted)] mt-1">
            Proportion of verified past 7-day hours spent inside each air quality band.
          </p>
        </div>

        <div className="space-y-3.5">
          {categoryDistribution.map((item) => (
            <div key={item.label} className="grid grid-cols-12 items-center gap-3 text-xs">
              <div className="col-span-4 sm:col-span-3 font-medium truncate">
                {item.label}{' '}
                <span className="text-[var(--vayu-muted)] font-mono-num">({item.range})</span>
              </div>
              <div className="col-span-5 sm:col-span-7 h-2 rounded-full bg-[var(--vayu-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                />
              </div>
              <div className="col-span-3 sm:col-span-2 text-right font-mono-num text-[var(--vayu-muted)]">
                {item.hours}h ({item.pct}%)
              </div>
            </div>
          ))}
        </div>
      </SectionSurface>

      <NoticeBar icon={Info} title="Monthly Archive Availability:">
        VayuAI displays verified 7-day modelled history from Open-Meteo and never fabricates missing monthly archives when longer series are unavailable.
      </NoticeBar>
    </div>
  );
}
