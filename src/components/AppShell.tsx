import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Radar,
  CalendarClock,
  MessageSquareText,
  ShieldCheck,
  Home,
  HeartPulse,
  Leaf,
  Users,
  BarChart3,
  Settings,
  Bell,
  Sun,
  Moon,
  MapPin,
  Menu,
  X,
  RefreshCw,
  ChevronDown,
  Check,
  Wind,
} from 'lucide-react';
import { GROUP_LABELS, NAV_ITEMS, t } from '../lib/i18n';
import { getStandardMeta } from '../lib/aqi';
import type {
  AppNotificationItem,
  CityLocation,
  NavSectionId,
  UserSettings,
} from '../types/air';

const SECTION_ICONS: Record<NavSectionId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  explorer: Radar,
  planner: CalendarClock,
  copilot: MessageSquareText,
  guardian: ShieldCheck,
  indoor: Home,
  health: HeartPulse,
  green: Leaf,
  community: Users,
  reports: BarChart3,
  settings: Settings,
};

const MOBILE_PRIMARY_TABS: NavSectionId[] = ['overview', 'explorer', 'planner', 'copilot'];

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  currentCity: CityLocation;
  currentAqi: number | null;
  currentAqiColor: string;
  currentAqiLabel: string;
  favourites: CityLocation[];
  onSelectCity: (city: CityLocation) => void;
  settings: UserSettings;
  onToggleTheme: () => void;
  onRefresh: () => void;
  isLoading: boolean;
  lastUpdatedLabel: string;
  notifications: AppNotificationItem[];
  onMarkAllNotificationsRead: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  currentCity,
  currentAqi,
  currentAqiColor,
  currentAqiLabel,
  favourites,
  onSelectCity,
  settings,
  onToggleTheme,
  onRefresh,
  isLoading,
  lastUpdatedLabel,
  notifications,
  onMarkAllNotificationsRead,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cityMenuOpen, setCityMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const cityDropdownRef = useRef<HTMLDivElement>(null);
  const notifDropdownRef = useRef<HTMLDivElement>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (cityDropdownRef.current && !cityDropdownRef.current.contains(e.target as Node)) {
        setCityMenuOpen(false);
      }
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setCityMenuOpen(false);
        setNotifOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  useEffect(() => {
    if (mobileMenuOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const timer = setTimeout(() => drawerCloseBtnRef.current?.focus(), 60);
      return () => {
        clearTimeout(timer);
        document.body.style.overflow = prev;
      };
    }
  }, [mobileMenuOpen]);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];
  const lang = settings.language;
  const standardMeta = getStandardMeta(settings.aqiStandard);
  const isMoreTabActive = !MOBILE_PRIMARY_TABS.includes(activeSection);

  const groupedNav: Array<{ group: 'core' | 'personal' | 'action'; items: typeof NAV_ITEMS }> = [
    { group: 'core', items: NAV_ITEMS.filter((i) => i.group === 'core') },
    { group: 'personal', items: NAV_ITEMS.filter((i) => i.group === 'personal') },
    { group: 'action', items: NAV_ITEMS.filter((i) => i.group === 'action') },
  ];

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex bg-[var(--vayu-bg)] text-[var(--vayu-text)] transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#16865B] focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        {t(lang, 'Skip to main content', 'मुख्य सामग्री पर जाएँ')}
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary Navigation"
        className="hidden lg:flex lg:flex-col lg:w-[252px] lg:shrink-0 border-r border-[var(--vayu-border)] bg-[var(--vayu-surface)] sticky top-0 h-screen"
      >
        {/* Brand Zone */}
        <div className="px-5 h-15 flex items-center border-b border-[var(--vayu-border)] shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="flex items-center gap-2.5 text-left group cursor-pointer focus-visible:outline-none"
          >
            <span className="w-8 h-8 rounded-lg bg-[#16865B] dark:bg-[#20B879] text-white dark:text-[#071B17] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-[1.04]">
              <Wind className="w-4 h-4" strokeWidth={2.4} />
            </span>
            <span className="font-display font-bold text-[17px] tracking-[-0.02em] whitespace-nowrap">
              VayuAI
            </span>
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          {groupedNav.map((section) => (
            <div key={section.group}>
              <div className="px-3 mb-1.5 text-[11px] font-medium text-[var(--vayu-muted)]/85">
                {lang === 'hi' ? GROUP_LABELS[section.group].hi : GROUP_LABELS[section.group].en}
              </div>
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = SECTION_ICONS[item.id];
                  const active = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleNavClick(item.id)}
                        aria-current={active ? 'page' : undefined}
                        className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'text-[var(--vayu-text)]'
                            : 'text-[var(--vayu-muted)] hover:text-[var(--vayu-text)] hover:bg-[var(--vayu-elevated)]/65'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="desktop-nav-active"
                            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                            className="absolute inset-0 rounded-lg bg-[var(--vayu-accent-soft)] border border-[var(--vayu-accent)]/20"
                          />
                        )}
                        <Icon
                          className={`relative z-10 w-4 h-4 shrink-0 ${
                            active ? 'text-[#16865B] dark:text-[#C7F36B]' : ''
                          }`}
                        />
                        <span className="relative z-10 truncate">
                          {lang === 'hi' ? item.labelHi : item.labelEn}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Quiet Ambient City Readout Footer */}
        <div className="px-4 py-3.5 border-t border-[var(--vayu-border)] bg-[var(--vayu-subtle)]/60">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="w-full text-left flex items-center justify-between gap-2 group cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--vayu-text)] truncate group-hover:text-[var(--vayu-accent)] transition-colors">
                {currentCity.name}
              </div>
              <div className="text-[11px] text-[var(--vayu-muted)] truncate mt-0.5">
                {currentAqi !== null ? currentAqiLabel : t(lang, 'Updating feed…', 'अपडेट हो रहा है…')}
              </div>
            </div>
            <div
              className="font-mono-num text-lg font-bold shrink-0"
              style={{ color: currentAqi !== null ? currentAqiColor : 'var(--vayu-muted)' }}
            >
              {currentAqi ?? '—'}
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Header */}
        <header className="sticky top-0 z-30 h-15 px-4 sm:px-6 lg:px-10 border-b border-[var(--vayu-border)] bg-[var(--vayu-surface)]/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-xl text-[var(--vayu-text)] hover:bg-[var(--vayu-elevated)] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="lg:hidden font-display font-bold tracking-tight whitespace-nowrap">
                VayuAI
              </span>
              <span className="lg:hidden text-[var(--vayu-muted)]" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-[var(--vayu-text)] truncate">
                {lang === 'hi' ? currentNav.labelHi : currentNav.labelEn}
              </span>
              {lastUpdatedLabel && (
                <span className="hidden md:inline-flex items-center gap-2 text-xs text-[var(--vayu-muted)] whitespace-nowrap">
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">{lastUpdatedLabel}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Location Quick Selector */}
            <div className="relative" ref={cityDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setCityMenuOpen((v) => !v);
                }}
                aria-expanded={cityMenuOpen}
                aria-haspopup="menu"
                aria-label={`${t(lang, 'Select city', 'शहर चुनें')}: ${currentCity.name}`}
                className="vayu-pressable h-9 px-3 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] hover:bg-[var(--vayu-elevated)] text-xs sm:text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[var(--vayu-accent)] shrink-0" />
                <span className="max-w-[100px] sm:max-w-[150px] truncate">{currentCity.name}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[var(--vayu-muted)] shrink-0 transition-transform duration-200 ${
                    cityMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {cityMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="vayu-popover absolute right-0 mt-2 w-64 rounded-2xl py-2 z-50"
                  >
                    <div className="px-3.5 py-1.5 text-[11px] font-medium text-[var(--vayu-muted)]">
                      {t(lang, 'Saved Locations', 'सहेजे गए स्थान')}
                    </div>
                    <div className="max-h-60 overflow-y-auto px-1.5">
                      {favourites.map((city) => {
                        const isSelected = city.id === currentCity.id;
                        return (
                          <button
                            key={city.id}
                            type="button"
                            onClick={() => {
                              onSelectCity(city);
                              setCityMenuOpen(false);
                            }}
                            className="w-full px-2.5 py-2 rounded-lg text-left text-sm hover:bg-[var(--vayu-elevated)] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-medium truncate">{city.name}</div>
                              <div className="text-xs text-[var(--vayu-muted)] truncate">
                                {[city.region, city.country].filter(Boolean).join(', ')}
                              </div>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-[var(--vayu-accent)] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="border-t border-[var(--vayu-border)] mt-1.5 pt-1.5 px-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCityMenuOpen(false);
                          onSelectSection('explorer');
                        }}
                        className="w-full px-2.5 py-2 text-xs font-semibold text-[var(--vayu-accent)] hover:bg-[var(--vayu-elevated)] rounded-lg text-left transition-colors cursor-pointer"
                      >
                        {t(lang, 'Explore all cities or use GPS →', 'सभी शहर खोजें या GPS उपयोग करें →')}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Refresh */}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              aria-label="Refresh air quality data"
              title="Refresh air quality data"
              className="vayu-pressable w-9 h-9 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] hover:bg-[var(--vayu-elevated)] inline-flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            {/* Notifications */}
            <div className="relative" ref={notifDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setCityMenuOpen(false);
                  setNotifOpen((v) => !v);
                }}
                aria-label={
                  unreadCount > 0
                    ? `${t(lang, 'Notifications', 'सूचनाएं')} (${unreadCount} ${t(lang, 'unread', 'अपठित')})`
                    : t(lang, 'Notifications', 'सूचनाएं')
                }
                aria-expanded={notifOpen}
                aria-haspopup="dialog"
                className="vayu-pressable relative w-9 h-9 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] hover:bg-[var(--vayu-elevated)] inline-flex items-center justify-center cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-mono-num font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="vayu-popover absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl z-50 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-[var(--vayu-border)] flex items-center justify-between">
                      <span className="font-display font-semibold text-sm">
                        {t(lang, 'Air Alerts & Advisories', 'वायु अलर्ट और सूचनाएं')}
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={onMarkAllNotificationsRead}
                          className="text-xs font-medium text-[var(--vayu-accent)] hover:underline cursor-pointer"
                        >
                          {t(lang, 'Mark all read', 'सभी पढ़ा चिह्नित करें')}
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-[var(--vayu-border)]">
                      {notifications.length === 0 ? (
                        <div className="px-5 py-8 text-center text-xs text-[var(--vayu-muted)]">
                          {t(
                            lang,
                            'No active alerts right now. Threshold notices appear here whenever a city crosses your limit.',
                            'अभी कोई सक्रिय अलर्ट नहीं है।'
                          )}
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`px-4 py-3.5 text-xs ${
                              !n.read ? 'bg-[var(--vayu-accent-soft)]/50' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--vayu-text)]">{n.title}</span>
                              <span className="text-[11px] text-[var(--vayu-muted)] shrink-0">
                                {n.locationName}
                              </span>
                            </div>
                            <p className="mt-1 text-[var(--vayu-muted)] leading-relaxed">{n.body}</p>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="px-4 py-2.5 border-t border-[var(--vayu-border)] bg-[var(--vayu-subtle)] flex justify-between items-center text-xs">
                      <span className="text-[var(--vayu-muted)]">
                        {t(lang, 'Threshold', 'सीमा')}:{' '}
                        <strong className="font-mono-num text-[var(--vayu-text)]">
                          {settings.notifications.aqiThreshold} {standardMeta.shortName}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onSelectSection('settings');
                        }}
                        className="text-[var(--vayu-accent)] font-medium hover:underline cursor-pointer"
                      >
                        {t(lang, 'Configure alerts', 'अलर्ट सेटिंग्स')}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="vayu-pressable w-9 h-9 rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] hover:bg-[var(--vayu-elevated)] inline-flex items-center justify-center cursor-pointer"
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Main Viewport with Crisp Section Transition */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-10 py-7 pb-24 lg:pb-14 focus:outline-none"
        >
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={t(lang, 'Navigation menu', 'नेविगेशन मेनू')}
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[85vw] bg-[var(--vayu-surface)] h-full flex flex-col border-r border-[var(--vayu-border)] z-10"
            >
              <div className="px-5 h-15 flex items-center justify-between border-b border-[var(--vayu-border)]">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#16865B] dark:bg-[#20B879] text-white dark:text-[#071B17] flex items-center justify-center">
                    <Wind className="w-4 h-4" />
                  </span>
                  <span className="font-display font-bold text-lg tracking-tight">VayuAI</span>
                </div>
                <button
                  ref={drawerCloseBtnRef}
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-xl hover:bg-[var(--vayu-elevated)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="All sections" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
                {groupedNav.map((section) => (
                  <div key={section.group}>
                    <div className="px-3 mb-1.5 text-[11px] font-medium text-[var(--vayu-muted)]">
                      {lang === 'hi' ? GROUP_LABELS[section.group].hi : GROUP_LABELS[section.group].en}
                    </div>
                    <ul className="space-y-0.5">
                      {section.items.map((item) => {
                        const Icon = SECTION_ICONS[item.id];
                        const active = activeSection === item.id;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              aria-current={active ? 'page' : undefined}
                              onClick={() => handleNavClick(item.id)}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--vayu-accent-soft)] text-[var(--vayu-text)]'
                                  : 'text-[var(--vayu-muted)] hover:text-[var(--vayu-text)] hover:bg-[var(--vayu-elevated)]'
                              }`}
                            >
                              <Icon
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-[#16865B] dark:text-[#C7F36B]' : ''
                                }`}
                              />
                              <span>{lang === 'hi' ? item.labelHi : item.labelEn}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Compact Bottom Tab Bar (56px height — well within 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t border-[var(--vayu-border)] bg-[var(--vayu-surface)]/95 backdrop-blur-md grid grid-cols-5"
      >
        {MOBILE_PRIMARY_TABS.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = SECTION_ICONS[id];
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleNavClick(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                active ? 'text-[var(--vayu-accent)]' : 'text-[var(--vayu-muted)]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="truncate max-w-[64px]">{lang === 'hi' ? item.shortHi : item.shortEn}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-expanded={mobileMenuOpen}
          aria-haspopup="dialog"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
            isMoreTabActive ? 'text-[var(--vayu-accent)]' : 'text-[var(--vayu-muted)]'
          }`}
        >
          <Menu className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>{t(lang, 'More', 'अधिक')}</span>
        </button>
      </nav>
    </div>
  );
}
