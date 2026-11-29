import type { LanguageCode, NavSectionId } from '../types/air';

export interface NavItemConfig {
  id: NavSectionId;
  group: 'core' | 'personal' | 'action';
  labelEn: string;
  labelHi: string;
  shortEn: string;
  shortHi: string;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'overview', group: 'core', labelEn: 'Overview', labelHi: 'अवलोकन', shortEn: 'Overview', shortHi: 'अवलोकन' },
  { id: 'explorer', group: 'core', labelEn: 'Live Air Quality', labelHi: 'लाइव वायु गुणवत्ता', shortEn: 'Live Map', shortHi: 'लाइव मैप' },
  { id: 'planner', group: 'core', labelEn: 'Smart Daily Planner', labelHi: 'दैनिक योजनाकार', shortEn: 'Planner', shortHi: 'योजना' },
  { id: 'copilot', group: 'core', labelEn: 'AI Air Assistant', labelHi: 'वायु कोपायलट', shortEn: 'Copilot', shortHi: 'कोपायलट' },
  { id: 'guardian', group: 'personal', labelEn: 'Family Air Guardian', labelHi: 'परिवार सुरक्षा', shortEn: 'Family', shortHi: 'परिवार' },
  { id: 'indoor', group: 'personal', labelEn: 'Indoor Air Intelligence', labelHi: 'इनडोर वायु', shortEn: 'Indoor', shortHi: 'इनडोर' },
  { id: 'health', group: 'personal', labelEn: 'Health & Activity', labelHi: 'स्वास्थ्य व गतिविधि', shortEn: 'Health', shortHi: 'स्वास्थ्य' },
  { id: 'green', group: 'action', labelEn: 'Green Lifestyle', labelHi: 'हरित जीवनशैली', shortEn: 'Green', shortHi: 'हरित' },
  { id: 'community', group: 'action', labelEn: 'Community Impact', labelHi: 'सामुदायिक प्रभाव', shortEn: 'Community', shortHi: 'समुदाय' },
  { id: 'reports', group: 'action', labelEn: 'Reports & Insights', labelHi: 'रिपोर्ट व विश्लेषण', shortEn: 'Reports', shortHi: 'रिपोर्ट' },
  { id: 'settings', group: 'action', labelEn: 'Settings & Profile', labelHi: 'सेटिंग्स व प्रोफ़ाइल', shortEn: 'Settings', shortHi: 'सेटिंग्स' },
];

export const GROUP_LABELS: Record<'core' | 'personal' | 'action', { en: string; hi: string }> = {
  core: { en: 'Air Intelligence', hi: 'वायु इंटेलिजेंस' },
  personal: { en: 'People & Home', hi: 'परिवार व घर' },
  action: { en: 'Impact & Preferences', hi: 'प्रभाव व सेटिंग्स' },
};

export function getGreeting(lang: LanguageCode): string {
  const hour = new Date().getHours();
  if (lang === 'hi') {
    if (hour < 12) return 'सुप्रभात';
    if (hour < 17) return 'नमस्कार';
    return 'शुभ संध्या';
  }
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function t(lang: LanguageCode, en: string, hi: string): string {
  return lang === 'hi' ? hi : en;
}
