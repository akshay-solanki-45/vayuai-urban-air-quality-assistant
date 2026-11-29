import { useState } from 'react';
import {
  Activity,
  HeartPulse,
  Info,
  Shield,
  TrainFront,
  Users,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  SectionSurface,
  SegmentedControl,
} from '../ui/Primitives';
import {
  getAqiCategory,
  getAqiValueForStandard,
  getStandardMeta,
} from '../../lib/aqi';
import { t } from '../../lib/i18n';
import type { AirQualityDataset, UserSettings } from '../../types/air';

interface HealthSectionProps {
  dataset: AirQualityDataset | null;
  settings: UserSettings;
}

export function HealthSection({ dataset, settings }: HealthSectionProps) {
  const [activityLevel, setActivityLevel] = useState<'walk' | 'run' | 'commute'>('run');
  const [durationMin, setDurationMin] = useState(45);
  const [wearingN95, setWearingN95] = useState(false);

  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);
  const lang = settings.language;
  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, standard) : null;
  const category = getAqiCategory(currentAqi, standard);
  const pm25 = dataset?.current.pollutants.pm2_5 ?? null;

  const intensityFactor = activityLevel === 'run' ? 2.4 : activityLevel === 'commute' ? 1.2 : 1.0;
  const maskFactor = wearingN95 ? 0.25 : 1.0;
  const relativeLoad =
    pm25 !== null ? Math.round(pm25 * (durationMin / 60) * intensityFactor * maskFactor * 10) / 10 : null;

  const loadGuidance =
    relativeLoad === null
      ? 'Live PM2.5 reading is currently unavailable.'
      : relativeLoad < 20
        ? 'Low estimated exposure index for this session based on modelled ambient PM2.5.'
        : relativeLoad < 55
          ? 'Moderate exposure load — consider shortening duration, choosing a greener route, or shifting to a cleaner forecast hour.'
          : 'Elevated exposure load — shifting vigorous exercise indoors or using a well-fitted N95 respirator during commutes is advisable.';

  const guidanceItems = [
    {
      icon: Activity,
      kicker: 'Walking, Running & Exercise',
      title:
        category.level <= 2
          ? 'Normal Outdoor Training Supported'
          : category.level === 3
            ? 'Moderate Intensity & Avoid Busy Roads'
            : 'Shift High-Intensity Workouts Indoors',
      body: `During vigorous running or cycling, minute ventilation rises 4–8× above rest, pulling fine particles deeper into airways. ${category.exerciseGuidance}`,
    },
    {
      icon: Users,
      kicker: "Children's Outdoor Activity",
      title:
        category.level <= 2
          ? 'Great Time for Active Park Play'
          : category.level === 3
            ? 'Keep Play Moderate with Hydration'
            : 'Prefer Indoor Play Areas Today',
      body:
        category.level <= 2
          ? 'Ambient modelled air is relatively clean. Standard school sports and park play can go ahead normally.'
          : category.level === 3
            ? 'Prefer grassy parks away from road intersections and avoid extended high-exertion sports if dust or haze is visible.'
            : 'Shorten outdoor recess and move high-energy sports into indoor halls until forecast air quality improves.',
    },
    {
      icon: TrainFront,
      kicker: 'Commuting Precautions',
      title: 'Reducing Roadside Exposure',
      body: 'Concentrations right beside congested traffic can be 2–3× higher than city background levels. Keep car ventilation on cabin recirculate in heavy traffic and wear a sealed respirator on two-wheelers on Poor days.',
    },
    {
      icon: HeartPulse,
      kicker: 'Indoor Alternatives',
      title: 'Staying Active During Haze',
      body: 'Swap outdoor tempo runs for indoor strength circuits, yoga, Surya Namaskar, stationary cycling, or brisk indoor steps to protect cardiovascular habits while lowering particulate dose.',
    },
  ];

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={
          <>
            <span>{dataset?.location.name || t(lang, 'Your City', 'आपका शहर')}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {standardMeta.shortName}{' '}
              <strong style={{ color: category.color }}>{currentAqi ?? '—'}</strong> (
              {lang === 'hi' ? category.labelHi : category.label})
            </span>
          </>
        }
        title={t(lang, 'Health & Activity Centre', 'स्वास्थ्य व गतिविधि केंद्र')}
        subtitle={t(
          lang,
          "Proportionate public air-quality guidance calibrated to today's measured conditions—clear, practical, and non-diagnostic.",
          'आज की वायु गुणवत्ता के अनुसार व्यायाम, बच्चों के खेल और यात्रा के लिए संतुलित व व्यावहारिक सुझाव।'
        )}
      />

      {/* Hairline-Divided 2×2 Guidance Editorial Matrix */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-8">
        {guidanceItems.map((item) => {
          const Icon = item.icon;
          return (
            <article key={item.kicker} className="space-y-2 pb-6 border-b border-[var(--vayu-border)]">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--vayu-accent)]">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.kicker}</span>
              </div>
              <h2 className="font-display text-lg font-semibold tracking-tight">{item.title}</h2>
              <p className="text-sm text-[var(--vayu-muted)] leading-relaxed">{item.body}</p>
            </article>
          );
        })}
      </section>

      {/* Interactive Exposure Awareness Estimator */}
      <SectionSurface className="space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight">
            Session Exposure Awareness Estimator
          </h2>
          <p className="text-xs text-[var(--vayu-muted)] mt-1">
            Explore how activity intensity, duration, and respirator fit affect general outdoor PM2.5 exposure against current modelled PM2.5 ({pm25 ?? '—'} µg/m³).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
          <div className="space-y-2 text-xs">
            <span className="text-[var(--vayu-muted)] block">Activity Type</span>
            <SegmentedControl<'walk' | 'commute' | 'run'>
              layoutGroupId="health-activity"
              ariaLabel="Activity intensity"
              value={activityLevel}
              onChange={setActivityLevel}
              options={[
                { id: 'walk', label: 'Walk' },
                { id: 'commute', label: 'Commute' },
                { id: 'run', label: 'Run / Cycle' },
              ]}
            />
          </div>

          <label className="block text-xs space-y-2">
            <span className="text-[var(--vayu-muted)] flex justify-between">
              <span>Outdoor Duration</span>
              <strong className="font-mono-num text-[var(--vayu-text)]">{durationMin} min</strong>
            </span>
            <input
              type="range"
              min={15}
              max={120}
              step={15}
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value))}
              className="w-full accent-[#20B879]"
            />
          </label>

          <label className="flex items-center gap-2.5 h-10 px-3.5 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={wearingN95}
              onChange={(e) => setWearingN95(e.target.checked)}
              className="accent-[#20B879]"
            />
            <span>Well-fitted N95 / KN95 respirator</span>
          </label>
        </div>

        <div className="pt-4 border-t border-[var(--vayu-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-[var(--vayu-text-secondary)]">{loadGuidance}</div>
          {relativeLoad !== null && (
            <div className="text-xs font-mono-num text-[var(--vayu-muted)] shrink-0">
              Relative dose index:{' '}
              <strong className="text-[var(--vayu-text)] text-sm">{relativeLoad}</strong>
            </div>
          )}
        </div>
      </SectionSurface>

      {/* Mask Education Comparison Table */}
      <SectionSurface className="space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[var(--vayu-accent)]" />
          <h2 className="font-display text-lg font-semibold tracking-tight">Mask & Respirator Guide</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--vayu-border)] text-left text-xs text-[var(--vayu-muted)]">
                <th className="py-2.5 pr-4 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium">PM2.5 Filtration</th>
                <th className="py-2.5 px-3 font-medium">Practical Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--vayu-border)] text-xs sm:text-sm">
              <tr>
                <td className="py-3.5 pr-4 font-semibold">N95 / KN95 / FFP2</td>
                <td className="py-3.5 px-3 text-[var(--vayu-accent)] font-medium">High (when well-sealed)</td>
                <td className="py-3.5 px-3 text-[var(--vayu-muted)]">
                  Filters ≥95% of fine airborne particles. Pinch the nose bridge firmly; facial gaps sharply reduce effectiveness.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-semibold">3-Ply Surgical Mask</td>
                <td className="py-3.5 px-3 text-[#EAB308] font-medium">Limited</td>
                <td className="py-3.5 px-3 text-[var(--vayu-muted)]">
                  Loose side gaps let fine PM2.5 bypass the filter; useful mainly for coarse dust rather than heavy haze.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 pr-4 font-semibold">Cloth Mask / Scarf</td>
                <td className="py-3.5 px-3 text-[#F97316] font-medium">Minimal for PM2.5</td>
                <td className="py-3.5 px-3 text-[var(--vayu-muted)]">
                  Blocks visible coarse road dust only; microscopic combustion particles pass easily through woven fabric.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionSurface>

      <NoticeBar icon={Info} title="Health Disclaimer:">
        Information in VayuAI is intended for general environmental awareness and public air-quality guidance only. It does not constitute medical advice, diagnosis, or treatment. Consult a licensed healthcare professional for personal health conditions or symptoms.
      </NoticeBar>
    </div>
  );
}
