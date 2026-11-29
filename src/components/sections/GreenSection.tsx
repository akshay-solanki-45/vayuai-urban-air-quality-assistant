import { useState } from 'react';
import {
  Check,
  Flame,
  Info,
  Leaf,
  RotateCcw,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  SecondaryButton,
  SectionSurface,
} from '../ui/Primitives';
import { getAqiCategory, getAqiValueForStandard } from '../../lib/aqi';
import { t } from '../../lib/i18n';
import type { AirQualityDataset, UserSettings } from '../../types/air';

interface GreenSectionProps {
  dataset: AirQualityDataset | null;
  settings: UserSettings;
  completedGreenIds: Record<string, boolean>;
  onToggleGreenAction: (id: string) => void;
  onResetGreenActions: () => void;
}

interface GreenHabit {
  id: string;
  category: 'Commute' | 'Home Energy' | 'Clean Air Habits';
  title: string;
  detail: string;
  estWeeklyCo2Kg: number;
  assumption: string;
}

const GREEN_HABITS: GreenHabit[] = [
  {
    id: 'grn_transit',
    category: 'Commute',
    title: 'Take metro, bus, or local train for at least 2 commutes this week',
    detail: 'Replaces single-occupancy car/cab trips during urban congestion.',
    estWeeklyCo2Kg: 3.4,
    assumption: 'Assumes replacing 20 km/week of petrol car travel (~0.17 kg CO₂/km avoided net of transit).',
  },
  {
    id: 'grn_walk_cycle',
    category: 'Commute',
    title: 'Walk or cycle for short neighbourhood errands (<2 km) when AQI permits',
    detail: 'Cold-start short car trips emit disproportionately high tailpipe pollutants.',
    estWeeklyCo2Kg: 1.4,
    assumption: 'Assumes replacing 8 km/week of short car trips (~0.18 kg CO₂/km).',
  },
  {
    id: 'grn_carpool',
    category: 'Commute',
    title: 'Carpool with colleagues or share school drop-offs',
    detail: 'Cuts per-passenger tailpipe NO₂ and brake/tyre dust emissions in half.',
    estWeeklyCo2Kg: 2.5,
    assumption: 'Assumes splitting a 30 km weekly commute across 2 passengers.',
  },
  {
    id: 'grn_ac24',
    category: 'Home Energy',
    title: 'Set air conditioner to 24–26°C with ceiling fan circulation',
    detail: 'Reduces peak thermal power plant demand that drives regional SO₂ and PM2.5.',
    estWeeklyCo2Kg: 4.2,
    assumption: 'Assumes ~6 kWh/week electricity saved × ~0.70 kg CO₂/kWh India grid average.',
  },
  {
    id: 'grn_standby',
    category: 'Home Energy',
    title: 'Switch off idle geysers, desktop monitors, and lights when leaving rooms',
    detail: 'Simple daily habit lowering household electricity load.',
    estWeeklyCo2Kg: 1.8,
    assumption: 'Assumes ~2.5 kWh/week saved on Indian grid intensity.',
  },
  {
    id: 'grn_no_burn',
    category: 'Clean Air Habits',
    title: 'Compost dry leaves & segregate waste—never burn garden or household trash',
    detail: 'Open waste burning emits dense black carbon, dioxins, and extreme local PM2.5.',
    estWeeklyCo2Kg: 2.0,
    assumption: 'Conservative estimate avoiding open combustion of ~1.5 kg mixed garden/dry waste.',
  },
  {
    id: 'grn_vehicle_puc',
    category: 'Clean Air Habits',
    title: 'Keep vehicle tyres inflated and engine serviced (valid PUC check)',
    detail: 'Properly tuned engines burn cleaner and consume 3–6% less fuel.',
    estWeeklyCo2Kg: 1.2,
    assumption: 'Assumes ~4% fuel efficiency improvement on 150 km/week urban driving.',
  },
];

