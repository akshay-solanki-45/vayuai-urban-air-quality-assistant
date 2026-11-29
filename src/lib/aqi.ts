import type {
  AqiCategoryInfo,
  AqiSeverityLevel,
  AqiStandard,
  CityLocation,
  HourlyAirPoint,
  PollutantReadings,
} from '../types/air';

export const PRESET_CITIES: CityLocation[] = [
  {
    id: '28.6139,77.2090',
    name: 'New Delhi',
    region: 'Delhi',
    country: 'India',
    countryCode: 'IN',
    latitude: 28.6139,
    longitude: 77.209,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '19.0760,72.8777',
    name: 'Mumbai',
    region: 'Maharashtra',
    country: 'India',
    countryCode: 'IN',
    latitude: 19.076,
    longitude: 72.8777,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '12.9716,77.5946',
    name: 'Bengaluru',
    region: 'Karnataka',
    country: 'India',
    countryCode: 'IN',
    latitude: 12.9716,
    longitude: 77.5946,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '22.5726,88.3639',
    name: 'Kolkata',
    region: 'West Bengal',
    country: 'India',
    countryCode: 'IN',
    latitude: 22.5726,
    longitude: 88.3639,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '17.3850,78.4867',
    name: 'Hyderabad',
    region: 'Telangana',
    country: 'India',
    countryCode: 'IN',
    latitude: 17.385,
    longitude: 78.4867,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '13.0827,80.2707',
    name: 'Chennai',
    region: 'Tamil Nadu',
    country: 'India',
    countryCode: 'IN',
    latitude: 13.0827,
    longitude: 80.2707,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '18.5204,73.8567',
    name: 'Pune',
    region: 'Maharashtra',
    country: 'India',
    countryCode: 'IN',
    latitude: 18.5204,
    longitude: 73.8567,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '23.0225,72.5714',
    name: 'Ahmedabad',
    region: 'Gujarat',
    country: 'India',
    countryCode: 'IN',
    latitude: 23.0225,
    longitude: 72.5714,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '26.9124,75.7873',
    name: 'Jaipur',
    region: 'Rajasthan',
    country: 'India',
    countryCode: 'IN',
    latitude: 26.9124,
    longitude: 75.7873,
    timezone: 'Asia/Kolkata',
  },
  {
    id: '51.5072,-0.1276',
    name: 'London',
    region: 'England',
    country: 'United Kingdom',
    countryCode: 'GB',
    latitude: 51.5072,
    longitude: -0.1276,
    timezone: 'Europe/London',
  },
  {
    id: '1.3521,103.8198',
    name: 'Singapore',
    region: 'Central Singapore',
    country: 'Singapore',
    countryCode: 'SG',
    latitude: 1.3521,
    longitude: 103.8198,
    timezone: 'Asia/Singapore',
  },
  {
    id: '40.7128,-74.0060',
    name: 'New York',
    region: 'New York',
    country: 'United States',
    countryCode: 'US',
    latitude: 40.7128,
    longitude: -74.006,
    timezone: 'America/New_York',
  },
  {
    id: '35.6762,139.6503',
    name: 'Tokyo',
    region: 'Tokyo',
    country: 'Japan',
    countryCode: 'JP',
    latitude: 35.6762,
    longitude: 139.6503,
    timezone: 'Asia/Tokyo',
  },
];

// Official CPCB India NAQI linear sub-index breakpoints
type Breakpoint = [number, number, number, number]; // [cLow, cHigh, iLow, iHigh]

const IN_PM25_BP: Breakpoint[] = [
  [0, 30, 0, 50],
  [30, 60, 51, 100],
  [60, 90, 101, 200],
  [90, 120, 201, 300],
  [120, 250, 301, 400],
  [250, 500, 401, 500],
];

const IN_PM10_BP: Breakpoint[] = [
  [0, 50, 0, 50],
  [50, 100, 51, 100],
  [100, 250, 101, 200],
  [250, 350, 201, 300],
  [350, 430, 301, 400],
  [430, 750, 401, 500],
];

const IN_NO2_BP: Breakpoint[] = [
  [0, 40, 0, 50],
  [40, 80, 51, 100],
  [80, 180, 101, 200],
  [180, 280, 201, 300],
  [280, 400, 301, 400],
  [400, 800, 401, 500],
];

const IN_SO2_BP: Breakpoint[] = [
  [0, 40, 0, 50],
  [40, 80, 51, 100],
  [80, 380, 101, 200],
  [380, 800, 201, 300],
  [800, 1600, 301, 400],
  [1600, 2400, 401, 500],
];

const IN_O3_BP: Breakpoint[] = [
  [0, 50, 0, 50],
  [50, 100, 51, 100],
  [100, 168, 101, 200],
  [168, 208, 201, 300],
  [208, 748, 301, 400],
  [748, 1000, 401, 500],
];

