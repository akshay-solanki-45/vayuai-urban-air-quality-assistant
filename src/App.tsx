/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewSection } from './components/sections/OverviewSection';

const ExplorerSection = lazy(() =>
  import('./components/sections/ExplorerSection').then((m) => ({ default: m.ExplorerSection }))
);
const PlannerSection = lazy(() =>
  import('./components/sections/PlannerSection').then((m) => ({ default: m.PlannerSection }))
);
const CopilotSection = lazy(() =>
  import('./components/sections/CopilotSection').then((m) => ({ default: m.CopilotSection }))
);
const GuardianSection = lazy(() =>
  import('./components/sections/GuardianSection').then((m) => ({ default: m.GuardianSection }))
);
const IndoorSection = lazy(() =>
  import('./components/sections/IndoorSection').then((m) => ({ default: m.IndoorSection }))
);
const HealthSection = lazy(() =>
  import('./components/sections/HealthSection').then((m) => ({ default: m.HealthSection }))
);
const GreenSection = lazy(() =>
  import('./components/sections/GreenSection').then((m) => ({ default: m.GreenSection }))
);
const CommunitySection = lazy(() =>
  import('./components/sections/CommunitySection').then((m) => ({ default: m.CommunitySection }))
);
const ReportsSection = lazy(() =>
  import('./components/sections/ReportsSection').then((m) => ({ default: m.ReportsSection }))
);
const SettingsSection = lazy(() =>
  import('./components/sections/SettingsSection').then((m) => ({ default: m.SettingsSection }))
);

