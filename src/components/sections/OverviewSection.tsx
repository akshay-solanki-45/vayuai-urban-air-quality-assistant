import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock,
  Droplets,
  Info,
  MessageSquareText,
  Plus,
  RefreshCw,
  Thermometer,
  Trash2,
  Wind,
} from 'lucide-react';
import { AqiGauge } from '../AqiGauge';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SectionSurface,
  SegmentedControl,
} from '../ui/Primitives';
import {
  findBestForecastWindow,
  formatHourLabel,
  formatTemperature,
  getAqiCategory,
  getAqiValueForStandard,
  getPollutantMetadata,
  getPrimaryPollutant,
  getStandardMeta,
} from '../../lib/aqi';
import { getGreeting, t } from '../../lib/i18n';
import type {
  AirQualityDataset,
  NavSectionId,
  PollutantReadings,
  UserSettings,
} from '../../types/air';

interface OverviewSectionProps {
  dataset: AirQualityDataset | null;
  loading: boolean;
  error: string | null;
  settings: UserSettings;
  completedActions: Record<string, boolean>;
  customActions: Array<{ id: string; text: string }>;
  onToggleAction: (id: string) => void;
  onAddCustomAction: (text: string) => void;
  onDeleteCustomAction: (id: string) => void;
  onRetry: () => void;
  onNavigate: (section: NavSectionId) => void;
}

type TrendRange = 'past24' | 'next24' | 'combined48';