// CO in Open-Meteo is µg/m³; CPCB CO breakpoints are in mg/m³ (1 mg/m³ = 1000 µg/m³)
const IN_CO_MG_BP: Breakpoint[] = [
  [0, 1.0, 0, 50],
  [1.0, 2.0, 51, 100],
  [2.0, 10.0, 101, 200],
  [10.0, 17.0, 201, 300],
  [17.0, 34.0, 301, 400],
  [34.0, 60.0, 401, 500],
];

function computeSubIndex(value: number | null, breakpoints: Breakpoint[]): number | null {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  for (const [cLow, cHigh, iLow, iHigh] of breakpoints) {
    if (value <= cHigh) {
      const ratio = cHigh === cLow ? 0 : (value - cLow) / (cHigh - cLow);
      return Math.round(iLow + ratio * (iHigh - iLow));
    }
  }
  return 500;
}

export function computeIndianNAQI(pollutants: PollutantReadings): number | null {
  const subs = [
    computeSubIndex(pollutants.pm2_5, IN_PM25_BP),
    computeSubIndex(pollutants.pm10, IN_PM10_BP),
    computeSubIndex(pollutants.nitrogen_dioxide, IN_NO2_BP),
    computeSubIndex(pollutants.sulphur_dioxide, IN_SO2_BP),
    computeSubIndex(pollutants.ozone, IN_O3_BP),
    pollutants.carbon_monoxide !== null ? computeSubIndex(pollutants.carbon_monoxide / 1000, IN_CO_MG_BP) : null,
  ].filter((v): v is number => v !== null);

  if (subs.length === 0) return null;
  return Math.max(...subs);
}

// US EPA & EU EAQI reference breakpoints (µg/m³) for accurate standard-specific primary pollutant ranking
const US_PM25_BP: Breakpoint[] = [
  [0, 9.0, 0, 50],
  [9.0, 35.4, 51, 100],
  [35.4, 55.4, 101, 150],
  [55.4, 125.4, 151, 200],
  [125.4, 225.4, 201, 300],
  [225.4, 325.4, 301, 500],
];

const US_PM10_BP: Breakpoint[] = [
  [0, 54, 0, 50],
  [54, 154, 51, 100],
  [154, 254, 101, 150],
  [254, 354, 151, 200],
  [354, 424, 201, 300],
  [424, 604, 301, 500],
];

const US_O3_UG_BP: Breakpoint[] = [
  [0, 108, 0, 50],
  [108, 140, 51, 100],
  [140, 170, 101, 150],
  [170, 210, 151, 200],
  [210, 400, 201, 300],
  [400, 600, 301, 500],
];

const US_NO2_UG_BP: Breakpoint[] = [
  [0, 100, 0, 50],
  [100, 188, 51, 100],
  [188, 677, 101, 150],
  [677, 1220, 151, 200],
  [1220, 2349, 201, 300],
  [2349, 3853, 301, 500],
];

const US_SO2_UG_BP: Breakpoint[] = [
  [0, 92, 0, 50],
  [92, 196, 51, 100],
  [196, 485, 101, 150],
  [485, 796, 151, 200],
  [796, 1583, 201, 300],
  [1583, 2630, 301, 500],
];

const EU_PM25_BP: Breakpoint[] = [
  [0, 10, 0, 20],
  [10, 20, 21, 40],
  [20, 25, 41, 60],
  [25, 50, 61, 80],
  [50, 75, 81, 100],
  [75, 150, 101, 120],
];

const EU_PM10_BP: Breakpoint[] = [
  [0, 20, 0, 20],
  [20, 40, 21, 40],
  [40, 50, 41, 60],
  [50, 100, 61, 80],
  [100, 150, 81, 100],
  [150, 300, 101, 120],
];

const EU_O3_BP: Breakpoint[] = [
  [0, 50, 0, 20],
  [50, 100, 21, 40],
  [100, 130, 41, 60],
  [130, 240, 61, 80],
  [240, 380, 81, 100],
  [380, 600, 101, 120],
];

const EU_NO2_BP: Breakpoint[] = [
  [0, 40, 0, 20],
  [40, 90, 21, 40],
  [90, 120, 41, 60],
  [120, 230, 61, 80],
  [230, 340, 81, 100],
  [340, 600, 101, 120],
];

const EU_SO2_BP: Breakpoint[] = [
  [0, 100, 0, 20],
  [100, 200, 21, 40],
  [200, 350, 41, 60],
  [350, 500, 61, 80],
  [500, 750, 81, 100],
  [750, 1250, 101, 120],
];

export function normalizeThresholdForStandard(
  threshold: number,
  standard: AqiStandard,
  previousStandard?: AqiStandard
): number {
  const min = standard === 'eu_aqi' ? 20 : 50;
  const max = standard === 'eu_aqi' ? 100 : 350;
  if (previousStandard && previousStandard !== standard) {
    if (standard === 'eu_aqi') {
      const scaled = Math.round((threshold / 300) * 80 / 10) * 10;
      return Math.min(max, Math.max(min, scaled || 60));
    }
    if (previousStandard === 'eu_aqi') {
      const scaled = Math.round((threshold / 80) * 200 / 10) * 10;
      return Math.min(max, Math.max(min, scaled || 150));
    }
  }
  const safe = Number.isFinite(threshold) ? threshold : standard === 'eu_aqi' ? 60 : 150;
  return Math.min(max, Math.max(min, Math.round(safe / 10) * 10));
}

