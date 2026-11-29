import { useState } from 'react';
import {
  Bell,
  Download,
  Globe,
  Info,
  Moon,
  Shield,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  SecondaryButton,
  SectionSurface,
  SegmentedControl,
} from '../ui/Primitives';
import { getStandardMeta, normalizeThresholdForStandard } from '../../lib/aqi';
import { t } from '../../lib/i18n';
import { exportAllVayuLocalData } from '../../lib/storage';
import type {
  AqiStandard,
  CityLocation,
  LanguageCode,
  TempUnit,
  ThemeMode,
  UserSettings,
} from '../../types/air';

interface SettingsSectionProps {
  settings: UserSettings;
  favourites: CityLocation[];
  onUpdateSettings: (next: UserSettings) => void;
  onClearAllData: () => void;
  onRequestBrowserNotifications: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function SettingsSection({
  settings,
  favourites,
  onUpdateSettings,
  onClearAllData,
  onRequestBrowserNotifications,
  onNotify,
}: SettingsSectionProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  const handleExportLocalJson = () => {
    try {
      const snapshot = exportAllVayuLocalData();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vayuai-local-preferences.json';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Exported your locally stored VayuAI data as JSON.', 'success');
    } catch {
      onNotify('Could not export local data.', 'error');
    }
  };

  const standards: AqiStandard[] = ['in_naqi', 'us_aqi', 'eu_aqi'];
  const lang = settings.language;
  const activeStandardMeta = getStandardMeta(settings.aqiStandard);

