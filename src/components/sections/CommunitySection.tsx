import { useState } from 'react';
import {
  Check,
  Info,
  Plus,
  Share2,
  Users,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SectionSurface,
} from '../ui/Primitives';
import {
  getAqiCategory,
  getAqiValueForStandard,
  getStandardMeta,
} from '../../lib/aqi';
import { copyTextToClipboard } from '../../lib/clipboard';
import { t } from '../../lib/i18n';
import type { AirQualityDataset, UserSettings } from '../../types/air';

interface CommunitySectionProps {
  dataset: AirQualityDataset | null;
  settings: UserSettings;
  joinedChallenges: Record<string, number>;
  onToggleJoinChallenge: (id: string) => void;
  onLogChallengeDay: (id: string, targetDays: number) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

interface CommunityChallenge {
  id: string;
  title: string;
  targetDays: number;
  focus: string;
  description: string;
}

const LOCAL_CHALLENGES: CommunityChallenge[] = [
  {
    id: 'chl_commute',
    title: '5-Day Cleaner Commute Challenge',
    targetDays: 5,
    focus: 'Mobility',
    description: 'Use public transit, carpooling, walking, or remote work on 5 weekdays to lower tailpipe NO₂ and PM2.5.',
  },
  {
    id: 'chl_zero_burn',
    title: 'Zero Leaf & Waste Burning Pledge',
    targetDays: 7,
    focus: 'Neighbourhood',
    description: 'Compost dry leaves, segregate household waste, and share zero-burning habits with your RWA or campus.',
  },
  {
    id: 'chl_vent',
    title: 'Smart Ventilation Routine',
    targetDays: 7,
    focus: 'Home & School',
    description: 'Time home ventilation to each day’s cleanest forecast window and run kitchen exhaust during cooking.',
  },
  {
    id: 'chl_school',
    title: 'School & Campus Clean Air Check-in',
    targetDays: 5,
    focus: 'Awareness',
    description: 'Check hourly AQI before morning sports or outdoor assemblies and share timely guidance with peers or parents.',
  },
];

const AWARENESS_CARDS = [
  {
    title: 'Why Winter Mornings Trap Smog',
    body: 'Temperature inversions occur when cool air near the ground is capped by warmer air above, trapping vehicle and biomass emissions close to street level until midday sunlight breaks the layer.',
  },
  {
    title: 'Construction & Road Dust Control',
    body: 'Uncovered sand piles and dry roadside sweeping drive PM10 spikes. Covering construction material and wet-sweeping streets sharply cuts local coarse particle clouds.',
  },
  {
    title: 'Understanding Regional Airsheds',
    body: 'Air pollution crosses municipal boundaries. Combining local traffic reduction, clean household fuels, and regional industrial compliance creates durable improvements.',
  },
];

export function CommunitySection({
  dataset,
  settings,
  joinedChallenges,
  onToggleJoinChallenge,
  onLogChallengeDay,
  onNotify,
}: CommunitySectionProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);

  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);
  const lang = settings.language;
  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, standard) : null;
  const category = getAqiCategory(currentAqi, standard);

  const joinedCount = Object.keys(joinedChallenges).length;
  const totalLoggedDays = Object.values(joinedChallenges).reduce((a, b) => a + b, 0);

  const shareableText = [
    `VayuAI Air Awareness Update — ${dataset?.location.name || 'My City'}`,
    `Current ${standardMeta.shortName}: ${currentAqi ?? 'Unavailable'} (${category.label})`,
    dataset?.current.pollutants.pm2_5 !== null && dataset?.current.pollutants.pm2_5 !== undefined
      ? `PM2.5: ${dataset.current.pollutants.pm2_5} µg/m³`
      : '',
    `Guidance: ${category.recommendation}`,
    `Source: Open-Meteo modelled atmospheric data via VayuAI.`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopyShare = async () => {
    const ok = await copyTextToClipboard(shareableText);
    if (ok) {
      setCopiedSummary(true);
      onNotify('Copied city awareness summary to clipboard.', 'success');
      setTimeout(() => setCopiedSummary(false), 2000);
    } else {
      onNotify('Could not copy to clipboard.', 'error');
    }
  };

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={
          <span>
            {dataset?.location.name || t(lang, 'Your City', 'आपका शहर')} ·{' '}
            {t(lang, 'On-Device Community Preview', 'डिवाइस पर सामुदायिक पूर्वावलोकन')}
          </span>
        }
        title={t(lang, 'Community Impact', 'सामुदायिक प्रभाव')}
        subtitle={t(
          lang,
          'Join practical clean-air challenges, track your personal consistency, and share grounded air awareness updates with neighbours and schools.',
          'स्वच्छ वायु चुनौतियों में भाग लें, अपनी निरंतरता ट्रैक करें और परिवार व समुदाय के साथ सटीक अपडेट साझा करें।'
        )}
      />

      <NoticeBar icon={Info} tone="accent" title="Local Community Preview (On-Device):">
        VayuAI never fabricates live citywide user counts or fake social feeds. Progress numbers below reflect strictly your own recorded participation saved locally on this device.
      </NoticeBar>

      {/* Unified Participation & Shareable Awareness Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <SectionSurface className="lg:col-span-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--vayu-muted)]">
              <Users className="w-4 h-4 text-[var(--vayu-accent)]" />
              <span>Your Recorded Participation</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-6">
              <div>
                <div className="font-display text-3xl font-bold font-mono-num">{joinedCount}</div>
                <div className="text-xs text-[var(--vayu-muted)] mt-1">Active Challenges</div>
              </div>
              <div>
                <div className="font-display text-3xl font-bold font-mono-num text-[var(--vayu-accent)]">
                  {totalLoggedDays}
                </div>
                <div className="text-xs text-[var(--vayu-muted)] mt-1">Eco-Action Days</div>
              </div>
            </div>
          </div>
          <p className="text-xs text-[var(--vayu-muted)] leading-relaxed pt-4 border-t border-[var(--vayu-border)]">
            Join a challenge below and log each day you complete an action. Consistent everyday habits build awareness across apartments, campuses, and offices.
          </p>
        </SectionSurface>

        <SectionSurface className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold tracking-tight">
                Shareable City Awareness Card
              </h2>
              <p className="text-xs text-[var(--vayu-muted)] mt-0.5">
                Copy a clear, data-grounded update for your family, RWA, or school group.
              </p>
            </div>
            <PrimaryButton type="button" onClick={handleCopyShare} className="h-9 px-3.5">
              {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedSummary ? 'Copied' : 'Copy Update'}
            </PrimaryButton>
          </div>

          <pre className="p-4 rounded-xl bg-[var(--vayu-subtle)] border border-[var(--vayu-border)] text-xs font-mono-num whitespace-pre-wrap leading-relaxed text-[var(--vayu-text-secondary)]">
            {shareableText}
          </pre>
        </SectionSurface>
      </div>

      {/* Clean-Air Challenges */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold tracking-tight">Clean-Air Challenges</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {LOCAL_CHALLENGES.map((chl) => {
            const isJoined = chl.id in joinedChallenges;
            const days = joinedChallenges[chl.id] || 0;
            const pct = Math.min(100, Math.round((days / chl.targetDays) * 100));
            const completed = days >= chl.targetDays;
            return (
              <SectionSurface
                key={chl.id}
                as="article"
                padding="compact"
                className="flex flex-col justify-between gap-4 hover:border-[var(--vayu-border-strong)] transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-[var(--vayu-muted)]">
                        {chl.focus} · {chl.targetDays}-day goal
                      </div>
                      <h3 className="font-display font-semibold text-base mt-0.5">{chl.title}</h3>
                    </div>
                    {isJoined ? (
                      <SecondaryButton
                        type="button"
                        onClick={() => onToggleJoinChallenge(chl.id)}
                        className="h-8 px-3 text-xs"
                      >
                        Leave
                      </SecondaryButton>
                    ) : (
                      <PrimaryButton
                        type="button"
                        onClick={() => onToggleJoinChallenge(chl.id)}
                        className="h-8 px-3 text-xs"
                      >
                        Join
                      </PrimaryButton>
                    )}
                  </div>
                  <p className="mt-2.5 text-xs text-[var(--vayu-muted)] leading-relaxed">
                    {chl.description}
                  </p>
                </div>

                {isJoined && (
                  <div className="pt-3.5 border-t border-[var(--vayu-border)] space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--vayu-muted)]">Your local progress</span>
                      <span className="font-mono-num font-semibold">
                        {days}/{chl.targetDays} days ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--vayu-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--vayu-accent)] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={completed}
                        onClick={() => onLogChallengeDay(chl.id, chl.targetDays)}
                        className="vayu-pressable px-3 py-1.5 rounded-lg bg-[var(--vayu-elevated)] hover:bg-[var(--vayu-accent)] hover:text-white dark:hover:text-[#071B17] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {completed ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Goal Reached
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            Log Today&apos;s Action
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </SectionSurface>
            );
          })}
        </div>
      </section>

      {/* Borderless Editorial Awareness Briefings */}
      <section className="pt-6 border-t border-[var(--vayu-border)] space-y-4">
        <h2 className="font-display text-base font-semibold tracking-tight">
          Local Environmental Awareness Briefings
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {AWARENESS_CARDS.map((card) => (
            <article key={card.title} className="space-y-1.5">
              <h3 className="font-display font-semibold text-sm text-[var(--vayu-text)]">{card.title}</h3>
              <p className="text-xs text-[var(--vayu-muted)] leading-relaxed">{card.body}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