export function getPrimaryPollutant(
  pollutants: PollutantReadings,
  standard: AqiStandard = 'in_naqi'
): {
  key: keyof PollutantReadings;
  name: string;
  formula: string;
  value: number;
  unit: string;
} | null {
  const pm25Bp = standard === 'us_aqi' ? US_PM25_BP : standard === 'eu_aqi' ? EU_PM25_BP : IN_PM25_BP;
  const pm10Bp = standard === 'us_aqi' ? US_PM10_BP : standard === 'eu_aqi' ? EU_PM10_BP : IN_PM10_BP;
  const o3Bp = standard === 'us_aqi' ? US_O3_UG_BP : standard === 'eu_aqi' ? EU_O3_BP : IN_O3_BP;
  const no2Bp = standard === 'us_aqi' ? US_NO2_UG_BP : standard === 'eu_aqi' ? EU_NO2_BP : IN_NO2_BP;
  const so2Bp = standard === 'us_aqi' ? US_SO2_UG_BP : standard === 'eu_aqi' ? EU_SO2_BP : IN_SO2_BP;

  const candidates: Array<{
    key: keyof PollutantReadings;
    name: string;
    formula: string;
    value: number | null;
    sub: number | null;
  }> = [
    { key: 'pm2_5', name: 'Fine Particulate Matter', formula: 'PM2.5', value: pollutants.pm2_5, sub: computeSubIndex(pollutants.pm2_5, pm25Bp) },
    { key: 'pm10', name: 'Coarse Particulate Matter', formula: 'PM10', value: pollutants.pm10, sub: computeSubIndex(pollutants.pm10, pm10Bp) },
    { key: 'ozone', name: 'Ground-Level Ozone', formula: 'O₃', value: pollutants.ozone, sub: computeSubIndex(pollutants.ozone, o3Bp) },
    { key: 'nitrogen_dioxide', name: 'Nitrogen Dioxide', formula: 'NO₂', value: pollutants.nitrogen_dioxide, sub: computeSubIndex(pollutants.nitrogen_dioxide, no2Bp) },
    { key: 'sulphur_dioxide', name: 'Sulphur Dioxide', formula: 'SO₂', value: pollutants.sulphur_dioxide, sub: computeSubIndex(pollutants.sulphur_dioxide, so2Bp) },
    {
      key: 'carbon_monoxide',
      name: 'Carbon Monoxide',
      formula: 'CO',
      value: pollutants.carbon_monoxide,
      sub:
        pollutants.carbon_monoxide !== null
          ? standard === 'eu_aqi'
            ? computeSubIndex(pollutants.carbon_monoxide / 1000, IN_CO_MG_BP) !== null
              ? Math.round((computeSubIndex(pollutants.carbon_monoxide / 1000, IN_CO_MG_BP) as number) * 0.24)
              : null
            : computeSubIndex(pollutants.carbon_monoxide / 1000, IN_CO_MG_BP)
          : null,
    },
  ];

  const valid = candidates.filter((c) => c.value !== null && c.sub !== null);
  if (valid.length === 0) return null;
  valid.sort((a, b) => (b.sub ?? 0) - (a.sub ?? 0));
  const top = valid[0];
  return {
    key: top.key,
    name: top.name,
    formula: top.formula,
    value: top.value as number,
    unit: 'µg/m³',
  };
}

export function getAqiValueForStandard(
  item: { us_aqi: number | null; european_aqi: number | null; in_naqi: number | null },
  standard: AqiStandard
): number | null {
  const raw =
    standard === 'in_naqi'
      ? item.in_naqi
      : standard === 'eu_aqi'
        ? item.european_aqi
        : item.us_aqi;
  return raw !== null && Number.isFinite(raw) ? Math.round(raw) : null;
}

export function getStandardMeta(standard: AqiStandard): {
  id: AqiStandard;
  name: string;
  shortName: string;
  maxScale: number;
  note: string;
} {
  switch (standard) {
    case 'in_naqi':
      return {
        id: 'in_naqi',
        name: 'Indian NAQI (CPCB Scale)',
        shortName: 'IN NAQI',
        maxScale: 500,
        note: 'Calculated from Open-Meteo hourly pollutant concentrations using CPCB India NAQI sub-index breakpoints (0–500).',
      };
    case 'eu_aqi':
      return {
        id: 'eu_aqi',
        name: 'European EAQI (EEA Scale)',
        shortName: 'EU EAQI',
        maxScale: 120,
        note: 'Directly returned by Open-Meteo using European Environment Agency categories (0–100+).',
      };
    case 'us_aqi':
    default:
      return {
        id: 'us_aqi',
        name: 'US EPA AQI Scale',
        shortName: 'US AQI',
        maxScale: 500,
        note: 'Directly returned by Open-Meteo using US EPA Air Quality Index breakpoints (0–500).',
      };
  }
}