function SectionLoadingFallback() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading section">
      <div className="h-14 w-64 rounded-xl vayu-skeleton" />
      <div className="h-56 rounded-2xl vayu-skeleton" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="h-44 rounded-2xl vayu-skeleton" />
        <div className="h-44 rounded-2xl vayu-skeleton" />
      </div>
    </div>
  );
}
import {
  PRESET_CITIES,
  findBestForecastWindow,
  getAqiCategory,
  getAqiValueForStandard,
  getStandardMeta,
} from './lib/aqi';
import {
  DEFAULT_FAMILY_PROFILES,
  DEFAULT_SCHEDULE,
  DEFAULT_SETTINGS,
  clearAllVayuLocalData,
  getInitialFavourites,
  getInitialObservations,
  loadLocal,
  loadSettings,
  saveLocal,
} from './lib/storage';
import { fetchAirQualityForCity } from './services/airApi';
import type {
  AirQualityDataset,
  AppNotificationItem,
  CityLocation,
  CopilotMessage,
  FamilyMember,
  IndoorObservation,
  NavSectionId,
  PlannerSchedule,
  ToastItem,
  UserSettings,
} from './types/air';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');

  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [favourites, setFavourites] = useState<CityLocation[]>(() => getInitialFavourites());
  const [recentSearches, setRecentSearches] = useState<CityLocation[]>(() =>
    loadLocal<CityLocation[]>('recent_searches', [])
  );

  const [currentCity, setCurrentCity] = useState<CityLocation>(() => {
    const savedFavs = getInitialFavourites();
    const savedSettings = loadSettings();
    return (
      savedFavs.find((c) => c.id === savedSettings.defaultLocationId) ||
      PRESET_CITIES.find((c) => c.id === savedSettings.defaultLocationId) ||
      savedFavs[0] ||
      PRESET_CITIES[0]
    );
  });

  const [dataset, setDataset] = useState<AirQualityDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const todayKey = new Date().toISOString().slice(0, 10);
  const [completedActions, setCompletedActions] = useState<Record<string, boolean>>(() =>
    loadLocal<Record<string, boolean>>(`actions_${todayKey}`, {})
  );
  const [customActions, setCustomActions] = useState<Array<{ id: string; text: string }>>(() =>
    loadLocal<Array<{ id: string; text: string }>>(`custom_actions_${todayKey}`, [])
  );

  const [schedule, setSchedule] = useState<PlannerSchedule>(() =>
    loadLocal<PlannerSchedule>('planner_schedule', DEFAULT_SCHEDULE)
  );
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>(() =>
    loadLocal<FamilyMember[]>('family_profiles', DEFAULT_FAMILY_PROFILES)
  );
  const [indoorObservations, setIndoorObservations] = useState<IndoorObservation[]>(() =>
    getInitialObservations()
  );
  const [indoorChecklist, setIndoorChecklist] = useState<Record<string, boolean>>(() =>
    loadLocal<Record<string, boolean>>('indoor_checklist', {})
  );
  const [completedGreenIds, setCompletedGreenIds] = useState<Record<string, boolean>>(() =>
    loadLocal<Record<string, boolean>>('green_checklist', {})
  );
  const [joinedChallenges, setJoinedChallenges] = useState<Record<string, number>>(() =>
    loadLocal<Record<string, number>>('community_challenges', {})
  );

  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([]);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<Record<string, boolean>>(() =>
    loadLocal<Record<string, boolean>>('read_notifications', {})
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notifiedBrowserRef = useRef<Set<string>>(new Set());
  const requestSeqRef = useRef(0);

  const showToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = settings.language === 'hi' ? 'hi' : 'en';
    saveLocal('settings', settings);
  }, [settings]);

  useEffect(() => saveLocal('favourites', favourites), [favourites]);
  useEffect(() => saveLocal('recent_searches', recentSearches), [recentSearches]);
  useEffect(() => saveLocal(`actions_${todayKey}`, completedActions), [completedActions, todayKey]);
  useEffect(() => saveLocal(`custom_actions_${todayKey}`, customActions), [customActions, todayKey]);
  useEffect(() => saveLocal('planner_schedule', schedule), [schedule]);
  useEffect(() => saveLocal('family_profiles', familyMembers), [familyMembers]);
  useEffect(() => saveLocal('indoor_observations', indoorObservations), [indoorObservations]);
  useEffect(() => saveLocal('indoor_checklist', indoorChecklist), [indoorChecklist]);
  useEffect(() => saveLocal('green_checklist', completedGreenIds), [completedGreenIds]);
  useEffect(() => saveLocal('community_challenges', joinedChallenges), [joinedChallenges]);
  useEffect(() => saveLocal('read_notifications', readNotifIds), [readNotifIds]);

  const loadCityAir = useCallback(
    async (city: CityLocation, forceRefresh = false) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setError(null);
      setDataset((prev) => (prev && prev.location.id === city.id ? prev : null));
      try {
        const data = await fetchAirQualityForCity(city, { forceRefresh });
        if (seq !== requestSeqRef.current) return;
        setDataset(data);
        if (forceRefresh) {
          showToast(`Updated live readings for ${city.name}.`, 'success');
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        const msg = err instanceof Error ? err.message : 'Unable to load air quality data.';
        setError(msg);
        if (forceRefresh) {
          showToast(msg, 'error');
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadCityAir(currentCity, false);
  }, [currentCity, loadCityAir]);

  useEffect(() => {
    if (!dataset) return;
    const standard = settings.aqiStandard;
    const meta = getStandardMeta(standard);
    const aqi = getAqiValueForStandard(dataset.current, standard);
    const cat = getAqiCategory(aqi, standard);
    const best = findBestForecastWindow(dataset.hourly, standard, 5, 21, 2);
    const nextAlerts: AppNotificationItem[] = [];

    if (aqi !== null && aqi >= settings.notifications.aqiThreshold) {
      const alertId = `threshold-${dataset.location.id}-${aqi}-${standard}`;
      nextAlerts.push({
        id: alertId,
        title: `AQI Alert: ${aqi} (${cat.label})`,
        body: `${dataset.location.name} crossed your ${settings.notifications.aqiThreshold} ${meta.shortName} threshold. ${cat.recommendation}`,
        severity: 'alert',
        createdAt: dataset.fetchedAt,
        locationName: dataset.location.name,
        read: Boolean(readNotifIds[alertId]),
      });

      if (
        settings.notifications.browserPermission === 'granted' &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        !notifiedBrowserRef.current.has(alertId)
      ) {
        notifiedBrowserRef.current.add(alertId);
        try {
          new window.Notification(`VayuAI Alert: ${dataset.location.name}`, {
            body: `${meta.shortName} is ${aqi} (${cat.label}). ${cat.recommendation}`,
          });
        } catch {
          // Ignore browser notification exceptions in sandboxed iframes
        }
      }
    }

    if (settings.notifications.favorableWindowEnabled && best) {
      const winId = `window-${dataset.location.id}-${best.startIso}`;
      nextAlerts.push({
        id: winId,
        title: `Best Outdoor Window: ${best.label}`,
        body: `Forecast dips near ${best.avgAqi} ${meta.shortName} during ${best.label} in ${dataset.location.name}.`,
        severity: 'info',
        createdAt: dataset.fetchedAt,
        locationName: dataset.location.name,
        read: Boolean(readNotifIds[winId]),
      });
    }

    if (settings.notifications.dailySummaryEnabled && aqi !== null) {
      const sumId = `summary-${dataset.location.id}-${todayKey}`;
      nextAlerts.push({
        id: sumId,
        title: `Daily Air Summary`,
        body: `${dataset.location.name} is currently ${aqi} ${meta.shortName} (${cat.label}). PM2.5: ${dataset.current.pollutants.pm2_5 ?? '—'} µg/m³.`,
        severity: 'advisory',
        createdAt: dataset.fetchedAt,
        locationName: dataset.location.name,
        read: true,
      });
    }

    setNotifications(nextAlerts);
  }, [dataset, settings.aqiStandard, settings.notifications, todayKey, readNotifIds]);

  const handleToggleFavourite = (city: CityLocation) => {
    const exists = favourites.some((c) => c.id === city.id);
    if (exists) {
      if (favourites.length <= 1) {
        showToast('Keep at least one favourite city saved.', 'info');
        return;
      }
      const remaining = favourites.filter((c) => c.id !== city.id);
      setFavourites(remaining);
      if (settings.defaultLocationId === city.id && remaining[0]) {
        setSettings((prev) => ({ ...prev, defaultLocationId: remaining[0].id }));
      }
      showToast(`Removed ${city.name} from favourites.`, 'info');
      return;
    }
    setFavourites((prev) => [city, ...prev]);
    showToast(`Saved ${city.name} to favourites.`, 'success');
  };

  const handleAddRecentSearch = (city: CityLocation) => {
    setRecentSearches((prev) => [city, ...prev.filter((c) => c.id !== city.id)].slice(0, 8));
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Browser notifications are not supported on this device.', 'error');
      return;
    }
    try {
      const permission = await window.Notification.requestPermission();
      setSettings((prev) => ({
        ...prev,
        notifications: {
          ...prev.notifications,
          browserPermission: permission as 'default' | 'granted' | 'denied',
        },
      }));
      if (permission === 'granted') {
        showToast('Browser alerts enabled while VayuAI is open.', 'success');
      } else {
        showToast('Browser notification permission was not granted.', 'info');
      }
    } catch {
      showToast('Could not request notification permission in this context.', 'error');
    }
  };

  const handleClearAllData = () => {
    clearAllVayuLocalData();
    setSettings(DEFAULT_SETTINGS);
    setFavourites([PRESET_CITIES[0], PRESET_CITIES[1], PRESET_CITIES[2]]);
    setRecentSearches([]);
    setCompletedActions({});
    setCustomActions([]);
    setSchedule(DEFAULT_SCHEDULE);
    setFamilyMembers(DEFAULT_FAMILY_PROFILES);
    setIndoorObservations([]);
    setIndoorChecklist({});
    setCompletedGreenIds({});
    setJoinedChallenges({});
    setCopilotMessages([]);
    setReadNotifIds({});
    setCurrentCity(PRESET_CITIES[0]);
    showToast('Cleared all locally stored personal data and reset defaults.', 'success');
  };

  const lastUpdatedLabel = useMemo(() => {
    if (!dataset?.currentTime) return '';
    return dataset.currentTime.replace('T', ' ');
  }, [dataset]);

  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, settings.aqiStandard) : null;
  const currentCategory = getAqiCategory(currentAqi, settings.aqiStandard);

  const completedTodayCount = Object.values(completedActions).filter(Boolean).length;
  const completedGreenCount = Object.values(completedGreenIds).filter(Boolean).length;

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        currentCity={currentCity}
        currentAqi={currentAqi}
        currentAqiColor={currentCategory.color}
        currentAqiLabel={settings.language === 'hi' ? currentCategory.labelHi : currentCategory.label}
        favourites={favourites}
        onSelectCity={setCurrentCity}
        settings={settings}
        onToggleTheme={() =>
          setSettings((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))
        }
        onRefresh={() => loadCityAir(currentCity, true)}
        isLoading={loading}
        lastUpdatedLabel={lastUpdatedLabel}
        notifications={notifications}
        onMarkAllNotificationsRead={() => {
          setReadNotifIds((prev) => {
            const next = { ...prev };
            notifications.forEach((n) => {
              next[n.id] = true;
            });
            return next;
          });
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        }}
      >
        {activeSection !== 'overview' && error && !dataset && (
          <div
            role="alert"
            className="mb-6 px-4 py-3 rounded-xl border border-[#F97316]/35 bg-[#F97316]/10 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3"
          >
            <span>
              Live air quality data for <strong>{currentCity.name}</strong> is temporarily unavailable: {error}
            </span>
            <button
              type="button"
              onClick={() => loadCityAir(currentCity, true)}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Retry Live Feed
            </button>
          </div>
        )}

        {activeSection === 'overview' && (
          <OverviewSection
            dataset={dataset}
            loading={loading}
            error={error}
            settings={settings}
            completedActions={completedActions}
            customActions={customActions}
            onToggleAction={(id) =>
              setCompletedActions((prev) => ({ ...prev, [id]: !prev[id] }))
            }
            onAddCustomAction={(text) => {
              setCustomActions((prev) => [...prev, { id: `cust-${Date.now()}`, text }]);
              showToast('Added personal reminder to today’s checklist.', 'success');
            }}
            onDeleteCustomAction={(id) => {
              setCustomActions((prev) => prev.filter((a) => a.id !== id));
              setCompletedActions((prev) => {
                const copy = { ...prev };
                delete copy[id];
                return copy;
              });
              showToast('Removed personal reminder.', 'info');
            }}
            onRetry={() => loadCityAir(currentCity, true)}
            onNavigate={setActiveSection}
          />
        )}

        <Suspense fallback={<SectionLoadingFallback />}>
        {activeSection === 'explorer' && (
          <ExplorerSection
            currentCity={currentCity}
            currentDataset={dataset}
            favourites={favourites}
            recentSearches={recentSearches}
            settings={settings}
            onSelectCity={setCurrentCity}
            onToggleFavourite={handleToggleFavourite}
            onAddRecentSearch={handleAddRecentSearch}
            onNotify={showToast}
          />
        )}

        {activeSection === 'planner' && (
          <PlannerSection
            dataset={dataset}
            schedule={schedule}
            onUpdateSchedule={setSchedule}
            settings={settings}
          />
        )}

        {activeSection === 'copilot' && (
          <CopilotSection
            dataset={dataset}
            familyMembers={familyMembers}
            settings={settings}
            messages={copilotMessages}
            onUpdateMessages={setCopilotMessages}
            onNotify={showToast}
          />
        )}

        {activeSection === 'guardian' && (
          <GuardianSection
            dataset={dataset}
            members={familyMembers}
            onAddMember={(member) =>
              setFamilyMembers((prev) => [...prev, { ...member, id: `fam-${Date.now()}` }])
            }
            onUpdateMember={(updated) =>
              setFamilyMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)))
            }
            onRemoveMember={(id) =>
              setFamilyMembers((prev) => prev.filter((m) => m.id !== id))
            }
            settings={settings}
            onNotify={showToast}
          />
        )}

        {activeSection === 'indoor' && (
          <IndoorSection
            dataset={dataset}
            settings={settings}
            observations={indoorObservations}
            onAddObservation={(obs) =>
              setIndoorObservations((prev) => [
                { ...obs, id: `obs-${Date.now()}`, createdAt: new Date().toISOString() },
                ...prev,
              ])
            }
            onDeleteObservation={(id) =>
              setIndoorObservations((prev) => prev.filter((o) => o.id !== id))
            }
            indoorChecklist={indoorChecklist}
            onToggleChecklist={(id) =>
              setIndoorChecklist((prev) => ({ ...prev, [id]: !prev[id] }))
            }
            onNotify={showToast}
          />
        )}

        {activeSection === 'health' && (
          <HealthSection dataset={dataset} settings={settings} />
        )}

        {activeSection === 'green' && (
          <GreenSection
            dataset={dataset}
            settings={settings}
            completedGreenIds={completedGreenIds}
            onToggleGreenAction={(id) =>
              setCompletedGreenIds((prev) => ({ ...prev, [id]: !prev[id] }))
            }
            onResetGreenActions={() => {
              setCompletedGreenIds({});
              showToast('Reset weekly sustainability checklist.', 'info');
            }}
          />
        )}

        {activeSection === 'community' && (
          <CommunitySection
            dataset={dataset}
            settings={settings}
            joinedChallenges={joinedChallenges}
            onToggleJoinChallenge={(id) => {
              setJoinedChallenges((prev) => {
                if (id in prev) {
                  const copy = { ...prev };
                  delete copy[id];
                  showToast('Left challenge.', 'info');
                  return copy;
                }
                showToast('Joined challenge! Log your daily actions to track progress.', 'success');
                return { ...prev, [id]: 0 };
              });
            }}
            onLogChallengeDay={(id, targetDays) => {
              setJoinedChallenges((prev) => {
                const next = Math.min(targetDays, (prev[id] || 0) + 1);
                return { ...prev, [id]: next };
              });
              showToast('Logged eco-action day.', 'success');
            }}
            onNotify={showToast}
          />
        )}

        {activeSection === 'reports' && (
          <ReportsSection
            dataset={dataset}
            favourites={favourites}
            completedTodayCount={completedTodayCount}
            completedGreenCount={completedGreenCount}
            settings={settings}
            onNotify={showToast}
          />
        )}

        {activeSection === 'settings' && (
          <SettingsSection
            settings={settings}
            favourites={favourites}
            onUpdateSettings={setSettings}
            onClearAllData={handleClearAllData}
            onRequestBrowserNotifications={handleRequestBrowserNotifications}
            onNotify={showToast}
          />
        )}
        </Suspense>
      </AppShell>

      {/* Smooth Animated Toast Notification Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-16 lg:bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto px-4 py-2.5 rounded-xl border shadow-lg text-xs font-medium backdrop-blur-md ${
                toast.tone === 'error'
                  ? 'bg-[#EF4444] text-white border-[#EF4444]'
                  : toast.tone === 'success'
                    ? 'bg-[#0D2620] text-[#F2F6EF] border-[#20B879]/50'
                    : 'vayu-popover text-[var(--vayu-text)]'
              }`}
            >
              {toast.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      </ErrorBoundary>
    </MotionConfig>
  );
}
