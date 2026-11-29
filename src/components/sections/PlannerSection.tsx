import { useMemo, useState } from 'react';
import {
  Bike,
  Briefcase,
  Clock,
  Footprints,
  GraduationCap,
  HardHat,
  Info,
  PawPrint,
  ShieldAlert,
  Sprout,
  Timer,
  Trophy,
  Users,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  SectionSurface,
  SegmentedControl,
} from '../ui/Primitives';
import {
  findBestForecastWindow,
  getAqiCategory,
  getAqiValueForStandard,
  getStandardMeta,
} from '../../lib/aqi';
import { t } from '../../lib/i18n';
import type {
  AirQualityDataset,
  PlannerSchedule,
  UserSettings,
} from '../../types/air';

interface PlannerSectionProps {
  dataset: AirQualityDataset | null;
  schedule: PlannerSchedule;
  onUpdateSchedule: (next: PlannerSchedule) => void;
  settings: UserSettings;
}

interface ActivityDefinition {
  id: string;
  name: string;
  intensity: 'low' | 'moderate' | 'high';
  sensitiveGroup?: boolean;
  defaultWindowRange: (s: PlannerSchedule) => [number, number];
  indoorAlternative: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ACTIVITIES: ActivityDefinition[] = [
  {
    id: 'morning_walk',
    name: 'Morning Walk',
    intensity: 'low',
    defaultWindowRange: (s) => [Math.max(5, s.wakeUpHour), Math.min(11, s.wakeUpHour + 4)],
    indoorAlternative: 'Indoor brisk hallway walk, gentle mobility flow, or stair step-ups near a ventilated room.',
    icon: Footprints,
  },
  {
    id: 'running',
    name: 'Running',
    intensity: 'high',
    defaultWindowRange: (s) => [Math.max(5, s.preferredExerciseHour - 1), Math.min(20, s.preferredExerciseHour + 3)],
    indoorAlternative: 'Treadmill run, skipping intervals, or indoor bodyweight conditioning.',
    icon: Timer,
  },
  {
    id: 'cycling',
    name: 'Cycling',
    intensity: 'high',
    defaultWindowRange: (s) => [Math.max(5, s.preferredExerciseHour - 1), Math.min(20, s.preferredExerciseHour + 3)],
    indoorAlternative: 'Stationary trainer session or indoor core and lower-body strength training.',
    icon: Bike,
  },
  {
    id: 'outdoor_sports',
    name: 'Outdoor Sports',
    intensity: 'high',
    defaultWindowRange: (s) => [Math.max(6, s.workEndHour - 2), 20],
    indoorAlternative: 'Indoor badminton/squash court with filtered air, or home agility drills.',
    icon: Trophy,
  },
  {
    id: 'school_commute',
    name: 'School Commute',
    intensity: 'low',
    sensitiveGroup: true,
    defaultWindowRange: () => [7, 9],
    indoorAlternative: 'Use enclosed transport with closed windows and carry a child-sized well-fitted N95/KF94 mask during Poor air.',
    icon: GraduationCap,
  },
  {
    id: 'office_commute',
    name: 'Office Commute',
    intensity: 'low',
    defaultWindowRange: (s) => [Math.max(7, s.workStartHour - 1), Math.min(21, s.workEndHour + 1)],
    indoorAlternative: 'Where feasible, work remotely on severe-air days or shift commute away from peak rush-hour congestion.',
    icon: Briefcase,
  },
  {
    id: 'outdoor_work',
    name: 'Outdoor Work',
    intensity: 'moderate',
    defaultWindowRange: (s) => [s.workStartHour, s.workEndHour],
    indoorAlternative: 'Schedule indoor administrative/prep tasks during peak pollution hours and rotate outdoor shifts with N95 protection.',
    icon: HardHat,
  },
  {
    id: 'gardening',
    name: 'Gardening',
    intensity: 'low',
    defaultWindowRange: (s) => [Math.max(6, s.wakeUpHour), 18],
    indoorAlternative: 'Repot indoor houseplants, tend balcony herbs briefly, or prepare seasonal soil indoors.',
    icon: Sprout,
  },
  {
    id: 'walking_pets',
    name: 'Walking Pets',
    intensity: 'low',
    defaultWindowRange: (s) => [Math.max(5, s.wakeUpHour), 21],
    indoorAlternative: 'Keep outdoor bathroom breaks brief and shift play to indoor enrichment games.',
    icon: PawPrint,
  },
  {
    id: 'children_play',
    name: "Children's Outdoor Play",
    intensity: 'moderate',
    sensitiveGroup: true,
    defaultWindowRange: () => [10, 18],
    indoorAlternative: 'Indoor creative play, movement games, or clean-air indoor activity spaces.',
    icon: Users,
  },
];

function hourSelectLabel(h: number): string {
  if (h === 0) return '12:00 AM';
  if (h === 12) return '12:00 PM';
  return h > 12 ? `${h - 12}:00 PM` : `${h}:00 AM`;
}

export function PlannerSection({
  dataset,
  schedule,
  onUpdateSchedule,
  settings,
}: PlannerSectionProps) {
  const [filterIntensity, setFilterIntensity] = useState<'all' | 'low' | 'moderate' | 'high'>('all');
  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);
  const lang = settings.language;