export function getAqiCategory(value: number | null, standard: AqiStandard): AqiCategoryInfo {
  if (value === null || !Number.isFinite(value)) {
    return {
      level: 1,
      label: 'Unavailable',
      labelHi: 'उपलब्ध नहीं',
      color: '#64748B',
      textColor: '#F8FAFC',
      shortInterpretation: 'Current AQI reading is not available from the data feed.',
      shortInterpretationHi: 'डेटा स्रोत से वर्तमान AQI रीडिंग उपलब्ध नहीं है।',
      recommendation: 'Refresh the feed or check another nearby city while data updates.',
      recommendationHi: 'कृपया डेटा रिफ्रेश करें या निकटतम शहर देखें।',
      exerciseGuidance: 'Check live conditions before planning intense outdoor sessions.',
      ventilationGuidance: 'Monitor outdoor conditions before leaving windows open for long durations.',
    };
  }

  // Indian CPCB NAQI Official Bands & Colors
  if (standard === 'in_naqi') {
    if (value <= 50) {
      return {
        level: 1,
        label: 'Good',
        labelHi: 'अच्छी (Good)',
        color: '#00B050',
        textColor: '#052E16',
        shortInterpretation: 'Air quality is clean with minimal expected impact on everyday activities.',
        shortInterpretationHi: 'हवा साफ है और दैनिक बाहरी गतिविधियों पर बहुत कम प्रभाव की संभावना है।',
        recommendation: 'Favourable conditions for outdoor exercise, walking, and natural home ventilation.',
        recommendationHi: 'बाहरी व्यायाम, टहलने और घर में ताज़ी हवा के लिए अनुकूल समय है।',
        exerciseGuidance: 'Normal outdoor workouts and runs are generally well-suited right now.',
        ventilationGuidance: 'Good window to open windows for cross-ventilation.',
      };
    }
    if (value <= 100) {
      return {
        level: 2,
        label: 'Satisfactory',
        labelHi: 'संतोषजनक (Satisfactory)',
        color: '#92D050',
        textColor: '#1A2E05',
        shortInterpretation: 'Acceptable air quality; sensitive individuals may notice mild breathing discomfort.',
        shortInterpretationHi: 'हवा की गुणवत्ता स्वीकार्य है; संवेदनशील लोगों को हल्की असुविधा हो सकती है।',
        recommendation: 'Most outdoor plans can proceed normally; sensitive groups should watch for irritation.',
        recommendationHi: 'अधिकांश बाहरी गतिविधियाँ सामान्य रूप से की जा सकती हैं; संवेदनशील लोग ध्यान रखें।',
        exerciseGuidance: 'Moderate and vigorous outdoor exercise is fine for most people; pace yourself near traffic.',
        ventilationGuidance: 'Short ventilation windows work well, especially away from peak traffic hours.',
      };
    }
    if (value <= 200) {
      return {
        level: 3,
        label: 'Moderate',
        labelHi: 'मध्यम (Moderate)',
        color: '#EAB308',
        textColor: '#422006',
        shortInterpretation: 'Elevated pollutants may cause breathing discomfort for children, older adults, and sensitive groups.',
        shortInterpretationHi: 'बढ़े हुए प्रदूषकों से बच्चों, बुजुर्गों और संवेदनशील लोगों को सांस में असुविधा हो सकती है।',
        recommendation: 'Prefer shorter outdoor exertion away from busy roads and monitor symptoms.',
        recommendationHi: 'व्यस्त सड़कों से दूर हल्की बाहरी गतिविधि चुनें और लंबे समय तक बाहर रहने से बचें।',
        exerciseGuidance: 'Consider moderating intensity or shifting runs to the cleanest forecast window.',
        ventilationGuidance: 'Limit open-window ventilation to lower-pollution hours; use kitchen exhaust while cooking.',
      };
    }
    if (value <= 300) {
      return {
        level: 4,
        label: 'Poor',
        labelHi: 'खराब (Poor)',
        color: '#F97316',
        textColor: '#431407',
        shortInterpretation: 'Prolonged outdoor exposure can cause breathing discomfort for most people.',
        shortInterpretationHi: 'लंबे समय तक बाहर रहने पर अधिकांश लोगों को सांस में परेशानी हो सकती है।',
        recommendation: 'Move strenuous workouts indoors, reduce prolonged outdoor stays, and consider a well-fitted N95 mask when commuting.',
        recommendationHi: 'कठिन व्यायाम घर के अंदर करें, बाहर समय सीमित रखें और यात्रा के दौरान N95 मास्क का उपयोग करें।',
        exerciseGuidance: 'Shift running and cycling indoors or keep outdoor walks brief and low-intensity.',
        ventilationGuidance: 'Keep exterior windows mostly closed; run a HEPA purifier if available.',
      };
    }
    if (value <= 400) {
      return {
        level: 5,
        label: 'Very Poor',
        labelHi: 'बहुत खराब (Very Poor)',
        color: '#EF4444',
        textColor: '#FEF2F2',
        shortInterpretation: 'High pollution load increases respiratory strain during extended exposure.',
        shortInterpretationHi: 'उच्च प्रदूषण स्तर लंबे संपर्क पर श्वसन तनाव बढ़ा सकता है।',
        recommendation: 'Avoid outdoor exercise, keep windows shut, and wear a well-sealed N95/KN95 mask for essential trips.',
        recommendationHi: 'बाहरी व्यायाम से बचें, खिड़कियाँ बंद रखें और आवश्यक यात्रा में N95 मास्क पहनें।',
        exerciseGuidance: 'Avoid outdoor workouts; choose indoor mobility, yoga, or home conditioning.',
        ventilationGuidance: 'Keep windows sealed during peak pollution; avoid indoor smoke and incense.',
      };
    }
    return {
      level: 6,
      label: 'Severe',
      labelHi: 'गंभीर (Severe)',
      color: '#991B1B',
      textColor: '#FEF2F2',
      shortInterpretation: 'Very high pollution levels can affect healthy people and seriously impact sensitive groups.',
      shortInterpretationHi: 'अत्यधिक प्रदूषण स्वस्थ लोगों को भी प्रभावित कर सकता है और संवेदनशील समूहों के लिए कठिन है।',
      recommendation: 'Stay indoors where possible, postpone outdoor activities, seal gaps, and use N95 protection if stepping out is unavoidable.',
      recommendationHi: 'संभव हो तो घर के अंदर रहें, बाहरी गतिविधियाँ टालें और बाहर निकलने पर N95 मास्क अवश्य पहनें।',
      exerciseGuidance: 'Postpone all outdoor exercise and school sports; keep activity light and indoors.',
      ventilationGuidance: 'Keep doors and windows closed; operate HEPA air cleaning if available.',
    };
  }

  // European EAQI Official Scale (0-20 Good, 20-40 Fair, 40-60 Moderate, 60-80 Poor, 80-100 Very Poor, 100+ Extremely Poor)
  if (standard === 'eu_aqi') {
    if (value <= 20) {
      return {
        level: 1,
        label: 'Good',
        labelHi: 'अच्छी (Good)',
        color: '#22C55E',
        textColor: '#052E16',
        shortInterpretation: 'Clean air according to European Air Quality Index thresholds.',
        shortInterpretationHi: 'यूरोपीय AQI मानक के अनुसार हवा साफ है।',
        recommendation: 'Favourable time for outdoor exercise, commuting on foot, and airing out indoor rooms.',
        recommendationHi: 'बाहरी व्यायाम और घर में वेंटिलेशन के लिए अच्छा समय है।',
        exerciseGuidance: 'Great conditions for outdoor runs, cycling, and sports.',
        ventilationGuidance: 'Open windows to refresh indoor air.',
      };
    }
    if (value <= 40) {
      return {
        level: 2,
        label: 'Fair',
        labelHi: 'ठीक (Fair)',
        color: '#84CC16',
        textColor: '#1A2E05',
        shortInterpretation: 'Generally good air quality with low background pollutant levels.',
        shortInterpretationHi: 'सामान्यतः ठीक हवा की गुणवत्ता और कम प्रदूषक स्तर।',
        recommendation: 'Suitable for most outdoor activities; sensitive individuals can proceed comfortably.',
        recommendationHi: 'अधिकांश बाहरी गतिविधियों के लिए उपयुक्त है।',
        exerciseGuidance: 'Normal outdoor activity is appropriate.',
        ventilationGuidance: 'Cross-ventilate rooms during lighter traffic periods.',
      };
    }
    if (value <= 60) {
      return {
        level: 3,
        label: 'Moderate',
        labelHi: 'मध्यम (Moderate)',
        color: '#EAB308',
        textColor: '#422006',
        shortInterpretation: 'Moderate pollution levels; sensitive groups may wish to reduce heavy outdoor exertion.',
        shortInterpretationHi: 'मध्यम प्रदूषण स्तर; संवेदनशील लोग भारी बाहरी श्रम कम कर सकते हैं।',
        recommendation: 'Prefer parks over congested corridors and monitor any throat or eye irritation.',
        recommendationHi: 'भीड़भाड़ वाली सड़कों से बचें और खुले पार्क चुनें।',
        exerciseGuidance: 'Keep high-intensity outdoor training moderate if sensitive.',
        ventilationGuidance: 'Air rooms briefly when hourly index dips.',
      };
    }
    if (value <= 80) {
      return {
        level: 4,
        label: 'Poor',
        labelHi: 'खराब (Poor)',
        color: '#F97316',
        textColor: '#431407',
        shortInterpretation: 'Elevated air pollution; reducing prolonged intense outdoor exposure is advisable.',
        shortInterpretationHi: 'बढ़ा हुआ वायु प्रदूषण; लंबे समय तक बाहर कठिन गतिविधि कम करें।',
        recommendation: 'Consider indoor workouts and limit extended outdoor exposure for children and older adults.',
        recommendationHi: 'इनडोर व्यायाम चुनें और बच्चों व बुजुर्गों का बाहरी समय सीमित रखें।',
        exerciseGuidance: 'Prefer indoor workouts or light walks.',
        ventilationGuidance: 'Keep windows mostly closed and reduce indoor smoke sources.',
      };
    }
    if (value <= 100) {
      return {
        level: 5,
        label: 'Very Poor',
        labelHi: 'बहुत खराब (Very Poor)',
        color: '#EF4444',
        textColor: '#FEF2F2',
        shortInterpretation: 'High pollution load under EEA thresholds; limit outdoor exertion.',
        shortInterpretationHi: 'उच्च प्रदूषण स्तर; बाहरी श्रम से बचें।',
        recommendation: 'Move exercise indoors, close windows, and use an N95/FFP2 respirator for necessary outdoor travel.',
        recommendationHi: 'व्यायाम घर के अंदर करें, खिड़कियाँ बंद रखें और N95 मास्क पहनें।',
        exerciseGuidance: 'Avoid outdoor strenuous activity.',
        ventilationGuidance: 'Keep exterior windows closed; run filtration if available.',
      };
    }
    return {
      level: 6,
      label: 'Extremely Poor',
      labelHi: 'अत्यंत खराब (Extremely Poor)',
      color: '#991B1B',
      textColor: '#FEF2F2',
      shortInterpretation: 'Very high pollution levels requiring precautions for everyone.',
      shortInterpretationHi: 'अत्यंत उच्च प्रदूषण; सभी के लिए सावधानी आवश्यक है।',
      recommendation: 'Avoid non-essential outdoor exposure and protect indoor air quality.',
      recommendationHi: 'अनावश्यक रूप से बाहर न निकलें और घर के अंदर की हवा साफ रखें।',
      exerciseGuidance: 'Stay indoors and postpone outdoor workouts.',
      ventilationGuidance: 'Keep windows closed tightly and avoid indoor combustion.',
    };
  }

  // US EPA AQI Official Scale (0-50, 51-100, 101-150, 151-200, 201-300, 301-500)
  if (value <= 50) {
    return {
      level: 1,
      label: 'Good',
      labelHi: 'अच्छी (Good)',
      color: '#22C55E',
      textColor: '#052E16',
      shortInterpretation: 'Air quality is satisfactory and poses little or no expected risk.',
      shortInterpretationHi: 'हवा की गुणवत्ता संतोषजनक है और बहुत कम जोखिम की संभावना है।',
      recommendation: 'Great time for outdoor exercise, family walks, and ventilating your home.',
      recommendationHi: 'बाहरी व्यायाम, परिवार के साथ टहलने और वेंटिलेशन के लिए अच्छा समय है।',
      exerciseGuidance: 'Full outdoor training and sports are well-supported.',
      ventilationGuidance: 'Open windows to bring fresh air inside.',
    };
  }
  if (value <= 100) {
    return {
      level: 2,
      label: 'Moderate',
      labelHi: 'मध्यम (Moderate)',
      color: '#EAB308',
      textColor: '#422006',
      shortInterpretation: 'Acceptable overall, though unusually sensitive individuals may experience mild symptoms.',
      shortInterpretationHi: 'सामान्यतः स्वीकार्य, लेकिन अत्यधिक संवेदनशील लोगों को हल्का असर हो सकता है।',
      recommendation: 'Outdoor activities are generally fine; sensitive people can prefer lower-traffic routes.',
      recommendationHi: 'बाहरी गतिविधियाँ सामान्यतः ठीक हैं; संवेदनशील लोग कम ट्रैफिक वाला मार्ग चुनें।',
      exerciseGuidance: 'Outdoor running and cycling are generally fine; watch personal comfort.',
      ventilationGuidance: 'Brief ventilation works well during calmer, cleaner hours.',
    };
  }
  if (value <= 150) {
    return {
      level: 3,
      label: 'Unhealthy for Sensitive Groups',
      labelHi: 'संवेदनशील समूहों के लिए अस्वस्थ',
      color: '#F97316',
      textColor: '#431407',
      shortInterpretation: 'Children, older adults, and sensitive groups are more likely to feel effects.',
      shortInterpretationHi: 'बच्चों, बुजुर्गों और संवेदनशील लोगों पर अधिक प्रभाव पड़ सकता है।',
      recommendation: 'Sensitive groups should shorten intense outdoor exercise; others can pick cleaner forecast hours.',
      recommendationHi: 'संवेदनशील समूह बाहरी श्रम कम करें और कम प्रदूषण वाला समय चुनें।',
      exerciseGuidance: 'Shorten high-intensity runs or move sensitive family members indoors.',
      ventilationGuidance: 'Keep windows closed during peak traffic; ventilate only if forecast drops.',
    };
  }
  if (value <= 200) {
    return {
      level: 4,
      label: 'Unhealthy',
      labelHi: 'अस्वस्थ (Unhealthy)',
      color: '#EF4444',
      textColor: '#FEF2F2',
      shortInterpretation: 'Everyone may begin to experience breathing discomfort during extended outdoor activity.',
      shortInterpretationHi: 'लंबे समय तक बाहर रहने पर सभी को सांस में असुविधा हो सकती है।',
      recommendation: 'Consider indoor exercise, shorten outdoor time, and wear a well-fitted N95 mask on busy commutes.',
      recommendationHi: 'इनडोर व्यायाम चुनें, बाहर समय कम रखें और यात्रा में N95 मास्क पहनें।',
      exerciseGuidance: 'Move vigorous workouts indoors; limit children’s outdoor play.',
      ventilationGuidance: 'Keep windows closed and run HEPA air filtration if available.',
    };
  }
  if (value <= 300) {
    return {
      level: 5,
      label: 'Very Unhealthy',
      labelHi: 'बहुत अस्वस्थ (Very Unhealthy)',
      color: '#A855F7',
      textColor: '#FAF5FF',
      shortInterpretation: 'Elevated health alert: pollution levels increase risk of effects for everyone.',
      shortInterpretationHi: 'उच्च प्रदूषण चेतावनी: सभी के लिए सावधानी जरूरी है।',
      recommendation: 'Avoid strenuous outdoor activity, keep windows closed, and wear an N95/KN95 mask outdoors.',
      recommendationHi: 'बाहरी श्रम से बचें, खिड़कियाँ बंद रखें और बाहर N95 मास्क का उपयोग करें।',
      exerciseGuidance: 'Stay indoors for exercise; avoid prolonged exposure.',
      ventilationGuidance: 'Keep home sealed from outdoor haze; avoid indoor smoke.',
    };
  }
  return {
    level: 6,
    label: 'Hazardous',
    labelHi: 'खतरनाक (Hazardous)',
    color: '#991B1B',
    textColor: '#FEF2F2',
    shortInterpretation: 'Emergency-level air pollution that may affect all residents.',
    shortInterpretationHi: 'गंभीर स्तर का प्रदूषण जो सभी को प्रभावित कर सकता है।',
    recommendation: 'Remain indoors as much as possible, seal openings, and use well-fitted N95 protection if going out is essential.',
    recommendationHi: 'जितना संभव हो घर के अंदर रहें और आवश्यक बाहर जाने पर N95 मास्क पहनें।',
    exerciseGuidance: 'Postpone all outdoor workouts and sports.',
    ventilationGuidance: 'Keep windows closed tightly and run air purification.',
  };
}