export function OverviewSection({
  dataset,
  loading,
  error,
  settings,
  completedActions,
  customActions,
  onToggleAction,
  onAddCustomAction,
  onDeleteCustomAction,
  onRetry,
  onNavigate,
}: OverviewSectionProps) {
  const [trendRange, setTrendRange] = useState<TrendRange>('combined48');
  const [newActionInput, setNewActionInput] = useState('');

  const lang = settings.language;
  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);

  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, standard) : null;
  const category = getAqiCategory(currentAqi, standard);
  const primaryPollutant = dataset ? getPrimaryPollutant(dataset.current.pollutants, standard) : null;

  const bestWindow = useMemo(() => {
    if (!dataset) return null;
    return findBestForecastWindow(dataset.hourly, standard, 5, 21, 2);
  }, [dataset, standard]);

  const trendSeries = useMemo(() => {
    if (!dataset) return [];
    const pastPoints = dataset.hourly.filter((h) => !h.isForecast);
    const futurePoints = dataset.hourly.filter((h) => h.isForecast);

    const last24 = pastPoints.slice(-24);
    const next24 = futurePoints.slice(0, 24);

    let selected = last24;
    if (trendRange === 'next24') selected = next24;
    if (trendRange === 'combined48') selected = [...last24, ...next24];

    return selected.map((pt) => {
      const val = getAqiValueForStandard(pt, standard);
      return {
        time: pt.time,
        label: formatHourLabel(pt.time),
        aqi: val,
        pm25: pt.pm2_5,
        pm10: pt.pm10,
        isForecast: pt.isForecast,
        categoryLabel: getAqiCategory(val, standard).label,
      };
    });
  }, [dataset, standard, trendRange]);

  const pollutionTrend = useMemo(() => {
    if (!dataset) return null;
    const future = dataset.hourly.filter((h) => h.isForecast).slice(0, 12);
    const vals = future
      .map((f) => getAqiValueForStandard(f, standard))
      .filter((v): v is number => v !== null);
    if (vals.length < 4 || currentAqi === null) return null;
    const avgLater = Math.round(vals.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, vals.length));
    const diff = avgLater - currentAqi;
    if (diff <= -12) return { direction: 'improving' as const, diff, avgLater };
    if (diff >= 12) return { direction: 'worsening' as const, diff, avgLater };
    return { direction: 'steady' as const, diff, avgLater };
  }, [dataset, standard, currentAqi]);

  const todayActions = useMemo(() => {
    const level = category.level;
    const list: Array<{ id: string; text: string; reason: string }> = [];

    if (level >= 4) {
      list.push({
        id: 'act_mask',
        text: 'Carry a well-fitted N95 or KN95 mask for outdoor commutes',
        reason: `Current ${standardMeta.shortName} is ${currentAqi ?? 'elevated'} (${category.label})`,
      });
      list.push({
        id: 'act_indoor_workout',
        text: 'Move vigorous running or cardio workouts indoors today',
        reason: 'Higher breathing rates draw deeper particulate load outdoors',
      });
    } else if (level === 3) {
      list.push({
        id: 'act_route',
        text: 'Choose lower-traffic backstreets or parks over arterial roads',
        reason: 'Roadside NO₂ and PM2.5 typically spike above citywide averages',
      });
    } else {
      list.push({
        id: 'act_outdoor_walk',
        text: 'Take advantage of favourable air for an outdoor walk or exercise',
        reason: `Modelled conditions currently sit in the ${category.label} range`,
      });
    }

    list.push({
      id: 'act_ventilation',
      text:
        level <= 2
          ? 'Open opposite windows for 15–20 minutes of cross-ventilation'
          : 'Keep exterior windows mostly closed and run kitchen exhaust while cooking',
      reason:
        level <= 2
          ? 'Outdoor air is currently cleaner than stale indoor air'
          : 'Prevents outdoor fine particles from accumulating indoors',
    });

    list.push({
      id: 'act_recheck',
      text: bestWindow
        ? `Target ${bestWindow.label} for essential outdoor errands (forecast ~${bestWindow.avgAqi})`
        : 'Recheck hourly air quality before heading out later today',
      reason: 'Urban pollution shifts significantly with wind speed and traffic peaks',
    });

    if (dataset?.current.pollutants.pm2_5 !== null && (dataset?.current.pollutants.pm2_5 ?? 0) > 35) {
      list.push({
        id: 'act_rinse',
        text: 'Wash face and hands after extended outdoor travel in haze or dust',
        reason: 'Removes settled coarse dust and irritants from skin and eyes',
      });
    }

    return list;
  }, [category, standardMeta.shortName, currentAqi, bestWindow, dataset]);

  const allChecklistItems = [
    ...todayActions.map((a) => ({ ...a, isCustom: false })),
    ...customActions.map((c) => ({ id: c.id, text: c.text, reason: 'Personal reminder', isCustom: true })),
  ];
  const completedCount = allChecklistItems.filter((a) => completedActions[a.id]).length;

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newActionInput.trim();
    if (!trimmed) return;
    onAddCustomAction(trimmed);
    setNewActionInput('');
  };

  if (loading && !dataset) {
    return (
      <div className="space-y-8" aria-busy="true" aria-label="Loading air quality dashboard">
        <div className="pb-6 border-b border-[var(--vayu-border)] flex justify-between items-end">
          <div className="space-y-2.5">
            <div className="h-3.5 w-44 rounded-md vayu-skeleton" />
            <div className="h-8 w-56 rounded-lg vayu-skeleton" />
          </div>
          <div className="hidden sm:flex gap-2.5">
            <div className="h-10 w-28 rounded-xl vayu-skeleton" />
            <div className="h-10 w-36 rounded-xl vayu-skeleton" />
          </div>
        </div>
        <div className="vayu-surface rounded-2xl p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-4 flex justify-center">
            <div className="w-56 h-56 rounded-full vayu-skeleton" />
          </div>
          <div className="lg:col-span-8 space-y-4">
            <div className="h-4 w-40 rounded vayu-skeleton" />
            <div className="h-7 w-4/5 rounded-lg vayu-skeleton" />
            <div className="h-4 w-3/4 rounded vayu-skeleton" />
            <div className="pt-6 grid grid-cols-2 sm:grid-cols-4 gap-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-16 rounded vayu-skeleton" />
                  <div className="h-6 w-20 rounded vayu-skeleton" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="vayu-surface rounded-2xl h-28 vayu-skeleton" />
        <div className="vayu-surface rounded-2xl h-72 vayu-skeleton" />
      </div>
    );
  }

  if (error && !dataset) {
    return (
      <SectionSurface className="text-center max-w-lg mx-auto mt-12 py-12">
        <div className="w-12 h-12 rounded-2xl bg-[#F97316]/12 text-[#F97316] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h2 className="mt-5 font-display text-lg font-semibold tracking-tight">
          {t(lang, 'Air Quality Feed Temporarily Unavailable', 'वायु गुणवत्ता डेटा अस्थायी रूप से अनुपलब्ध है')}
        </h2>
        <p className="mt-2 text-sm text-[var(--vayu-muted)] leading-relaxed">{error}</p>
        <p className="mt-2 text-xs text-[var(--vayu-muted)]">
          VayuAI never displays fabricated live measurements when the environmental feed cannot be reached.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <PrimaryButton type="button" onClick={onRetry}>
            <RefreshCw className="w-4 h-4" />
            {t(lang, 'Retry Live Feed', 'पुनः प्रयास करें')}
          </PrimaryButton>
          <SecondaryButton type="button" onClick={() => onNavigate('explorer')}>
            {t(lang, 'Try Another City', 'दूसरा शहर चुनें')}
          </SecondaryButton>
        </div>
      </SectionSurface>
    );
  }

  const pollutantKeys: Array<keyof PollutantReadings> = [
    'pm2_5',
    'pm10',
    'ozone',
    'nitrogen_dioxide',
    'sulphur_dioxide',
    'carbon_monoxide',
  ];

  const availablePollutants = pollutantKeys.filter(
    (k) => dataset && dataset.current.pollutants[k] !== null
  );

  const forecastBoundaryIndex = trendSeries.findIndex((p) => p.isForecast);
  const forecastBoundaryTime =
    forecastBoundaryIndex > 0 ? trendSeries[forecastBoundaryIndex].time : null;

  const dailyBriefings = [
    {
      label: 'Best Outdoor Window',
      icon: Clock,
      headline: bestWindow ? bestWindow.label : 'No forecast window',
      mono: Boolean(bestWindow),
      detail: bestWindow
        ? `Lowest daytime ${standardMeta.shortName} (~${bestWindow.avgAqi}). Forecast estimate, not a guarantee.`
        : 'Hourly forecast data is currently unavailable.',
    },
    {
      label: 'Exercise Conditions',
      icon: Wind,
      headline:
        category.level <= 2
          ? 'Outdoor Friendly'
          : category.level === 3
            ? 'Moderate & Shorten'
            : 'Prefer Indoors',
      mono: false,
      detail: category.exerciseGuidance,
    },
    {
      label: 'Ventilation Strategy',
      icon: Droplets,
      headline: category.level <= 2 ? 'Open Windows' : 'Keep Mostly Closed',
      mono: false,
      detail: category.ventilationGuidance,
    },
    {
      label: '12-Hour Trend',
      icon:
        pollutionTrend?.direction === 'improving'
          ? ArrowDownRight
          : pollutionTrend?.direction === 'worsening'
            ? ArrowUpRight
            : ArrowRight,
      headline: pollutionTrend
        ? pollutionTrend.direction === 'improving'
          ? 'Expected to Improve'
          : pollutionTrend.direction === 'worsening'
            ? 'Expected to Rise'
            : 'Holding Steady'
        : 'Limited Forecast',
      mono: false,
      detail: pollutionTrend
        ? `Forecast averages ~${pollutionTrend.avgLater} ${standardMeta.shortName} over the next 12 hours.`
        : 'Not enough future hourly points to compute a trend.',
    },
    {
      label: 'Commuting Guidance',
      icon: ArrowRight,
      headline:
        category.level >= 4
          ? 'Cabin Recirculate / N95'
          : category.level === 3
            ? 'Avoid Peak Traffic'
            : 'Walk or Cycle Comfortably',
      mono: false,
      detail:
        category.level >= 4
          ? 'Keep car AC on recirculate or wear a well-sealed N95 on two-wheelers and open transit.'
          : category.level === 3
            ? 'Arterial intersections carry elevated NO₂ and coarse road dust.'
            : 'Clean window to swap short drives for walking, cycling, or public transit.',
    },
    {
      label: 'Primary Concern',
      icon: Info,
      headline: primaryPollutant
        ? `${primaryPollutant.formula} · ${primaryPollutant.value} µg/m³`
        : 'Ambient Air',
      mono: Boolean(primaryPollutant),
      detail: primaryPollutant
        ? getPollutantMetadata(primaryPollutant.key).description
        : 'Monitor hourly shifts through Live Air Quality.',
    },
  ];

  return (
    <div className="space-y-9">
      {/* Unified Editorial Page Header */}
      <PageHeader
        kicker={
          <>
            <span className="font-medium text-[var(--vayu-text)]">
              {dataset?.location.name}
              {dataset?.location.region ? `, ${dataset.location.region}` : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span>{standardMeta.name}</span>
            {dataset?.currentTime && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {t(lang, 'Updated', 'अपडेट')} {dataset.currentTime.replace('T', ' ')}
                </span>
              </>
            )}
          </>
        }
        title={getGreeting(lang)}
        actions={
          <>
            <SecondaryButton type="button" onClick={() => onNavigate('planner')}>
              {t(lang, 'Plan My Day', 'दिन की योजना')}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={() => onNavigate('copilot')}>
              <MessageSquareText className="w-4 h-4" />
              {t(lang, 'Ask Vayu Copilot', 'वायु कोपायलट')}
            </PrimaryButton>
          </>
        }
      />

      {error && dataset && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl border border-[#F97316]/30 bg-[#F97316]/10 text-xs sm:text-sm flex items-center justify-between gap-4"
        >
          <span>Showing previously cached data — refresh failed: {error}</span>
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Signature Hero Air Quality Instrument */}
      <SectionSurface
        ariaLabel="Current Air Quality Overview"
        padding="none"
        className="relative overflow-hidden"
      >
        {/* Subtle restrained top-left atmospheric tint matching exact AQI standard band */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-28 w-80 h-80 rounded-full opacity-[0.07] dark:opacity-[0.11] blur-3xl transition-colors duration-700"
          style={{ backgroundColor: category.color }}
        />

        <div className="relative z-10 p-6 sm:p-8 lg:p-9 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left: Precision Atmospheric Gauge */}
          <div className="lg:col-span-4 flex flex-col items-center justify-center lg:pr-6 lg:border-r lg:border-[var(--vayu-border)]">
            <AqiGauge value={currentAqi} standard={standard} category={category} lang={lang} size="lg" />
          </div>

          {/* Right: Editorial Air Interpretation + Hairline Telemetry Strip */}
          <div className="lg:col-span-8 space-y-6">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[var(--vayu-muted)]">
                <span>{t(lang, 'Live Air Assessment', 'वर्तमान वायु मूल्यांकन')}</span>
                <span aria-hidden="true">·</span>
                <span style={{ color: category.color }} className="font-semibold">
                  {lang === 'hi' ? category.labelHi : category.label}
                </span>
                {dataset?.timezoneAbbreviation && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{dataset.timezoneAbbreviation}</span>
                  </>
                )}
              </div>

              <h2 className="font-display text-xl sm:text-[1.6rem] font-bold tracking-[-0.02em] leading-[1.28] text-[var(--vayu-text)] max-w-2xl">
                {lang === 'hi' ? category.shortInterpretationHi : category.shortInterpretation}
              </h2>

              <p className="text-sm sm:text-[15px] text-[var(--vayu-muted)] leading-relaxed max-w-2xl">
                {lang === 'hi' ? category.recommendationHi : category.recommendation}
              </p>
            </div>

            {/* 4-Column Hairline Telemetry Strip */}
            <div className="pt-6 border-t border-[var(--vayu-border)] grid grid-cols-2 sm:grid-cols-4 gap-6">
              <div>
                <div className="text-xs text-[var(--vayu-muted)]">
                  {t(lang, 'Primary Pollutant', 'प्रमुख प्रदूषक')}
                </div>
                <div className="mt-1.5 font-display font-bold text-xl font-mono-num">
                  {primaryPollutant ? primaryPollutant.formula : '—'}
                </div>
                <div className="text-[11px] text-[var(--vayu-muted)] mt-0.5 truncate">
                  {primaryPollutant ? primaryPollutant.name : 'Not reported'}
                </div>
              </div>

              <div>
                <div className="text-xs text-[var(--vayu-muted)]">PM2.5</div>
                <div className="mt-1.5 font-display font-bold text-xl font-mono-num">
                  {dataset?.current.pollutants.pm2_5 !== null &&
                  dataset?.current.pollutants.pm2_5 !== undefined
                    ? `${dataset.current.pollutants.pm2_5}`
                    : '—'}
                  <span className="text-xs font-normal text-[var(--vayu-muted)] ml-1">µg/m³</span>
                </div>
                <div className="text-[11px] text-[var(--vayu-muted)] mt-0.5">
                  WHO 24h guide: 15 µg/m³
                </div>
              </div>

              <div>
                <div className="text-xs text-[var(--vayu-muted)] flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5" />
                  {t(lang, 'Atmosphere', 'तापमान व नमी')}
                </div>
                <div className="mt-1.5 font-display font-bold text-xl font-mono-num">
                  {formatTemperature(dataset?.weather?.temperature_2m, settings.tempUnit)}
                  {dataset?.weather?.relative_humidity_2m !== null &&
                  dataset?.weather?.relative_humidity_2m !== undefined ? (
                    <span className="text-xs font-normal text-[var(--vayu-muted)] ml-1.5">
                      {dataset.weather.relative_humidity_2m}% RH
                    </span>
                  ) : null}
                </div>
                <div className="text-[11px] text-[var(--vayu-muted)] mt-0.5">
                  {dataset?.weather ? 'Open-Meteo weather' : 'Weather feed paused'}
                </div>
              </div>

              <div>
                <div className="text-xs text-[var(--vayu-muted)] flex items-center gap-1">
                  <Wind className="w-3.5 h-3.5" />
                  {t(lang, 'Surface Wind', 'हवा की गति')}
                </div>
                <div className="mt-1.5 font-display font-bold text-xl font-mono-num">
                  {dataset?.weather?.wind_speed_10m !== null &&
                  dataset?.weather?.wind_speed_10m !== undefined
                    ? `${dataset.weather.wind_speed_10m}`
                    : '—'}
                  <span className="text-xs font-normal text-[var(--vayu-muted)] ml-1">km/h</span>
                </div>
                <div className="text-[11px] text-[var(--vayu-muted)] mt-0.5">
                  {dataset?.weather?.wind_speed_10m !== null &&
                  dataset?.weather?.wind_speed_10m !== undefined
                    ? dataset.weather.wind_speed_10m >= 12
                      ? 'Aids dispersion'
                      : 'Calm; slower clearing'
                    : 'Dispersion data n/a'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Data Provenance Strip */}
        <div className="px-6 sm:px-8 lg:px-9 py-3 border-t border-[var(--vayu-border)] bg-[var(--vayu-subtle)]/75 flex items-center gap-2 text-[11.5px] text-[var(--vayu-muted)]">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>{dataset?.source.disclaimer}</span>
        </div>
      </SectionSurface>

      {/* Today's Air Snapshot — Unified Hairline-Divided Pollutant Spectrum Strip */}
      <section aria-labelledby="pollutant-snapshot-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="pollutant-snapshot-heading" className="font-display text-base font-semibold tracking-tight">
            {t(lang, "Today's Pollutant Concentrations", 'आज के प्रदूषक स्तर')}
          </h2>
          <span className="text-xs text-[var(--vayu-muted)]">
            {t(lang, 'µg/m³ · Open-Meteo model grid · compared against WHO 24h reference', 'सांद्रता µg/m³ में · Open-Meteo मॉडल')}
          </span>
        </div>

        {availablePollutants.length === 0 ? (
          <SectionSurface padding="compact" className="text-sm text-[var(--vayu-muted)]">
            Individual pollutant concentrations were not returned for this timestamp.
          </SectionSurface>
        ) : (
          <SectionSurface padding="none" className="overflow-hidden">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-[var(--vayu-border)]">
              {availablePollutants.map((key) => {
                const meta = getPollutantMetadata(key);
                const val = dataset!.current.pollutants[key] as number;
                const ratioToGuide = Math.min((val / (meta.who24hGuide * 3)) * 100, 100);
                const aboveGuide = val > meta.who24hGuide;
                return (
                  <div
                    key={key}
                    className="p-4 sm:p-5 flex flex-col justify-between hover:bg-[var(--vayu-subtle)]/70 transition-colors"
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display font-bold text-sm">{meta.symbol}</span>
                        <span className="text-[11px] text-[var(--vayu-muted)] truncate">{meta.name}</span>
                      </div>
                      <div className="mt-3 font-mono-num text-2xl font-bold tracking-tight">
                        {val}
                        <span className="text-[11px] font-normal text-[var(--vayu-muted)] ml-1">
                          {meta.unit}
                        </span>
                      </div>
                    </div>
                    <div className="mt-4 space-y-1.5">
                      <div className="h-1 w-full rounded-full bg-[var(--vayu-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.max(ratioToGuide, 6)}%`,
                            backgroundColor: aboveGuide ? '#F97316' : 'var(--vayu-accent)',
                          }}
                        />
                      </div>
                      <div className="text-[11px] text-[var(--vayu-muted)] font-mono-num">
                        {aboveGuide
                          ? `${(val / meta.who24hGuide).toFixed(1)}× WHO guide`
                          : 'Within WHO guide'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionSurface>
        )}
      </section>

      {/* Hourly Air Quality Trend & Forecast Visualization */}
      <SectionSurface ariaLabelledBy="aqi-trend-heading">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 id="aqi-trend-heading" className="font-display text-lg font-semibold tracking-tight">
              {t(lang, 'Hourly Air Quality Trend & Forecast', 'प्रति घंटा वायु गुणवत्ता रुझान और पूर्वानुमान')}
            </h2>
            <p className="text-xs text-[var(--vayu-muted)] mt-1">
              {standardMeta.name} ·{' '}
              {trendRange === 'past24'
                ? 'Past 24 hours modelled baseline'
                : trendRange === 'next24'
                  ? 'Next 24 hours hourly forecast'
                  : 'Past 24h modelled baseline transitioning into next 24h forecast'}
            </p>
          </div>

          <SegmentedControl<TrendRange>
            layoutGroupId="overview-trend"
            ariaLabel="Hourly chart time range"
            value={trendRange}
            onChange={setTrendRange}
            options={[
              { id: 'past24', label: 'Past 24h' },
              { id: 'combined48', label: '48h View' },
              { id: 'next24', label: 'Next 24h' },
            ]}
          />
        </div>

        <div className="h-[300px] w-full" role="region" aria-label="Hourly AQI chart">
          {trendSeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-[var(--vayu-muted)]">
              Hourly data is not available for the selected range.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendSeries} margin={{ top: 14, right: 14, left: -12, bottom: 2 }}>
                <defs>
                  <linearGradient id="vayuAqiGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={category.color} stopOpacity={0.28} />
                    <stop offset="85%" stopColor={category.color} stopOpacity={0.03} />
                    <stop offset="100%" stopColor={category.color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 4"
                  stroke="currentColor"
                  strokeOpacity={0.45}
                  className="text-[#142A22]/10 dark:text-[#F2F6EF]/10"
                  vertical={false}
                />
                <XAxis
                  dataKey="time"
                  tickFormatter={(val: string) => formatHourLabel(val)}
                  tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={30}
                  dy={6}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }}
                  tickLine={false}
                  axisLine={false}
                  width={42}
                />
                <Tooltip
                  cursor={{
                    stroke: 'var(--vayu-border-strong)',
                    strokeWidth: 1,
                    strokeDasharray: '3 3',
                  }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0].payload as (typeof trendSeries)[number];
                    return (
                      <div className="vayu-popover rounded-xl px-3.5 py-2.5 text-xs">
                        <div className="font-semibold text-[var(--vayu-text)]">
                          {row.time.replace('T', ' ')} · {row.isForecast ? 'Forecast' : 'Modelled'}
                        </div>
                        <div className="mt-1.5 space-y-0.5 font-mono-num text-[var(--vayu-muted)]">
                          <div>
                            {standardMeta.shortName}:{' '}
                            <strong className="text-[var(--vayu-text)]">{row.aqi ?? '—'}</strong> ({row.categoryLabel})
                          </div>
                          <div>PM2.5: {row.pm25 !== null ? `${row.pm25} µg/m³` : '—'}</div>
                          <div>PM10: {row.pm10 !== null ? `${row.pm10} µg/m³` : '—'}</div>
                        </div>
                      </div>
                    );
                  }}
                />
                {forecastBoundaryTime && trendRange === 'combined48' && (
                  <ReferenceLine
                    x={forecastBoundaryTime}
                    stroke="var(--vayu-accent)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.8}
                    label={{
                      value: 'Forecast →',
                      position: 'insideTopRight',
                      fill: 'var(--vayu-accent)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="aqi"
                  stroke={category.color}
                  strokeWidth={2.4}
                  fill="url(#vayuAqiGradient)"
                  connectNulls
                  activeDot={{
                    r: 5,
                    strokeWidth: 2.5,
                    stroke: 'var(--vayu-surface)',
                    fill: category.color,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </SectionSurface>

      {/* Editorial Daily Briefing + Personal Action Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Smart Daily Insights as a clean hairline-divided editorial matrix (no 6 repetitive boxes!) */}
        <section aria-labelledby="smart-insights-heading" className="lg:col-span-7 space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="smart-insights-heading" className="font-display text-lg font-semibold tracking-tight">
              {t(lang, 'Smart Daily Briefing', 'स्मार्ट दैनिक सुझाव')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="text-xs font-medium text-[var(--vayu-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              {t(lang, 'Open daily planner', 'पूर्ण योजनाकार देखें')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 pt-4 border-t border-[var(--vayu-border)]">
            {dailyBriefings.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--vayu-muted)]">
                    <Icon className="w-3.5 h-3.5 text-[var(--vayu-accent)] shrink-0" />
                    <span>{item.label}</span>
                  </div>
                  <div
                    className={`font-display font-semibold text-[15px] text-[var(--vayu-text)] ${
                      item.mono ? 'font-mono-num' : ''
                    }`}
                  >
                    {item.headline}
                  </div>
                  <p className="text-xs text-[var(--vayu-muted)] leading-relaxed">{item.detail}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Today's Interactive Actions Checklist */}
        <SectionSurface ariaLabelledBy="todays-actions-heading" className="lg:col-span-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="todays-actions-heading" className="font-display text-base font-semibold tracking-tight">
              {t(lang, "Today's Actions", 'आज के आवश्यक कदम')}
            </h2>
            <span className="text-xs font-mono-num text-[var(--vayu-muted)]">
              {completedCount}/{allChecklistItems.length}
            </span>
          </div>

          <div className="mt-3 h-1 w-full rounded-full bg-[var(--vayu-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--vayu-accent)] transition-all duration-300"
              style={{
                width: `${
                  allChecklistItems.length > 0
                    ? Math.round((completedCount / allChecklistItems.length) * 100)
                    : 0
                }%`,
              }}
            />
          </div>

          <ul className="mt-5 divide-y divide-[var(--vayu-border)]">
            {allChecklistItems.map((item) => {
              const checked = Boolean(completedActions[item.id]);
              return (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleAction(item.id)}
                    className="flex-1 text-left flex items-start gap-3 group cursor-pointer min-w-0"
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all duration-150 ${
                        checked
                          ? 'bg-[var(--vayu-accent)] border-[var(--vayu-accent)] text-white dark:text-[#071B17]'
                          : 'border-[var(--vayu-border-strong)] group-hover:border-[var(--vayu-accent)]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-sm font-medium leading-snug transition-colors ${
                          checked ? 'line-through text-[var(--vayu-muted)]' : 'text-[var(--vayu-text)]'
                        }`}
                      >
                        {item.text}
                      </span>
                      <span className="block text-xs text-[var(--vayu-muted)] mt-0.5">
                        {item.reason}
                      </span>
                    </span>
                  </button>
                  {item.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomAction(item.id)}
                      aria-label={`Remove ${item.text}`}
                      className="p-1.5 rounded-lg text-[var(--vayu-muted)] hover:text-[#EF4444] hover:bg-[var(--vayu-elevated)] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <form
            onSubmit={handleCustomSubmit}
            className="mt-5 pt-4 border-t border-[var(--vayu-border)] flex gap-2"
          >
            <label htmlFor="custom-action-input" className="sr-only">
              Add personal daily air action
            </label>
            <input
              id="custom-action-input"
              type="text"
              value={newActionInput}
              onChange={(e) => setNewActionInput(e.target.value)}
              placeholder={t(lang, 'Add a personal reminder…', 'अपना रिमाइंडर जोड़ें…')}
              maxLength={120}
              className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] text-sm placeholder:text-[var(--vayu-muted)]"
            />
            <button
              type="submit"
              className="vayu-pressable h-9 px-3.5 rounded-xl bg-[var(--vayu-elevated)] hover:bg-[var(--vayu-accent)] hover:text-white dark:hover:text-[#071B17] text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>
        </SectionSurface>
      </div>
    </div>
  );
}