  const forecastCount = useMemo(
    () => (dataset ? dataset.hourly.filter((h) => h.isForecast).length : 0),
    [dataset]
  );

  const allPlannedActivities = useMemo(() => {
    const durationHours = Math.max(1, Math.ceil(schedule.defaultDurationMin / 60));

    return ACTIVITIES.map((act) => {
      const [minH, maxH] = act.defaultWindowRange(schedule);
      const best = dataset
        ? findBestForecastWindow(dataset.hourly, standard, minH, maxH, durationHours) ||
          findBestForecastWindow(dataset.hourly, standard, 5, 21, durationHours)
        : null;

      const expectedAqi = best ? best.avgAqi : dataset ? getAqiValueForStandard(dataset.current, standard) : null;
      const cat = getAqiCategory(expectedAqi, standard);

      let effectiveLevel = cat.level;
      if (act.intensity === 'high' && cat.level >= 3) effectiveLevel = Math.min(6, cat.level + 1) as typeof cat.level;
      if (act.sensitiveGroup && cat.level >= 2) effectiveLevel = Math.min(6, cat.level + 1) as typeof cat.level;

      let verdict: 'Favourable Window' | 'Proceed with Caution' | 'Shorten & Protect' | 'Move Indoors' =
        'Favourable Window';
      let verdictColor = '#20B879';

      if (effectiveLevel <= 2) {
        verdict = 'Favourable Window';
        verdictColor = '#20B879';
      } else if (effectiveLevel === 3) {
        verdict = 'Proceed with Caution';
        verdictColor = '#EAB308';
      } else if (effectiveLevel === 4) {
        verdict = 'Shorten & Protect';
        verdictColor = '#F97316';
      } else {
        verdict = 'Move Indoors';
        verdictColor = '#EF4444';
      }

      const reason = best
        ? `Lowest forecasted ${standardMeta.shortName} in your window averages ~${best.avgAqi} (${cat.label})${
            best.avgPm25 !== null ? ` · PM2.5 ~${best.avgPm25} µg/m³` : ''
          }. ${
            act.intensity === 'high'
              ? 'Higher aerobic breathing rates amplify inhaled particle dose.'
              : act.sensitiveGroup
                ? 'Children breathe faster per body weight and benefit most from cleaner hours.'
                : 'Timing around cleaner hours reduces cumulative exposure.'
          }`
        : 'Hourly forecast is currently unavailable; using latest modelled conditions.';

      const confidence =
        forecastCount >= 24
          ? '24h+ Open-Meteo hourly forecast'
          : forecastCount > 0
            ? `Partial forecast (${forecastCount}h)`
            : 'Current snapshot only';

      return {
        ...act,
        best,
        expectedAqi,
        category: cat,
        verdict,
        verdictColor,
        reason,
        confidence,
        showIndoorAlt: effectiveLevel >= 4,
      };
    });
  }, [dataset, schedule, standard, standardMeta.shortName, forecastCount]);

  const plannedActivities = useMemo(
    () =>
      filterIntensity === 'all'
        ? allPlannedActivities
        : allPlannedActivities.filter((a) => a.intensity === filterIntensity),
    [allPlannedActivities, filterIntensity]
  );

  const counts = useMemo(
    () => ({
      all: allPlannedActivities.length,
      low: allPlannedActivities.filter((a) => a.intensity === 'low').length,
      moderate: allPlannedActivities.filter((a) => a.intensity === 'moderate').length,
      high: allPlannedActivities.filter((a) => a.intensity === 'high').length,
    }),
    [allPlannedActivities]
  );

