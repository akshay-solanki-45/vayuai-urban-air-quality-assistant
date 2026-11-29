export type NavSectionId =
  | 'overview'
  | 'explorer'
  | 'planner'
  | 'copilot'
  | 'guardian'
  | 'indoor'
  | 'health'
  | 'green'
  | 'community'
  | 'reports'
  | 'settings';

export type AqiStandard = 'in_naqi' | 'us_aqi' | 'eu_aqi';
export type ThemeMode = 'dark' | 'light';
export type LanguageCode = 'en' | 'hi';
export type TempUnit = 'C' | 'F';

export interface CityLocation {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface PollutantReadings {
  pm2_5: number | null;
  pm10: number | null;
  ozone: number | null;
  nitrogen_dioxide: number | null;
  sulphur_dioxide: number | null;
  carbon_monoxide: number | null;
}

export interface HourlyAirPoint {
  time: string;
  timestampMs: number;
  isForecast: boolean;
  us_aqi: number | null;
  european_aqi: number | null;
  in_naqi: number | null;
  pm2_5: number | null;
  pm10: number | null;
  ozone: number | null;
  nitrogen_dioxide: number | null;
  sulphur_dioxide: number | null;
  carbon_monoxide: number | null;
}

export interface WeatherCurrent {
  temperature_2m: number | null;
  relative_humidity_2m: number | null;
  wind_speed_10m: number | null;
  weather_code: number | null;
}

export interface AirQualityDataset {
  location: CityLocation;
  timezone: string;
  timezoneAbbreviation: string;
  fetchedAt: string;
  currentTime: string | null;
  current: {
    us_aqi: number | null;
    european_aqi: number | null;
    in_naqi: number | null;
    pollutants: PollutantReadings;
  };
  weather: WeatherCurrent | null;
  hourly: HourlyAirPoint[];
  source: {
    provider: string;
    type: string;
    disclaimer: string;
  };
}

export type AqiSeverityLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface AqiCategoryInfo {
  level: AqiSeverityLevel;
  label: string;
  labelHi: string;
  color: string;
  textColor: string;
  shortInterpretation: string;
  shortInterpretationHi: string;
  recommendation: string;
  recommendationHi: string;
  exerciseGuidance: string;
  ventilationGuidance: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  ageGroup: 'child' | 'teen' | 'adult' | 'older_adult';
  activityPreference: 'high_outdoor' | 'moderate_commute' | 'mostly_indoors';
  sensitivity: 'standard' | 'sensitive' | 'extra_cautious';
  notes: string;
}

export interface PlannerSchedule {
  wakeUpHour: number;
  workStartHour: number;
  workEndHour: number;
  preferredExerciseHour: number;
  defaultDurationMin: number;
  primaryActivityId: string;
}

export interface IndoorObservation {
  id: string;
  room: 'bedroom' | 'living_room' | 'kitchen' | 'study';
  createdAt: string;
  airFeel: 'fresh' | 'stuffy' | 'dusty' | 'smoky';
  windowsOpen: boolean;
  purifierRunning: boolean;
  notes: string;
}

export interface NotificationSettings {
  aqiThreshold: number;
  dailySummaryEnabled: boolean;
  favorableWindowEnabled: boolean;
  browserPermission: 'default' | 'granted' | 'denied' | 'unsupported';
}

export interface UserSettings {
  theme: ThemeMode;
  tempUnit: TempUnit;
  language: LanguageCode;
  aqiStandard: AqiStandard;
  defaultLocationId: string;
  notifications: NotificationSettings;
}

export interface AppNotificationItem {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'advisory' | 'alert';
  createdAt: string;
  locationName: string;
  read: boolean;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  summary?: string;
  recommendations?: string[];
  dataBasis?: 'live_modelled_data' | 'general_education' | 'mixed';
  uncertaintyNote?: string;
  groundedLocation?: string | null;
  groundedTimestamp?: string | null;
  includedFamilyContext?: boolean;
  createdAt: string;
  error?: boolean;
  retryQuestion?: string;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'error';
}