export function getStandardLegend(standard: AqiStandard): Array<{ range: string; label: string; color: string; level: AqiSeverityLevel }> {
  if (standard === 'in_naqi') {
    return [
      { range: '0–50', label: 'Good', color: '#00B050', level: 1 },
      { range: '51–100', label: 'Satisfactory', color: '#92D050', level: 2 },
      { range: '101–200', label: 'Moderate', color: '#EAB308', level: 3 },
      { range: '201–300', label: 'Poor', color: '#F97316', level: 4 },
      { range: '301–400', label: 'Very Poor', color: '#EF4444', level: 5 },
      { range: '401–500', label: 'Severe', color: '#991B1B', level: 6 },
    ];
  }
  if (standard === 'eu_aqi') {
    return [
      { range: '0–20', label: 'Good', color: '#22C55E', level: 1 },
      { range: '21–40', label: 'Fair', color: '#84CC16', level: 2 },
      { range: '41–60', label: 'Moderate', color: '#EAB308', level: 3 },
      { range: '61–80', label: 'Poor', color: '#F97316', level: 4 },
      { range: '81–100', label: 'Very Poor', color: '#EF4444', level: 5 },
      { range: '100+', label: 'Extremely Poor', color: '#991B1B', level: 6 },
    ];
  }
  return [
    { range: '0–50', label: 'Good', color: '#22C55E', level: 1 },
    { range: '51–100', label: 'Moderate', color: '#EAB308', level: 2 },
    { range: '101–150', label: 'Sensitive', color: '#F97316', level: 3 },
    { range: '151–200', label: 'Unhealthy', color: '#EF4444', level: 4 },
    { range: '201–300', label: 'Very Unhealthy', color: '#A855F7', level: 5 },
    { range: '301–500', label: 'Hazardous', color: '#991B1B', level: 6 },
  ];
}

