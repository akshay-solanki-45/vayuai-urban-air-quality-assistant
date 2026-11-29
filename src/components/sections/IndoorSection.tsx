import { useState } from 'react';
import {
  BedDouble,
  BookOpen,
  Check,
  ChefHat,
  Info,
  Plus,
  Sofa,
  Trash2,
  Wind,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  PrimaryButton,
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
  IndoorObservation,
  UserSettings,
} from '../../types/air';

interface IndoorSectionProps {
  dataset: AirQualityDataset | null;
  settings: UserSettings;
  observations: IndoorObservation[];
  onAddObservation: (obs: Omit<IndoorObservation, 'id' | 'createdAt'>) => void;
  onDeleteObservation: (id: string) => void;
  indoorChecklist: Record<string, boolean>;
  onToggleChecklist: (id: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

type RoomId = IndoorObservation['room'];

const ROOMS: Array<{
  id: RoomId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  keySources: string;
  ventilationTip: (outdoorLevel: number) => string;
  practicalSteps: string[];
}> = [
  {
    id: 'bedroom',
    label: 'Bedroom',
    icon: BedDouble,
    keySources: 'Settled fabric dust, dust mites, overnight CO₂ buildup in sealed rooms, and outdoor seepage.',
    ventilationTip: (level) =>
      level <= 2
        ? 'Outdoor air is clean enough to cross-ventilate for 15–20 minutes before sleep to flush CO₂.'
        : 'Keep bedroom windows shut overnight; if using a HEPA purifier, run it on quiet mode 30 minutes before bedtime.',
    practicalSteps: [
      'Wash pillow covers and bedsheets weekly in warm water to cut trapped dust.',
      'Avoid burning mosquito coils, incense, or scented candles inside closed sleeping areas.',
      'Wet-mop floors rather than dry-sweeping so fine particles do not re-suspend into the air.',
    ],
  },
  {
    id: 'living_room',
    label: 'Living Room',
    icon: Sofa,
    keySources: 'Tracked-in street dust, upholstery lint, open balconies near roadways, and indoor smoke.',
    ventilationTip: (level) =>
      level <= 2
        ? 'Open opposite windows or balcony doors during lighter traffic hours for fresh air exchange.'
        : 'Keep balcony doors closed during haze; seal visible window gaps with simple weather-stripping tape.',
    practicalSteps: [
      'Keep a shoe rack at the entrance—outdoor footwear brings heavy road PM10 dust inside.',
      'Vacuum rugs and curtains with a HEPA-filtered vacuum or wipe surfaces with a damp microfiber cloth.',
      'Remember: houseplants add calm, but studies show normal room plants cannot replace ventilation or HEPA filtration for PM2.5.',
    ],
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    icon: ChefHat,
    keySources: 'High-heat frying (tadka), gas stove NO₂ emissions, boiling steam/humidity, and toaster smoke.',
    ventilationTip: () =>
      'Always run an externally vented chimney/exhaust fan during and for 10 minutes after cooking—even on high outdoor AQI days—because cooking smoke spikes indoor PM2.5 rapidly.',
    practicalSteps: [
      'Turn on the kitchen chimney or exhaust fan BEFORE lighting the stove.',
      'Use lids on pots and cook on back burners closer to the exhaust hood when possible.',
      'Clean chimney baffle filters every 3–4 weeks so airflow stays effective.',
    ],
  },
  {
    id: 'study',
    label: 'Study',
    icon: BookOpen,
    keySources: 'Elevated CO₂ in closed AC rooms causing drowsiness, printer dust, and dry air.',
    ventilationTip: (level) =>
      level <= 2
        ? 'Crack a window or take a 10-minute door-open airflow break every 90 minutes to keep focus sharp.'
        : 'Keep outdoor air out during haze, but briefly circulate air with the rest of the home to prevent stuffy CO₂ buildup.',
    practicalSteps: [
      'Place printers away from your immediate breathing zone and wipe desk dust weekly with a damp cloth.',
      'Aim for comfortable indoor relative humidity (40–60%)—too dry irritates throats; too damp encourages mould.',
      'Check AC mesh filters monthly; clean filters improve airflow and trap coarse dust.',
    ],
  },
];

const INDOOR_CHECKLIST_ITEMS = [
  { id: 'ind_wet_mop', label: 'Use damp mopping or wet cloth wiping instead of dry sweeping' },
  { id: 'ind_exhaust', label: 'Run kitchen chimney or exhaust fan while cooking' },
  { id: 'ind_shoes', label: 'Leave outdoor shoes at the entrance mat' },
  { id: 'ind_smoke', label: 'Avoid indoor incense, dhoop, coils, or smoking in closed rooms' },
  { id: 'ind_ac_filter', label: 'Clean AC / purifier pre-filters on schedule (every 2–4 weeks)' },
  { id: 'ind_humidity', label: 'Prevent damp corners and fix leaks to avoid mould spores' },
];

export function IndoorSection({
  dataset,
  settings,
  observations,
  onAddObservation,
  onDeleteObservation,
  indoorChecklist,
  onToggleChecklist,
  onNotify,
}: IndoorSectionProps) {
  const [selectedRoom, setSelectedRoom] = useState<RoomId>('bedroom');
  const [airFeel, setAirFeel] = useState<IndoorObservation['airFeel']>('fresh');
  const [windowsOpen, setWindowsOpen] = useState(false);
  const [purifierRunning, setPurifierRunning] = useState(false);
  const [obsNotes, setObsNotes] = useState('');

  const lang = settings.language;
  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);
  const outdoorAqi = dataset ? getAqiValueForStandard(dataset.current, standard) : null;
  const category = getAqiCategory(outdoorAqi, standard);
  const bestWindow = dataset ? findBestForecastWindow(dataset.hourly, standard, 7, 20, 2) : null;

  const activeRoom = ROOMS.find((r) => r.id === selectedRoom) || ROOMS[0];
  const roomLogs = observations.filter((o) => o.room === selectedRoom);

  const handleLogObservation = (e: React.FormEvent) => {
    e.preventDefault();
    onAddObservation({
      room: selectedRoom,
      airFeel,
      windowsOpen,
      purifierRunning,
      notes: obsNotes.trim(),
    });
    setObsNotes('');
    onNotify(`Logged manual observation for ${activeRoom.label}.`, 'success');
  };

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={<span>Outdoor-to-Indoor Ventilation · Room Playbooks · Manual Logs</span>}
        title={t(lang, 'Indoor Air Intelligence', 'इनडोर वायु इंटेलिजेंस')}
        subtitle={t(
          lang,
          `Room-by-room ventilation timing, dust & cooking smoke control, and manual observation logging informed by outdoor air in ${dataset?.location.name || 'your city'}.`,
          `${dataset?.location.name || 'आपके शहर'} की बाहरी हवा के आधार पर कमरों के वेंटिलेशन और स्वच्छ हवा के उपाय।`
        )}
      />

      <NoticeBar icon={Info} tone="accent" title="Honest Data Separation (No Connected Indoor Sensor):">
        VayuAI does not measure actual indoor AQI without a physical monitor. This workspace clearly separates{' '}
        <strong className="text-[var(--vayu-text)]">Outdoor Open-Meteo Data</strong> ({outdoorAqi ?? '—'} {standardMeta.shortName}),{' '}
        <strong className="text-[var(--vayu-text)]">Manual Room Observations</strong>, and{' '}
        <strong className="text-[var(--vayu-text)]">General Indoor Guidance</strong>.
      </NoticeBar>

      {/* Unified Outdoor-to-Indoor Ventilation Strip */}
      <SectionSurface padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--vayu-border)]">
          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Outdoor Reference ({dataset?.location.name || 'City'})</div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-display text-3xl font-bold font-mono-num" style={{ color: category.color }}>
                {outdoorAqi ?? '—'}
              </span>
              <span className="text-sm font-semibold">{category.label}</span>
            </div>
            <div className="text-xs text-[var(--vayu-muted)] mt-1 font-mono-num">
              RH {dataset?.weather?.relative_humidity_2m ?? '—'}% · Wind {dataset?.weather?.wind_speed_10m ?? '—'} km/h
            </div>
          </div>

          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Window Strategy Right Now</div>
            <div className="mt-2 font-display text-xl font-bold">
              {category.level <= 2 ? 'Open for Fresh Air' : category.level === 3 ? 'Timed Brief Venting' : 'Keep Closed & Filter'}
            </div>
            <p className="text-xs text-[var(--vayu-muted)] mt-1 leading-relaxed">
              {category.ventilationGuidance}
            </p>
          </div>

          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Cleanest Ventilation Window</div>
            <div className="mt-2 font-display text-xl font-bold font-mono-num">
              {bestWindow ? bestWindow.label : 'Check hourly chart'}
            </div>
            <p className="text-xs text-[var(--vayu-muted)] mt-1 leading-relaxed">
              {bestWindow
                ? `Forecast dips near ${bestWindow.avgAqi} ${standardMeta.shortName}. Ideal time to refresh stale rooms.`
                : 'Hourly forecast not loaded.'}
            </p>
          </div>
        </div>
      </SectionSurface>

      {/* Room-Specific Playbook + Manual Logger */}
      <SectionSurface className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold tracking-tight">Room-Specific Playbook</h2>
          <SegmentedControl<RoomId>
            layoutGroupId="indoor-room"
            ariaLabel="Select room"
            value={selectedRoom}
            onChange={setSelectedRoom}
            options={ROOMS.map((r) => ({ id: r.id, label: r.label, icon: r.icon }))}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-5 border-t border-[var(--vayu-border)]">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <div className="text-xs font-medium text-[var(--vayu-muted)]">
                Typical Sources in {activeRoom.label}
              </div>
              <p className="mt-1 text-sm text-[var(--vayu-text-secondary)] leading-relaxed">
                {activeRoom.keySources}
              </p>
            </div>

            <div>
              <div className="text-xs font-medium text-[var(--vayu-muted)] flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5 text-[var(--vayu-accent)]" />
                Ventilation Guidance Based on Current Outdoor Air
              </div>
              <p className="mt-1 text-sm text-[var(--vayu-text-secondary)] leading-relaxed">
                {activeRoom.ventilationTip(category.level)}
              </p>
            </div>

            <div>
              <div className="text-xs font-medium text-[var(--vayu-muted)] mb-2.5">Practical Steps</div>
              <ul className="space-y-2.5 text-sm text-[var(--vayu-text-secondary)]">
                {activeRoom.practicalSteps.map((step, i) => (
                  <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                    <span className="font-mono-num text-xs text-[var(--vayu-accent)] mt-0.5 shrink-0">
                      0{i + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5 pt-5 lg:pt-0 lg:pl-7 border-t lg:border-t-0 lg:border-l border-[var(--vayu-border)] space-y-4">
            <div>
              <h3 className="font-display font-semibold text-sm">
                Log Manual {activeRoom.label} Observation
              </h3>
              <p className="text-xs text-[var(--vayu-muted)] mt-0.5">
                Track how the room feels alongside outdoor conditions.
              </p>
            </div>

            <form onSubmit={handleLogObservation} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'fresh', label: 'Fresh' },
                    { id: 'stuffy', label: 'Stuffy' },
                    { id: 'dusty', label: 'Dusty' },
                    { id: 'smoky', label: 'Smoky / Odour' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAirFeel(opt.id)}
                    className={`vayu-pressable py-2 px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                      airFeel === opt.id
                        ? 'border-[var(--vayu-accent)] bg-[var(--vayu-accent-soft)] text-[var(--vayu-text)]'
                        : 'border-[var(--vayu-border)] bg-[var(--vayu-subtle)] text-[var(--vayu-muted)] hover:text-[var(--vayu-text)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={windowsOpen}
                    onChange={(e) => setWindowsOpen(e.target.checked)}
                    className="accent-[#20B879]"
                  />
                  <span>Windows open</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={purifierRunning}
                    onChange={(e) => setPurifierRunning(e.target.checked)}
                    className="accent-[#20B879]"
                  />
                  <span>HEPA purifier running</span>
                </label>
              </div>

              <input
                type="text"
                value={obsNotes}
                onChange={(e) => setObsNotes(e.target.value)}
                maxLength={120}
                placeholder="Optional note (e.g. after tadka cooking, cleaned filter)…"
                className="w-full h-9 px-3 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] text-xs"
              />

              <PrimaryButton type="submit" className="w-full h-9">
                <Plus className="w-3.5 h-3.5" />
                Save Observation
              </PrimaryButton>
            </form>

            <div className="pt-3.5 border-t border-[var(--vayu-border)] space-y-2 max-h-48 overflow-y-auto">
              <div className="text-[11px] font-medium text-[var(--vayu-muted)]">
                Recent {activeRoom.label} logs (Manual)
              </div>
              {roomLogs.length === 0 ? (
                <p className="text-xs text-[var(--vayu-muted)]">
                  No manual observations saved for {activeRoom.label.toLowerCase()} yet.
                </p>
              ) : (
                roomLogs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="text-xs flex items-start justify-between gap-2 py-1.5 border-b border-[var(--vayu-border)] last:border-0"
                  >
                    <div className="min-w-0">
                      <span className="font-medium capitalize">{log.airFeel}</span>
                      <span className="text-[var(--vayu-muted)]">
                        {' '}· {log.windowsOpen ? 'Windows open' : 'Windows closed'}
                        {log.purifierRunning ? ' · Purifier on' : ''}
                      </span>
                      <div className="text-[11px] font-mono-num text-[var(--vayu-muted)] mt-0.5">
                        {new Date(log.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                      {log.notes && <div className="text-[var(--vayu-muted)] truncate mt-0.5">{log.notes}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteObservation(log.id);
                        onNotify(`Deleted ${activeRoom.label.toLowerCase()} observation.`, 'info');
                      }}
                      aria-label="Delete observation"
                      className="text-[var(--vayu-muted)] hover:text-[#EF4444] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </SectionSurface>

      {/* Editorial Education + Indoor Checklist Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-6 space-y-5">
          <h2 className="font-display text-lg font-semibold tracking-tight">
            Purifiers, Filters & Humidity Basics
          </h2>
          <div className="divide-y divide-[var(--vayu-border)] border-t border-[var(--vayu-border)]">
            <div className="py-4">
              <h3 className="text-sm font-semibold text-[var(--vayu-text)]">True HEPA (H13/H14) & CADR</h3>
              <p className="mt-1 text-xs text-[var(--vayu-muted)] leading-relaxed">
                Choose mechanical True HEPA filters sized to your room&apos;s Clean Air Delivery Rate (CADR). Avoid ionizers or ozone-generating units, as ground-level ozone irritates airways.
              </p>
            </div>
            <div className="py-4">
              <h3 className="text-sm font-semibold text-[var(--vayu-text)]">Filter Maintenance Schedule</h3>
              <p className="mt-1 text-xs text-[var(--vayu-muted)] leading-relaxed">
                In high-dust Indian cities, vacuum or rinse washable pre-filters every 2–3 weeks and replace HEPA cartridges every 6–12 months based on operating hours.
              </p>
            </div>
            <div className="py-4">
              <h3 className="text-sm font-semibold text-[var(--vayu-text)]">Humidity & Freshness Balance</h3>
              <p className="mt-1 text-xs text-[var(--vayu-muted)] leading-relaxed">
                Target 40–60% relative humidity. Excess monsoon moisture encourages mould spores, while tightly sealed winter rooms build up stale CO₂ unless aired during cleaner midday windows.
              </p>
            </div>
          </div>
        </section>

        <SectionSurface className="lg:col-span-6">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-display text-base font-semibold tracking-tight">Indoor Air Checklist</h2>
            <span className="text-xs font-mono-num text-[var(--vayu-muted)]">
              {INDOOR_CHECKLIST_ITEMS.filter((i) => indoorChecklist[i.id]).length}/{INDOOR_CHECKLIST_ITEMS.length}
            </span>
          </div>
          <ul className="divide-y divide-[var(--vayu-border)]">
            {INDOOR_CHECKLIST_ITEMS.map((item) => {
              const checked = Boolean(indoorChecklist[item.id]);
              return (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onToggleChecklist(item.id)}
                    className="w-full text-left flex items-center gap-3 group cursor-pointer"
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-[var(--vayu-accent)] border-[var(--vayu-accent)] text-white dark:text-[#071B17]'
                          : 'border-[var(--vayu-border-strong)] group-hover:border-[var(--vayu-accent)]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>
                    <span className={`text-sm ${checked ? 'line-through text-[var(--vayu-muted)]' : ''}`}>
                      {item.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </SectionSurface>
      </div>
    </div>
  );
}