  const highlighted =
    allPlannedActivities.find((a) => a.id === schedule.primaryActivityId) || allPlannedActivities[0];

  const selectClass =
    'w-full h-10 px-3 rounded-xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-subtle)] text-sm font-mono-num';

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={
          <span>
            {dataset?.location.name || t(lang, 'Your City', 'आपका शहर')} · {standardMeta.shortName}{' '}
            {t(lang, 'Hourly Forecast', 'प्रति घंटा पूर्वानुमान')}
          </span>
        }
        title={t(lang, 'Smart Daily Planner', 'स्मार्ट दैनिक योजनाकार')}
        subtitle={t(
          lang,
          'Converts upcoming hourly pollution forecasts into practical timing windows matched to your personal wake, work, and exercise routine.',
          'आने वाले प्रति घंटा पूर्वानुमान को आपके जागने, काम और व्यायाम के समय के अनुसार सुरक्षित स्लॉट में बदलता है।'
        )}
      />

      {/* Compact Schedule Toolbar */}
      <SectionSurface ariaLabel="Daily schedule settings" padding="compact">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="font-display text-sm font-semibold">Your Daily Routine</h2>
          <span className="text-[11px] text-[var(--vayu-muted)]">Saved automatically on this device</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          <label className="block text-xs">
            <span className="text-[var(--vayu-muted)] block mb-1.5">Wake-up</span>
            <select
              value={schedule.wakeUpHour}
              onChange={(e) => onUpdateSchedule({ ...schedule, wakeUpHour: Number(e.target.value) })}
              className={selectClass}
            >
              {[4, 5, 6, 7, 8, 9, 10].map((h) => (
                <option key={h} value={h}>{hourSelectLabel(h)}</option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="text-[var(--vayu-muted)] block mb-1.5">Work / School Start</span>
            <select
              value={schedule.workStartHour}
              onChange={(e) => onUpdateSchedule({ ...schedule, workStartHour: Number(e.target.value) })}
              className={selectClass}
            >
              {[7, 8, 9, 10, 11].map((h) => (
                <option key={h} value={h}>{hourSelectLabel(h)}</option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="text-[var(--vayu-muted)] block mb-1.5">Work / School End</span>
            <select
              value={schedule.workEndHour}
              onChange={(e) => onUpdateSchedule({ ...schedule, workEndHour: Number(e.target.value) })}
              className={selectClass}
            >
              {[14, 15, 16, 17, 18, 19, 20].map((h) => (
                <option key={h} value={h}>{hourSelectLabel(h)}</option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="text-[var(--vayu-muted)] block mb-1.5">Preferred Exercise</span>
            <select
              value={schedule.preferredExerciseHour}
              onChange={(e) =>
                onUpdateSchedule({ ...schedule, preferredExerciseHour: Number(e.target.value) })
              }
              className={selectClass}
            >
              {[5, 6, 7, 8, 16, 17, 18, 19].map((h) => (
                <option key={h} value={h}>{hourSelectLabel(h)}</option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="text-[var(--vayu-muted)] block mb-1.5">Duration</span>
            <select
              value={schedule.defaultDurationMin}
              onChange={(e) =>
                onUpdateSchedule({ ...schedule, defaultDurationMin: Number(e.target.value) })
              }
              className={selectClass}
            >
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>{m} min</option>
              ))}
            </select>
          </label>

          <label className="block text-xs">
            <span className="text-[var(--vayu-muted)] block mb-1.5">Priority Activity</span>
            <select
              value={schedule.primaryActivityId}
              onChange={(e) => onUpdateSchedule({ ...schedule, primaryActivityId: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-subtle)] text-sm"
            >
              {ACTIVITIES.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>
        </div>
      </SectionSurface>

      {/* Priority Activity Spotlight */}
      {highlighted && (
        <SectionSurface className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full opacity-[0.08] blur-3xl"
            style={{ backgroundColor: highlighted.verdictColor }}
          />
          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-2.5">
              <div className="text-xs font-medium text-[var(--vayu-muted)]">
                Priority Activity · {highlighted.name} · {schedule.defaultDurationMin} min
              </div>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <h2
                  className="font-display text-2xl sm:text-[1.7rem] font-bold tracking-tight"
                  style={{ color: highlighted.verdictColor }}
                >
                  {highlighted.verdict}
                </h2>
                <span className="font-mono-num text-sm text-[var(--vayu-text)] font-semibold">
                  {highlighted.best
                    ? `${highlighted.best.label} · ~${highlighted.expectedAqi} ${standardMeta.shortName}`
                    : `Current: ${highlighted.expectedAqi ?? '—'} ${standardMeta.shortName}`}
                </span>
              </div>
              <p className="text-sm text-[var(--vayu-muted)] leading-relaxed max-w-2xl">
                {highlighted.reason}
              </p>
            </div>

            <div className="lg:col-span-4 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-[var(--vayu-border)] space-y-1.5 text-xs">
              <div className="font-semibold text-[var(--vayu-text)]">Indoor Alternative</div>
              <p className="text-[var(--vayu-muted)] leading-relaxed">{highlighted.indoorAlternative}</p>
              <div className="text-[11px] text-[var(--vayu-muted)] pt-1">{highlighted.confidence}</div>
            </div>
          </div>
        </SectionSurface>
      )}

      {/* Clean Scannable Activity Schedule List (Replaces 10 Repetitive Boxes!) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">
              Daily Activity Schedule
            </h2>
            <p className="text-xs text-[var(--vayu-muted)] mt-0.5">
              Tailored timing windows across all 10 everyday outdoor routines.
            </p>
          </div>
          <SegmentedControl<'all' | 'low' | 'moderate' | 'high'>
            layoutGroupId="planner-intensity"
            ariaLabel="Filter activities by exertion"
            value={filterIntensity}
            onChange={setFilterIntensity}
            options={[
              { id: 'all', label: `All (${counts.all})` },
              { id: 'low', label: `Light (${counts.low})` },
              { id: 'moderate', label: `Moderate (${counts.moderate})` },
              { id: 'high', label: `High (${counts.high})` },
            ]}
          />
        </div>

        <SectionSurface padding="none" className="overflow-hidden">
          <ul className="divide-y divide-[var(--vayu-border)]">
            {plannedActivities.map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.id}
                  className="p-5 sm:px-6 hover:bg-[var(--vayu-subtle)]/70 transition-colors"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* Activity Identity */}
                    <div className="lg:col-span-4 flex items-start gap-3.5">
                      <span className="w-9 h-9 rounded-xl bg-[var(--vayu-elevated)] text-[var(--vayu-accent)] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-display font-semibold text-[15px] text-[var(--vayu-text)]">
                          {item.name}
                        </div>
                        <div className="text-xs text-[var(--vayu-muted)] mt-0.5 capitalize">
                          {item.intensity} exertion
                          {item.sensitiveGroup ? ' · Extra care for children' : ''}
                        </div>
                      </div>
                    </div>

                    {/* Forecast Window & Index */}
                    <div className="lg:col-span-3 space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-sm font-mono-num font-semibold text-[var(--vayu-text)]">
                        <Clock className="w-3.5 h-3.5 text-[var(--vayu-muted)] shrink-0" />
                        <span>{item.best ? item.best.label : 'Check live feed'}</span>
                      </div>
                      <div className="text-xs font-mono-num text-[var(--vayu-muted)]">
                        Expected {standardMeta.shortName}:{' '}
                        <strong style={{ color: item.category.color }}>
                          {item.expectedAqi ?? '—'} ({lang === 'hi' ? item.category.labelHi : item.category.label})
                        </strong>
                      </div>
                    </div>

                    {/* Verdict, Reason & Indoor Backup */}
                    <div className="lg:col-span-5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-xs font-semibold"
                          style={{ color: item.verdictColor }}
                        >
                          {item.verdict}
                        </span>
                        <span className="text-[11px] text-[var(--vayu-muted)] inline-flex items-center gap-1">
                          <Info className="w-3 h-3 shrink-0" />
                          {item.confidence}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--vayu-muted)] leading-relaxed">{item.reason}</p>
                      {item.showIndoorAlt && (
                        <p className="text-xs text-[var(--vayu-text)]/85 pt-1">
                          <strong className="font-semibold">Indoor backup: </strong>
                          <span className="text-[var(--vayu-muted)]">{item.indoorAlternative}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionSurface>
      </section>

      <NoticeBar icon={ShieldAlert} title="Forecasts vs. Guarantees">
        Hourly Open-Meteo predictions estimate regional dispersion rather than hyperlocal street sensors. Weather shifts, traffic surges, or nearby burning can rapidly change air quality—never treat a favourable forecast as a medical guarantee.
      </NoticeBar>
    </div>
  );
}