export function GreenSection({
  dataset,
  settings,
  completedGreenIds,
  onToggleGreenAction,
  onResetGreenActions,
}: GreenSectionProps) {
  const [showMethodology, setShowMethodology] = useState(false);

  const lang = settings.language;
  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, settings.aqiStandard) : null;
  const category = getAqiCategory(currentAqi, settings.aqiStandard);

  const completedList = GREEN_HABITS.filter((h) => completedGreenIds[h.id]);
  const estimatedWeeklyCo2 = completedList.reduce((acc, h) => acc + h.estWeeklyCo2Kg, 0);

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={<span>{t(lang, 'Personal Sustainability · Transparent Impact Estimates', 'हरित आदतें · पारदर्शी प्रभाव अनुमान')}</span>}
        title={t(lang, 'Green Lifestyle & Sustainability', 'हरित जीवनशैली व सततता')}
        subtitle={t(
          lang,
          'Everyday commute, energy, and zero-burning habits that directly lower urban particulate emissions.',
          'रोज़मर्रा के आवागमन, ऊर्जा बचत और कचरा न जलाने की आदतें जो शहरी प्रदूषण घटाती हैं।'
        )}
        actions={
          completedList.length > 0 ? (
            <SecondaryButton type="button" onClick={onResetGreenActions}>
              <RotateCcw className="w-3.5 h-3.5" />
              {t(lang, 'Reset Weekly Checklist', 'चेकलिस्ट रीसेट करें')}
            </SecondaryButton>
          ) : undefined
        }
      />

      {/* Unified Explainable Impact Strip */}
      <SectionSurface padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--vayu-border)]">
          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Weekly Habits Completed</div>
            <div className="mt-2 font-display text-3xl font-bold font-mono-num">
              {completedList.length}
              <span className="text-base font-normal text-[var(--vayu-muted)]"> / {GREEN_HABITS.length}</span>
            </div>
            <div className="text-xs text-[var(--vayu-muted)] mt-1">Tracked privately on this device</div>
          </div>

          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Estimated Weekly CO₂e Avoided</div>
            <div className="mt-2 font-display text-3xl font-bold font-mono-num text-[var(--vayu-accent)]">
              ~{estimatedWeeklyCo2.toFixed(1)}
              <span className="text-sm font-normal text-[var(--vayu-muted)] ml-1">kg CO₂e</span>
            </div>
            <div className="text-xs text-[var(--vayu-muted)] mt-1">Derived strictly from checked items</div>
          </div>

          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Today&apos;s Commute Air Check</div>
            <div className="mt-2 font-display text-lg font-bold">
              {category.level <= 2 ? 'Walk or Cycle Freely' : 'Prefer Enclosed Public Transit'}
            </div>
            <p className="text-xs text-[var(--vayu-muted)] mt-1 leading-relaxed">
              {category.level <= 2
                ? `Current air (${category.label}) supports active zero-emission travel.`
                : `Air is ${category.label}; metro or bus cuts emissions while shielding from haze.`}
            </p>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-[var(--vayu-border)] bg-[var(--vayu-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="text-[var(--vayu-muted)]">
            Uses published India grid (~0.70 kg CO₂/kWh) and urban passenger car (~0.17 kg CO₂/km) estimates—not measured telemetry.
          </span>
          <button
            type="button"
            onClick={() => setShowMethodology((v) => !v)}
            className="text-[var(--vayu-accent)] font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            {showMethodology ? 'Hide Assumptions' : 'View Assumptions'}
          </button>
        </div>

        {showMethodology && (
          <div className="px-6 py-4 border-t border-[var(--vayu-border)] space-y-2 text-xs text-[var(--vayu-muted)]">
            {GREEN_HABITS.map((h) => (
              <div key={h.id} className="flex justify-between gap-4">
                <span>
                  <strong className="text-[var(--vayu-text)]">{h.title}:</strong> {h.assumption}
                </span>
                <span className="font-mono-num shrink-0">~{h.estWeeklyCo2Kg.toFixed(1)} kg</span>
              </div>
            ))}
          </div>
        )}
      </SectionSurface>

      {/* Interactive Sustainability Checklist */}
      <SectionSurface className="space-y-4">
        <div className="flex items-center gap-2">
          <Leaf className="w-4 h-4 text-[var(--vayu-accent)]" />
          <h2 className="font-display text-lg font-semibold tracking-tight">
            Household & Commute Checklist
          </h2>
        </div>

        <ul className="divide-y divide-[var(--vayu-border)]">
          {GREEN_HABITS.map((habit) => {
            const done = Boolean(completedGreenIds[habit.id]);
            return (
              <li key={habit.id} className="py-3.5 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => onToggleGreenAction(habit.id)}
                  className="w-full text-left flex items-start justify-between gap-4 group cursor-pointer"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        done
                          ? 'bg-[var(--vayu-accent)] border-[var(--vayu-accent)] text-white dark:text-[#071B17]'
                          : 'border-[var(--vayu-border-strong)] group-hover:border-[var(--vayu-accent)]'
                      }`}
                    >
                      {done && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>
                    <div>
                      <div className={`text-sm font-medium ${done ? 'line-through text-[var(--vayu-muted)]' : ''}`}>
                        {habit.title}
                      </div>
                      <div className="text-xs text-[var(--vayu-muted)] mt-0.5">
                        {habit.category} · {habit.detail}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono-num text-[var(--vayu-muted)] whitespace-nowrap shrink-0">
                    ~{habit.estWeeklyCo2Kg.toFixed(1)} kg/wk
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </SectionSurface>

      {/* Borderless Editorial Waste-Burning Prevention Guide */}
      <section className="pt-6 border-t border-[var(--vayu-border)] space-y-4">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-[#F97316]" />
          <h2 className="font-display text-base font-semibold tracking-tight">
            Preventing Open Waste & Leaf Burning
          </h2>
        </div>
        <p className="text-sm text-[var(--vayu-muted)] leading-relaxed max-w-3xl">
          Burning a single pile of dry leaves, plastic, or scrap releases dense plumes of PM2.5, carbon monoxide, and toxic smoke right at breathing height across neighbouring homes.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-[var(--vayu-muted)] leading-relaxed">
          <div>
            <strong className="text-[var(--vayu-text)] text-sm block mb-1">01. Leaf Composting Pits</strong>
            Encourage your RWA or school to turn fallen autumn leaves into garden mulch rather than bonfires.
          </div>
          <div>
            <strong className="text-[var(--vayu-text)] text-sm block mb-1">02. Warmth Without Trash Fires</strong>
            Support safe electric heaters or warm gear for night guards instead of burning plastic or scrap wood.
          </div>
          <div>
            <strong className="text-[var(--vayu-text)] text-sm block mb-1">03. Civic Reporting</strong>
            Use official municipal helplines or the CPCB Sameer app in India to report recurring open waste burning.
          </div>
        </div>
      </section>

      <NoticeBar icon={Info}>
        All sustainability metrics above are transparent personal estimates derived strictly from your checked habits.
      </NoticeBar>
    </div>
  );
}