export function formatTemperature(celsius: number | null | undefined, unit: 'C' | 'F'): string {
  if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) return '—';
  if (unit === 'F') {
    return `${Math.round((celsius * 9) / 5 + 32)}°F`;
  }
  return `${Math.round(celsius)}°C`;
}

export function formatHourLabel(isoTime: string): string {
  const parts = isoTime.split('T');
  if (parts.length < 2) return isoTime;
  const hourNum = Number(parts[1].slice(0, 2));
  if (!Number.isFinite(hourNum)) return parts[1].slice(0, 5);
  if (hourNum === 0) return '12 AM';
  if (hourNum === 12) return '12 PM';
  return hourNum > 12 ? `${hourNum - 12} PM` : `${hourNum} AM`;
}

export function formatShortDate(isoTime: string): string {
  const datePart = isoTime.split('T')[0];
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return datePart;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatNumericHour(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h > 12 ? `${h - 12} PM` : `${h} AM`;
}

export function findBestForecastWindow(
  hourly: HourlyAirPoint[],
  standard: AqiStandard,
  minHour = 5,
  maxHour = 21,
  windowLengthHours = 2
): {
  startIso: string;
  endIso: string;
  avgAqi: number;
  avgPm25: number | null;
  label: string;
  dayLabel: string;
} | null {
  const future = hourly.filter((h) => h.isForecast).slice(0, 36);
  if (future.length === 0) return null;

  const firstPastOrFuture = hourly.filter((h) => !h.isForecast).slice(-1)[0] || future[0];
  const todayDateStr = firstPastOrFuture.time.split('T')[0];

  let best: { startIdx: number; avgAqi: number; avgPm25: number | null } | null = null;

  for (let i = 0; i <= future.length - windowLengthHours; i++) {
    const slice = future.slice(i, i + windowLengthHours);
    const startHour = Number(slice[0].time.split('T')[1]?.slice(0, 2) ?? -1);
    if (startHour < minHour || startHour > maxHour) continue;
    const aqis = slice
      .map((s) => getAqiValueForStandard(s, standard))
      .filter((v): v is number => v !== null);
    if (aqis.length === 0) continue;
    const avgAqi = Math.round(aqis.reduce((a, b) => a + b, 0) / aqis.length);
    const pm25s = slice.map((s) => s.pm2_5).filter((v): v is number => v !== null);
    const avgPm25 = pm25s.length > 0 ? Number((pm25s.reduce((a, b) => a + b, 0) / pm25s.length).toFixed(1)) : null;

    if (!best || avgAqi < best.avgAqi) {
      best = { startIdx: i, avgAqi, avgPm25 };
    }
  }

  if (!best) return null;
  const startPoint = future[best.startIdx];
  const startHourNum = Number(startPoint.time.split('T')[1]?.slice(0, 2) ?? 0);
  const endPointIdx = best.startIdx + windowLengthHours;
  const endPoint = endPointIdx < future.length ? future[endPointIdx] : null;
  const endHourLabel = endPoint
    ? formatHourLabel(endPoint.time)
    : formatNumericHour(startHourNum + windowLengthHours);

  const startDateStr = startPoint.time.split('T')[0];
  const dayLabel =
    startDateStr === todayDateStr
      ? 'Today'
      : formatShortDate(startPoint.time);

  return {
    startIso: startPoint.time,
    endIso: endPoint ? endPoint.time : startPoint.time,
    avgAqi: best.avgAqi,
    avgPm25: best.avgPm25,
    dayLabel,
    label: `${dayLabel === 'Today' ? '' : `${dayLabel}, `}${formatHourLabel(startPoint.time)} – ${endHourLabel}`,
  };
}

export function getPollutantMetadata(key: keyof PollutantReadings): {
  symbol: string;
  name: string;
  who24hGuide: number;
  unit: string;
  description: string;
} {
  switch (key) {
    case 'pm2_5':
      return {
        symbol: 'PM2.5',
        name: 'Fine Particles',
        who24hGuide: 15,
        unit: 'µg/m³',
        description: 'Microscopic particles under 2.5 microns from vehicles, biomass, and industry that penetrate deep into lungs.',
      };
    case 'pm10':
      return {
        symbol: 'PM10',
        name: 'Coarse Particles',
        who24hGuide: 45,
        unit: 'µg/m³',
        description: 'Road dust, construction debris, and pollen under 10 microns that irritate airways and eyes.',
      };
    case 'ozone':
      return {
        symbol: 'O₃',
        name: 'Ground Ozone',
        who24hGuide: 100,
        unit: 'µg/m³',
        description: 'Forms when sunlight reacts with vehicle and industrial emissions; often peaks in warm afternoon hours.',
      };
    case 'nitrogen_dioxide':
      return {
        symbol: 'NO₂',
        name: 'Nitrogen Dioxide',
        who24hGuide: 25,
        unit: 'µg/m³',
        description: 'Traffic and fuel combustion gas strongly concentrated near arterial roads during rush hours.',
      };
    case 'sulphur_dioxide':
      return {
        symbol: 'SO₂',
        name: 'Sulphur Dioxide',
        who24hGuide: 40,
        unit: 'µg/m³',
        description: 'Produced by coal power plants, industrial boilers, and high-sulphur fuel burning.',
      };
    case 'carbon_monoxide':
      return {
        symbol: 'CO',
        name: 'Carbon Monoxide',
        who24hGuide: 4000,
        unit: 'µg/m³',
        description: 'Colourless gas from incomplete combustion in traffic congestion, generators, and indoor stoves.',
      };
  }
}
