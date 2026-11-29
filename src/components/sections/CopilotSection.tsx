import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Info,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Wind,
} from 'lucide-react';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SectionSurface,
  SegmentedControl,
} from '../ui/Primitives';
import {
  findBestForecastWindow,
  getAqiCategory,
  getAqiValueForStandard,
  getPrimaryPollutant,
  getStandardMeta,
} from '../../lib/aqi';
import { askVayuCopilot } from '../../services/airApi';
import { copyTextToClipboard } from '../../lib/clipboard';
import { t } from '../../lib/i18n';
import type {
  AirQualityDataset,
  CopilotMessage,
  FamilyMember,
  UserSettings,
} from '../../types/air';

interface CopilotSectionProps {
  dataset: AirQualityDataset | null;
  familyMembers: FamilyMember[];
  settings: UserSettings;
  messages: CopilotMessage[];
  onUpdateMessages: (updater: (prev: CopilotMessage[]) => CopilotMessage[]) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const SUGGESTED_QUESTIONS = [
  'Is it a good time to go running right now?',
  'Why is the AQI at this level today?',
  'What does PM2.5 mean in simple words?',
  'Should I open my windows today?',
  'How can I improve indoor air quality at home?',
  'What precautions should my family take today?',
  'How can I make my daily commute cleaner?',
  'आज के वायु प्रदूषण स्तर को आसान हिंदी में समझाएं।',
];

export function CopilotSection({
  dataset,
  familyMembers,
  settings,
  messages,
  onUpdateMessages,
  onNotify,
}: CopilotSectionProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [replyLang, setReplyLang] = useState<'auto' | 'en' | 'hi'>(
    settings.language === 'hi' ? 'hi' : 'auto'
  );
  const [shareFamilyOptIn, setShareFamilyOptIn] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReplyLang(settings.language === 'hi' ? 'hi' : 'auto');
  }, [settings.language]);

  const lang = settings.language;
  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);
  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, standard) : null;
  const category = getAqiCategory(currentAqi, standard);
  const primaryPollutant = dataset ? getPrimaryPollutant(dataset.current.pollutants, standard) : null;

  const airContext = useMemo(() => {
    if (!dataset) return null;
    const best = findBestForecastWindow(dataset.hourly, standard, 5, 21, 2);
    const future12 = dataset.hourly
      .filter((h) => h.isForecast)
      .slice(0, 12)
      .map((h) => getAqiValueForStandard(h, standard))
      .filter((v): v is number => v !== null);
    const min12 = future12.length ? Math.min(...future12) : null;
    const max12 = future12.length ? Math.max(...future12) : null;

    return {
      locationName: dataset.location.name,
      region: dataset.location.region,
      country: dataset.location.country,
      standardLabel: standardMeta.name,
      aqiValue: currentAqi,
      aqiCategory: category.label,
      primaryPollutant: primaryPollutant?.formula || null,
      pm25: dataset.current.pollutants.pm2_5,
      pm10: dataset.current.pollutants.pm10,
      ozone: dataset.current.pollutants.ozone,
      no2: dataset.current.pollutants.nitrogen_dioxide,
      so2: dataset.current.pollutants.sulphur_dioxide,
      co: dataset.current.pollutants.carbon_monoxide,
      temperatureC: dataset.weather?.temperature_2m ?? null,
      humidityPct: dataset.weather?.relative_humidity_2m ?? null,
      windKmh: dataset.weather?.wind_speed_10m ?? null,
      lastUpdated: dataset.currentTime || dataset.fetchedAt,
      dataSourceNote: dataset.source.disclaimer,
      next12hSummary:
        min12 !== null && max12 !== null
          ? `Forecast range ${min12}–${max12} ${standardMeta.shortName}.${
              best ? ` Cleanest predicted daytime window: ${best.label} (~${best.avgAqi}).` : ''
            }`
          : 'Hourly forecast unavailable.',
    };
  }, [dataset, standard, standardMeta, currentAqi, category.label, primaryPollutant]);

  const sendMessage = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;

    const userMsg: CopilotMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        text: m.role === 'assistant' && m.summary ? `${m.summary}\n${m.text}` : m.text,
      }));

    onUpdateMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);

    try {
      const response = await askVayuCopilot({
        message: trimmed,
        history: historySnapshot,
        language: replyLang,
        airContext,
        familyContext:
          shareFamilyOptIn && familyMembers.length > 0
            ? {
                members: familyMembers.map((m) => ({
                  label: m.name,
                  ageGroup: m.ageGroup,
                  activityPreference: m.activityPreference,
                  sensitivity: m.sensitivity,
                })),
              }
            : null,
      });

      const assistantMsg: CopilotMessage = {
        id: `asst-${Date.now()}`,
        role: 'assistant',
        summary: response.summary,
        text: response.explanation,
        recommendations: response.recommendations,
        dataBasis: response.dataBasis,
        uncertaintyNote: response.uncertaintyNote,
        groundedLocation: response.groundedLocation,
        groundedTimestamp: response.groundedTimestamp,
        includedFamilyContext: response.includedFamilyContext,
        createdAt: response.respondedAt,
      };
      onUpdateMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errorText =
        err instanceof Error ? err.message : 'Unable to reach Vayu Copilot right now.';
      const errMsg: CopilotMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        text: errorText,
        error: true,
        retryQuestion: trimmed,
        createdAt: new Date().toISOString(),
      };
      onUpdateMessages((prev) => [...prev, errMsg]);
    } finally {
      setSending(false);
      setTimeout(() => scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  };

  const handleCopy = async (msg: CopilotMessage) => {
    const lines = [
      msg.summary ? `${msg.summary}\n` : '',
      msg.text,
      msg.recommendations && msg.recommendations.length > 0
        ? `\nRecommendations:\n${msg.recommendations.map((r) => `- ${r}`).join('\n')}`
        : '',
      msg.uncertaintyNote ? `\nNote: ${msg.uncertaintyNote}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const ok = await copyTextToClipboard(lines);
    if (ok) {
      setCopiedId(msg.id);
      onNotify('Copied response to clipboard.', 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } else {
      onNotify('Could not access clipboard.', 'error');
    }
  };

  const basisLabel = (basis?: CopilotMessage['dataBasis']) => {
    if (basis === 'live_modelled_data') return 'Grounded in current Open-Meteo data';
    if (basis === 'general_education') return 'General environmental guidance';
    return 'Current Open-Meteo data + general guidance';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={<span>{t(lang, 'Grounded Environmental Assistant · English & हिन्दी', 'लाइव डेटा आधारित सहायक · English व हिन्दी')}</span>}
        title={t(lang, 'Vayu Copilot', 'वायु कोपायलट')}
        subtitle={t(
          lang,
          "Ask practical everyday questions grounded strictly in your active city's live Open-Meteo readings and forecasts.",
          'अपने शहर के लाइव Open-Meteo डेटा और पूर्वानुमान के आधार पर दैनिक वायु गुणवत्ता से जुड़े प्रश्न पूछें।'
        )}
        actions={
          <div className="flex items-center gap-2.5">
            <SegmentedControl<'auto' | 'en' | 'hi'>
              layoutGroupId="copilot-lang"
              ariaLabel="Assistant reply language"
              value={replyLang}
              onChange={setReplyLang}
              options={[
                { id: 'auto', label: 'Auto' },
                { id: 'en', label: 'English' },
                { id: 'hi', label: 'हिन्दी' },
              ]}
            />
            {messages.length > 0 && (
              <SecondaryButton
                type="button"
                onClick={() => onUpdateMessages(() => [])}
                className="h-9 px-3"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </SecondaryButton>
            )}
          </div>
        }
      />

      {/* Unified Grounded Context & Chat Canvas */}
      <SectionSurface padding="none" className="overflow-hidden flex flex-col min-h-[540px] max-h-[72vh]">
        {/* Grounded Context Ribbon */}
        <div className="px-5 py-3 border-b border-[var(--vayu-border)] bg-[var(--vayu-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--vayu-muted)]">
            <Wind className="w-3.5 h-3.5 text-[var(--vayu-accent)] shrink-0" />
            <span className="font-semibold text-[var(--vayu-text)]">
              {dataset ? dataset.location.name : 'No live city loaded'}
            </span>
            {dataset && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {standardMeta.shortName}{' '}
                  <strong style={{ color: category.color }}>{currentAqi ?? '—'}</strong> ({category.label})
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  PM2.5 {dataset.current.pollutants.pm2_5 ?? '—'} µg/m³
                </span>
              </>
            )}
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={shareFamilyOptIn}
              onChange={(e) => setShareFamilyOptIn(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-[#20B879]"
            />
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--vayu-accent)]" />
            <span className="text-[var(--vayu-text)] font-medium">
              Include household summary ({familyMembers.length})
            </span>
          </label>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-6">
          {messages.length === 0 ? (
            <div className="py-6 max-w-2xl mx-auto space-y-7">
              <div className="text-center space-y-2">
                <h2 className="font-display text-xl font-bold tracking-tight">
                  How can I help you navigate today&apos;s air?
                </h2>
                <p className="text-sm text-[var(--vayu-muted)] leading-relaxed">
                  Vayu Copilot explains measured pollutant trends, timing windows, and indoor steps in plain English or Hindi—never inventing readings or replacing medical care.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    disabled={sending}
                    className="vayu-pressable text-left px-4 py-3 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] hover:border-[var(--vayu-accent)]/60 hover:bg-[var(--vayu-elevated)]/60 text-xs sm:text-[13px] text-[var(--vayu-text)] leading-snug cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[85%] sm:max-w-[68%] rounded-2xl rounded-br-sm bg-[#16865B] dark:bg-[#20B879] text-white dark:text-[#071B17] px-4 py-3 text-sm font-medium leading-relaxed">
                    {msg.text}
                  </div>
                ) : msg.error ? (
                  <div className="max-w-[92%] sm:max-w-[82%] rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/[0.07] p-4 text-sm space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-[#EF4444]">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>Unable to reach Vayu Copilot</span>
                    </div>
                    <p className="text-xs text-[var(--vayu-text)] leading-relaxed">{msg.text}</p>
                    {msg.retryQuestion && (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => {
                          onUpdateMessages((prev) => prev.filter((m) => m.id !== msg.id));
                          sendMessage(msg.retryQuestion!);
                        }}
                        className="vayu-pressable inline-flex items-center gap-1.5 text-xs font-semibold text-[#EF4444] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry question
                      </button>
                    )}
                  </div>
                ) : (
                  <article className="max-w-[95%] sm:max-w-[84%] rounded-2xl rounded-bl-sm border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] p-5 space-y-4">
                    <div className="flex items-center justify-between gap-3 text-xs text-[var(--vayu-muted)]">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-semibold text-[var(--vayu-accent)]">Vayu Copilot</span>
                        <span aria-hidden="true">·</span>
                        <span>{basisLabel(msg.dataBasis)}</span>
                        {msg.groundedLocation && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{msg.groundedLocation}</span>
                          </>
                        )}
                        {msg.includedFamilyContext && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Family context included</span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg)}
                        aria-label="Copy response"
                        className="inline-flex items-center gap-1 text-xs hover:text-[var(--vayu-text)] shrink-0 cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[var(--vayu-accent)]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    {msg.summary && (
                      <div className="font-display font-semibold text-[15.5px] leading-snug text-[var(--vayu-text)]">
                        {msg.summary}
                      </div>
                    )}

                    <div className="text-sm text-[var(--vayu-text-secondary)] leading-relaxed whitespace-pre-line">
                      {msg.text}
                    </div>

                    {msg.recommendations && msg.recommendations.length > 0 && (
                      <div className="pt-3.5 border-t border-[var(--vayu-border)] space-y-2">
                        <div className="text-xs font-semibold text-[var(--vayu-text)]">
                          Practical Recommendations
                        </div>
                        <ul className="space-y-1.5 text-sm">
                          {msg.recommendations.map((rec, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="font-mono-num text-xs text-[var(--vayu-accent)] mt-0.5 shrink-0">
                                0{idx + 1}.
                              </span>
                              <span className="text-[var(--vayu-text-secondary)] leading-relaxed">
                                {rec}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.uncertaintyNote && (
                      <div className="pt-3 border-t border-[var(--vayu-border)] flex items-start gap-2 text-[11px] text-[var(--vayu-muted)]">
                        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{msg.uncertaintyNote}</span>
                      </div>
                    )}
                  </article>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start" aria-live="polite">
              <div className="rounded-2xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] px-4 py-3 text-xs text-[var(--vayu-muted)] inline-flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--vayu-accent)]" />
                <span>Interpreting supplied air quality readings…</span>
              </div>
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Prompt Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-4 sm:px-5 border-t border-[var(--vayu-border)] bg-[var(--vayu-surface)]"
        >
          <div className="flex items-center gap-2.5">
            <label htmlFor="copilot-input" className="sr-only">
              Ask Vayu Copilot a question
            </label>
            <input
              id="copilot-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              maxLength={1500}
              placeholder={
                replyLang === 'hi'
                  ? 'वायु गुणवत्ता, व्यायाम या घर की हवा के बारे में पूछें…'
                  : 'Ask about running, windows, masks, PM2.5, or today’s forecast…'
              }
              className="flex-1 min-w-0 h-11 px-4 rounded-xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-subtle)] text-sm placeholder:text-[var(--vayu-muted)]"
            />
            <PrimaryButton
              type="submit"
              disabled={sending || input.trim().length === 0}
              className="h-11 px-5"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </PrimaryButton>
          </div>
          <p className="mt-2 text-[11px] text-[var(--vayu-muted)]">
            Grounded in Open-Meteo modelled data and general public guidance—never a substitute for medical care. Family details remain private unless opted in above.
          </p>
        </form>
      </SectionSurface>
    </div>
  );
}