  return (
    <div className="space-y-9 max-w-4xl">
      <PageHeader
        kicker={<span>{t(lang, 'Preferences · Standards · Local Privacy', 'प्राथमिकताएँ · मानक · स्थानीय गोपनीयता')}</span>}
        title={t(lang, 'Settings & Profile', 'सेटिंग्स व प्रोफ़ाइल')}
        subtitle={t(
          lang,
          'Customise your theme, AQI methodology, language, alert thresholds, and locally stored privacy controls.',
          'अपनी थीम, AQI मानक, भाषा, अलर्ट सीमा और स्थानीय डेटा गोपनीयता नियंत्रित करें।'
        )}
      />

      {/* Display, Units & Language */}
      <SectionSurface className="space-y-6">
        <h2 className="font-display text-base font-semibold tracking-tight">
          Appearance, Units & Language
        </h2>

        <div className="divide-y divide-[var(--vayu-border)]">
          <div className="py-4 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Theme Mode</div>
              <div className="text-xs text-[var(--vayu-muted)]">
                Switch between Deep Forest Dark and Botanical Light themes.
              </div>
            </div>
            <SegmentedControl<ThemeMode>
              layoutGroupId="settings-theme"
              ariaLabel="Theme mode"
              value={settings.theme}
              onChange={(theme) => onUpdateSettings({ ...settings, theme })}
              options={[
                { id: 'dark', label: 'Dark Forest', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
              ]}
            />
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Temperature Unit</div>
              <div className="text-xs text-[var(--vayu-muted)]">
                Used across atmospheric context and hourly summaries.
              </div>
            </div>
            <SegmentedControl<TempUnit>
              layoutGroupId="settings-temp"
              ariaLabel="Temperature unit"
              value={settings.tempUnit}
              onChange={(tempUnit) => onUpdateSettings({ ...settings, tempUnit })}
              options={[
                { id: 'C', label: '°C Celsius' },
                { id: 'F', label: '°F Fahrenheit' },
              ]}
            />
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[var(--vayu-accent)]" />
                Interface Language
              </div>
              <div className="text-xs text-[var(--vayu-muted)]">
                Updates navigation, greetings, categories, and Vayu Copilot defaults.
              </div>
            </div>
            <SegmentedControl<LanguageCode>
              layoutGroupId="settings-lang"
              ariaLabel="Interface language"
              value={settings.language}
              onChange={(language) => onUpdateSettings({ ...settings, language })}
              options={[
                { id: 'en', label: 'English' },
                { id: 'hi', label: 'हिन्दी (Hindi)' },
              ]}
            />
          </div>

          <div className="py-4 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Default Startup Location</div>
              <div className="text-xs text-[var(--vayu-muted)]">
                Automatically loads whenever you open VayuAI.
              </div>
            </div>
            <select
              value={settings.defaultLocationId}
              onChange={(e) =>
                onUpdateSettings({ ...settings, defaultLocationId: e.target.value })
              }
              aria-label="Default startup location"
              className="h-10 px-3 rounded-xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-subtle)] text-sm min-w-[200px]"
            >
              {favourites.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name} ({city.country})
                </option>
              ))}
            </select>
          </div>
        </div>
      </SectionSurface>

      {/* AQI Standard Selection */}
      <SectionSurface className="space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight">
            AQI Standard & Methodology
          </h2>
          <p className="text-xs text-[var(--vayu-muted)] mt-1">
            All gauges, band colours, trend charts, and multi-city comparisons strictly follow your chosen standard.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {standards.map((std) => {
            const meta = getStandardMeta(std);
            const active = settings.aqiStandard === std;
            return (
              <button
                key={std}
                type="button"
                onClick={() => {
                  const nextThreshold = normalizeThresholdForStandard(
                    settings.notifications.aqiThreshold,
                    std,
                    settings.aqiStandard
                  );
                  onUpdateSettings({
                    ...settings,
                    aqiStandard: std,
                    notifications: {
                      ...settings.notifications,
                      aqiThreshold: nextThreshold,
                    },
                  });
                  onNotify(`Switched AQI standard to ${meta.name}.`, 'info');
                }}
                className={`vayu-pressable p-4 rounded-xl border text-left cursor-pointer ${
                  active
                    ? 'border-[var(--vayu-accent)] bg-[var(--vayu-accent-soft)]'
                    : 'border-[var(--vayu-border)] bg-[var(--vayu-subtle)] hover:bg-[var(--vayu-elevated)]/70'
                }`}
              >
                <div className="font-display font-semibold text-sm text-[var(--vayu-text)]">
                  {meta.name}
                </div>
                <p className="mt-1.5 text-xs text-[var(--vayu-muted)] leading-relaxed">{meta.note}</p>
              </button>
            );
          })}
        </div>
      </SectionSurface>

      {/* Notification Preferences */}
      <SectionSurface className="space-y-5">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[var(--vayu-accent)]" />
          <h2 className="font-display text-base font-semibold tracking-tight">
            Notifications & Alert Thresholds
          </h2>
        </div>

        <div className="space-y-4">
          <label className="block text-xs space-y-2 max-w-md">
            <div className="flex justify-between">
              <span className="text-[var(--vayu-muted)]">Alert when active city AQI reaches or exceeds</span>
              <strong className="font-mono-num text-sm text-[var(--vayu-text)]">
                {settings.notifications.aqiThreshold} {activeStandardMeta.shortName}
              </strong>
            </div>
            <input
              type="range"
              min={settings.aqiStandard === 'eu_aqi' ? 20 : 50}
              max={settings.aqiStandard === 'eu_aqi' ? 100 : 350}
              step={10}
              value={normalizeThresholdForStandard(settings.notifications.aqiThreshold, settings.aqiStandard)}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    aqiThreshold: Number(e.target.value),
                  },
                })
              }
              className="w-full accent-[#20B879]"
            />
          </label>

          <div className="space-y-2.5 text-sm">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifications.dailySummaryEnabled}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    notifications: {
                      ...settings.notifications,
                      dailySummaryEnabled: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 accent-[#20B879]"
              />
              <span>Include daily air quality summary in Notification Centre</span>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifications.favorableWindowEnabled}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    notifications: {
                      ...settings.notifications,
                      favorableWindowEnabled: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 accent-[#20B879]"
              />
              <span>Highlight favourable outdoor activity windows</span>
            </label>
          </div>

          <div className="pt-4 border-t border-[var(--vayu-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[var(--vayu-muted)]">
              Browser notification permission:{' '}
              <strong className="text-[var(--vayu-text)] capitalize">
                {settings.notifications.browserPermission}
              </strong>
              <div className="mt-0.5">
                Alerts fire only while VayuAI is open (no background push server is active).
              </div>
            </div>

            <SecondaryButton
              type="button"
              onClick={onRequestBrowserNotifications}
              disabled={
                settings.notifications.browserPermission === 'granted' ||
                settings.notifications.browserPermission === 'unsupported'
              }
              className="h-9 px-3.5 text-xs"
            >
              {settings.notifications.browserPermission === 'granted'
                ? 'Browser Alerts Enabled'
                : 'Enable Browser Notifications'}
            </SecondaryButton>
          </div>
        </div>
      </SectionSurface>

      {/* Privacy & Data Controls */}
      <SectionSurface className="space-y-5">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[var(--vayu-accent)]" />
          <h2 className="font-display text-base font-semibold tracking-tight">
            Privacy & Locally Stored Data
          </h2>
        </div>

        <p className="text-xs text-[var(--vayu-muted)] leading-relaxed">
          Your theme, AQI standard, saved cities, daily routine, checklists, indoor room notes, and optional household profiles stay strictly inside your browser&apos;s local storage. No user account is required and no personal data is sold or sent to trackers.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <SecondaryButton type="button" onClick={handleExportLocalJson} className="h-9 px-3.5 text-xs">
            <Download className="w-3.5 h-3.5" />
            Export Local Data (JSON)
          </SecondaryButton>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="vayu-pressable h-9 px-3.5 rounded-xl border border-[#EF4444]/40 text-[#EF4444] hover:bg-[#EF4444]/10 text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Locally Stored Data
            </button>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#EF4444] font-medium">Reset all local profiles & settings?</span>
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setConfirmClear(false);
                }}
                className="vayu-pressable px-3 py-1.5 rounded-lg bg-[#EF4444] text-white font-semibold cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-1.5 rounded-lg border border-[var(--vayu-border)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </SectionSurface>

      <NoticeBar icon={Info}>
        Gemini requests are routed securely through VayuAI&apos;s server endpoint with zero browser API keys. Household profiles are never included unless you explicitly opt in on the Vayu Copilot screen.
      </NoticeBar>
    </div>
  );
}
