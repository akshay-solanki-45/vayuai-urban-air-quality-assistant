import { PRESET_CITIES, normalizeThresholdForStandard } from './aqi';
import type {
  CityLocation,
  FamilyMember,
  IndoorObservation,
  PlannerSchedule,
  UserSettings,
} from '../types/air';

const STORAGE_PREFIX = 'vayuai_v1_';

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  tempUnit: 'C',
  language: 'en',
  aqiStandard: 'in_naqi',
  defaultLocationId: PRESET_CITIES[0].id,
  notifications: {
    aqiThreshold: 150,
    dailySummaryEnabled: true,
    favorableWindowEnabled: true,
    browserPermission:
      typeof window !== 'undefined' && 'Notification' in window
        ? (window.Notification.permission as 'default' | 'granted' | 'denied')
        : 'unsupported',
  },
};

export const DEFAULT_SCHEDULE: PlannerSchedule = {
  wakeUpHour: 6,
  workStartHour: 9,
  workEndHour: 18,
  preferredExerciseHour: 7,
  defaultDurationMin: 45,
  primaryActivityId: 'morning_walk',
};

export const DEFAULT_FAMILY_PROFILES: FamilyMember[] = [
  {
    id: 'member-adult-1',
    name: 'Aarav (Adult)',
    ageGroup: 'adult',
    activityPreference: 'high_outdoor',
    sensitivity: 'standard',
    notes: 'Daily commuter and morning runner',
  },
  {
    id: 'member-child-1',
    name: 'Ananya (Child)',
    ageGroup: 'child',
    activityPreference: 'moderate_commute',
    sensitivity: 'sensitive',
    notes: 'School commute and afternoon park play',
  },
  {
    id: 'member-senior-1',
    name: 'Dada ji (Older Adult)',
    ageGroup: 'older_adult',
    activityPreference: 'mostly_indoors',
    sensitivity: 'extra_cautious',
    notes: 'Prefers calm morning walks when air is clean',
  },
];

export function loadLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveLocal<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function clearAllVayuLocalData(): void {
  if (typeof window === 'undefined') return;
  const keysToRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(STORAGE_PREFIX)) {
      keysToRemove.push(k);
    }
  }
  keysToRemove.forEach((k) => window.localStorage.removeItem(k));
}

export function exportAllVayuLocalData(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  const snapshot: Record<string, unknown> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(STORAGE_PREFIX)) {
      const shortKey = k.slice(STORAGE_PREFIX.length);
      try {
        snapshot[shortKey] = JSON.parse(window.localStorage.getItem(k) || 'null');
      } catch {
        snapshot[shortKey] = window.localStorage.getItem(k);
      }
    }
  }
  return snapshot;
}

export function getInitialFavourites(): CityLocation[] {
  return loadLocal<CityLocation[]>('favourites', [
    PRESET_CITIES[0], // New Delhi
    PRESET_CITIES[1], // Mumbai
    PRESET_CITIES[2], // Bengaluru
  ]);
}

export function loadSettings(): UserSettings {
  const stored = loadLocal<Partial<UserSettings>>('settings', DEFAULT_SETTINGS);
  const aqiStandard =
    stored.aqiStandard === 'in_naqi' || stored.aqiStandard === 'us_aqi' || stored.aqiStandard === 'eu_aqi'
      ? stored.aqiStandard
      : DEFAULT_SETTINGS.aqiStandard;
  const livePermission: UserSettings['notifications']['browserPermission'] =
    typeof window !== 'undefined' && 'Notification' in window
      ? (window.Notification.permission as 'default' | 'granted' | 'denied')
      : 'unsupported';

  return {
    theme: stored.theme === 'light' || stored.theme === 'dark' ? stored.theme : DEFAULT_SETTINGS.theme,
    tempUnit: stored.tempUnit === 'F' || stored.tempUnit === 'C' ? stored.tempUnit : DEFAULT_SETTINGS.tempUnit,
    language: stored.language === 'hi' || stored.language === 'en' ? stored.language : DEFAULT_SETTINGS.language,
    aqiStandard,
    defaultLocationId:
      typeof stored.defaultLocationId === 'string' && stored.defaultLocationId.length > 0
        ? stored.defaultLocationId
        : DEFAULT_SETTINGS.defaultLocationId,
    notifications: {
      aqiThreshold: normalizeThresholdForStandard(
        stored.notifications?.aqiThreshold ?? DEFAULT_SETTINGS.notifications.aqiThreshold,
        aqiStandard
      ),
      dailySummaryEnabled:
        typeof stored.notifications?.dailySummaryEnabled === 'boolean'
          ? stored.notifications.dailySummaryEnabled
          : DEFAULT_SETTINGS.notifications.dailySummaryEnabled,
      favorableWindowEnabled:
        typeof stored.notifications?.favorableWindowEnabled === 'boolean'
          ? stored.notifications.favorableWindowEnabled
          : DEFAULT_SETTINGS.notifications.favorableWindowEnabled,
      browserPermission: livePermission,
    },
  };
}

export function getInitialObservations(): IndoorObservation[] {
  return loadLocal<IndoorObservation[]>('indoor_observations', []);
}
