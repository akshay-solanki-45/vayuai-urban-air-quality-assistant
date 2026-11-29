import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Compass,
  Info,
  Loader2,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  NoticeBar,
  PageHeader,
  SecondaryButton,
  SectionSurface,
  SegmentedControl,
} from '../ui/Primitives';
import {
  PRESET_CITIES,
  formatHourLabel,
  getAqiCategory,
  getAqiValueForStandard,
  getPrimaryPollutant,
  getStandardMeta,
} from '../../lib/aqi';
import { fetchAirQualityForCity, searchCities } from '../../services/airApi';
import { t } from '../../lib/i18n';
import type {
  AirQualityDataset,
  CityLocation,
  UserSettings,
} from '../../types/air';

interface ExplorerSectionProps {
  currentCity: CityLocation;
  currentDataset: AirQualityDataset | null;
  favourites: CityLocation[];
  recentSearches: CityLocation[];
  settings: UserSettings;
  onSelectCity: (city: CityLocation) => void;
  onToggleFavourite: (city: CityLocation) => void;
  onAddRecentSearch: (city: CityLocation) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const COMPARE_COLORS = ['#20B879', '#F59E0B', '#38BDF8'];

type MapRegion = 'india' | 'world';

function projectCoords(lat: number, lon: number, region: MapRegion): { x: number; y: number } | null {
  if (region === 'india') {
    const minLon = 66;
    const maxLon = 99;
    const minLat = 6;
    const maxLat = 37;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return null;
    return {
      x: ((lon - minLon) / (maxLon - minLon)) * 600,
      y: ((maxLat - lat) / (maxLat - minLat)) * 420,
    };
  }
  return {
    x: ((lon + 180) / 360) * 600,
    y: ((90 - lat) / 180) * 340,
  };
}

export function ExplorerSection({
  currentCity,
  currentDataset,
  favourites,
  recentSearches,
  settings,
  onSelectCity,
  onToggleFavourite,
  onAddRecentSearch,
  onNotify,
}: ExplorerSectionProps) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<CityLocation[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [mapRegion, setMapRegion] = useState<MapRegion>('india');

  const [citySnapshots, setCitySnapshots] = useState<Record<string, AirQualityDataset>>({});
  const [loadingMapCities, setLoadingMapCities] = useState(false);
  const attemptedIdsRef = useRef<Set<string>>(new Set());
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const lang = settings.language;

  const [compareCities, setCompareCities] = useState<CityLocation[]>(() => {
    const initial = [currentCity];
    for (const c of PRESET_CITIES) {
      if (initial.length < 3 && !initial.some((x) => x.id === c.id)) {
        initial.push(c);
      }
    }
    return initial;
  });

  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);

  useEffect(() => {
    if (currentDataset) {
      attemptedIdsRef.current.add(currentDataset.location.id);
      setCitySnapshots((prev) => ({
        ...prev,
        [currentDataset.location.id]: currentDataset,
      }));
    }
  }, [currentDataset]);

  useEffect(() => {
    if (!projectCoords(currentCity.latitude, currentCity.longitude, 'india')) {
      setMapRegion('world');
    }
  }, [currentCity.id, currentCity.latitude, currentCity.longitude]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestions([]);
        setHasSearched(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSuggestions([]);
        setHasSearched(false);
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
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setHasSearched(false);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const results = await searchCities(trimmed, 6);
        if (!cancelled) {
          setSuggestions(results);
          setHasSearched(true);
        }
      } catch (err) {
        if (!cancelled) {
          setSearchError(err instanceof Error ? err.message : 'Search failed.');
          setSuggestions([]);
          setHasSearched(false);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const trackedCities = useMemo(() => {
    const map = new Map<string, CityLocation>();
    PRESET_CITIES.forEach((c) => map.set(c.id, c));
    favourites.forEach((c) => map.set(c.id, c));
    compareCities.forEach((c) => map.set(c.id, c));
    map.set(currentCity.id, currentCity);
    return Array.from(map.values());
  }, [favourites, compareCities, currentCity]);

  useEffect(() => {
    let cancelled = false;
    const missing = trackedCities
      .filter((c) => !citySnapshots[c.id] && !attemptedIdsRef.current.has(c.id))
      .slice(0, 8);
    if (missing.length === 0) return;

    missing.forEach((c) => attemptedIdsRef.current.add(c.id));
    setLoadingMapCities(true);
    Promise.allSettled(missing.map((city) => fetchAirQualityForCity(city))).then((results) => {
      if (cancelled) return;
      const updates: Record<string, AirQualityDataset> = {};
      results.forEach((res) => {
        if (res.status === 'fulfilled') {
          updates[res.value.location.id] = res.value;
        }
      });
      if (Object.keys(updates).length > 0) {
        setCitySnapshots((prev) => ({ ...prev, ...updates }));
      }
      setLoadingMapCities(false);
    });

    return () => {
      cancelled = true;
    };
  }, [trackedCities, citySnapshots]);

  const handleUseGeolocation = () => {
    if (!('geolocation' in navigator)) {
      onNotify('Geolocation is not supported in this browser.', 'error');
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const geoCity: CityLocation = {
          id: `${lat.toFixed(4)},${lon.toFixed(4)}`,
          name: `My Location (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`,
          region: 'GPS Coordinates',
          country: 'Current Position',
          countryCode: '',
          latitude: lat,
          longitude: lon,
        };
        onSelectCity(geoCity);
        onAddRecentSearch(geoCity);
        onNotify('Updated air quality to your current GPS coordinates.', 'success');
        setGeoLoading(false);
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was declined. You can search any city manually.'
            : 'Unable to retrieve your location right now.';
        onNotify(msg, 'error');
        setGeoLoading(false);
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handleSelectSuggestion = (city: CityLocation) => {
    onSelectCity(city);
    onAddRecentSearch(city);
    setQuery('');
    setSuggestions([]);
    onNotify(`Switched active city to ${city.name}.`, 'info');
  };

  const handleAddToCompare = (city: CityLocation) => {
    if (compareCities.some((c) => c.id === city.id)) {
      onNotify(`${city.name} is already in the comparison.`, 'info');
      return;
    }
    if (compareCities.length >= 3) {
      onNotify('You can compare up to 3 cities at once. Remove one first.', 'info');
      return;
    }
    setCompareCities((prev) => [...prev, city]);
    onNotify(`Added ${city.name} to city comparison.`, 'success');
  };

  const handleRemoveCompare = (id: string) => {
    setCompareCities((prev) => prev.filter((c) => c.id !== id));
  };

  const comparisonChartData = useMemo(() => {
    const datasets = compareCities
      .map((c) => citySnapshots[c.id])
      .filter((d): d is AirQualityDataset => Boolean(d));
    if (datasets.length === 0) return [];

    const maxHours = 24;
    const rows: Array<Record<string, string | number | null>> = [];
    for (let i = 0; i < maxHours; i++) {
      const row: Record<string, string | number | null> = { hourOffset: `+${i}h` };
      datasets.forEach((ds) => {
        const future = ds.hourly.filter((h) => h.isForecast);
        const pt = future[i];
        row[ds.location.id] = pt ? getAqiValueForStandard(pt, standard) : null;
        if (i === 0 && pt) {
          row.label = formatHourLabel(pt.time);
        }
      });
      rows.push(row);
    }
    return rows;
  }, [compareCities, citySnapshots, standard]);

  const cleanestComparison = useMemo(() => {
    const evaluated = compareCities
      .map((city) => {
        const ds = citySnapshots[city.id];
        const aqi = ds ? getAqiValueForStandard(ds.current, standard) : null;
        return { city, aqi, ds };
      })
      .filter((item) => item.aqi !== null);
    if (evaluated.length === 0) return null;
    evaluated.sort((a, b) => (a.aqi as number) - (b.aqi as number));
    return evaluated[0];
  }, [compareCities, citySnapshots, standard]);

  const pollutantBarData = useMemo(() => {
    if (!currentDataset) return [];
    const p = currentDataset.current.pollutants;
    return [
      { name: 'PM2.5', value: p.pm2_5 },
      { name: 'PM10', value: p.pm10 },
      { name: 'O₃', value: p.ozone },
      { name: 'NO₂', value: p.nitrogen_dioxide },
      { name: 'SO₂', value: p.sulphur_dioxide },
    ].filter((d) => d.value !== null);
  }, [currentDataset]);

  const isCurrentFav = favourites.some((f) => f.id === currentCity.id);

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={<span>{standardMeta.name} · Open-Meteo Global Air Grid</span>}
        title={t(lang, 'Live Air Quality Explorer', 'लाइव वायु गुणवत्ता एक्सप्लोरर')}
        subtitle={t(
          lang,
          'Search any supported city worldwide, inspect real-time modelled pollutant concentrations, and compare up to three locations side by side.',
          'दुनिया भर के किसी भी शहर को खोजें, लाइव प्रदूषक स्तर देखें और एक साथ तीन शहरों की तुलना करें।'
        )}
        actions={
          <SecondaryButton type="button" onClick={handleUseGeolocation} disabled={geoLoading}>
            {geoLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Compass className="w-4 h-4 text-[var(--vayu-accent)]" />
            )}
            {t(lang, 'Use My Location', 'मेरा स्थान उपयोग करें')}
          </SecondaryButton>
        }
      />

      {/* Clean Search & Quick-Switch Bar (Borderless rhythm below header) */}
      <section className="space-y-4">
        <div className="relative" ref={searchBoxRef}>
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[var(--vayu-muted)] absolute left-4 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search cities"
              placeholder={t(
                lang,
                'Search Indian or international cities (e.g., Delhi, Pune, Kochi, London, Tokyo)…',
                'भारतीय या अंतर्राष्ट्रीय शहर खोजें (जैसे दिल्ली, पुणे, कोच्चि, लंदन, टोक्यो)…'
              )}
              className="w-full h-12 pl-11 pr-11 rounded-2xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-surface)] text-sm placeholder:text-[var(--vayu-muted)] shadow-xs"
            />
            {searching && (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--vayu-muted)] absolute right-4" />
            )}
          </div>

          {searchError && <p className="mt-2 text-xs text-[#F97316]">{searchError}</p>}

          {!searching && !searchError && hasSearched && suggestions.length === 0 && query.trim().length >= 2 && (
            <div className="vayu-popover absolute left-0 right-0 mt-2 rounded-2xl z-20 px-4 py-3.5 text-xs text-[var(--vayu-muted)]">
              No matching cities found for <strong className="text-[var(--vayu-text)]">&ldquo;{query.trim()}&rdquo;</strong>. Try checking spelling or searching a nearby major city.
            </div>
          )}

          {suggestions.length > 0 && (
            <div className="vayu-popover absolute left-0 right-0 mt-2 rounded-2xl z-20 divide-y divide-[var(--vayu-border)] overflow-hidden">
              {suggestions.map((city) => {
                const alreadyFav = favourites.some((f) => f.id === city.id);
                return (
                  <div
                    key={city.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--vayu-elevated)]/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(city)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-sm font-semibold truncate">{city.name}</div>
                      <div className="text-xs text-[var(--vayu-muted)] truncate">
                        {[city.region, city.country].filter(Boolean).join(', ')} ·{' '}
                        <span className="font-mono-num">
                          {city.latitude.toFixed(2)}°, {city.longitude.toFixed(2)}°
                        </span>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAddToCompare(city)}
                        className="vayu-pressable px-2.5 py-1.5 rounded-lg border border-[var(--vayu-border)] bg-[var(--vayu-surface)] text-xs font-medium hover:bg-[var(--vayu-bg)] cursor-pointer"
                      >
                        Compare
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavourite(city)}
                        aria-label={alreadyFav ? 'Remove from favourites' : 'Save to favourites'}
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[var(--vayu-bg)] cursor-pointer"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            alreadyFav ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[var(--vayu-muted)]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Favourites & Recent Quick Access */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--vayu-muted)] font-medium mr-1">Favourites:</span>
            {favourites.map((city) => {
              const snap = citySnapshots[city.id];
              const aqi = snap ? getAqiValueForStandard(snap.current, standard) : null;
              const cat = getAqiCategory(aqi, standard);
              const active = city.id === currentCity.id;
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => onSelectCity(city)}
                  className={`vayu-pressable px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 cursor-pointer ${
                    active
                      ? 'border-[var(--vayu-accent)] bg-[var(--vayu-accent-soft)] text-[var(--vayu-text)]'
                      : 'border-[var(--vayu-border)] bg-[var(--vayu-surface)] hover:bg-[var(--vayu-elevated)]'
                  }`}
                >
                  <span>{city.name}</span>
                  {aqi !== null && (
                    <span className="font-mono-num font-bold" style={{ color: cat.color }}>
                      {aqi}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {recentSearches.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[var(--vayu-muted)] font-medium">Recent:</span>
              {recentSearches.slice(0, 4).map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => onSelectCity(city)}
                  className="text-xs font-medium text-[var(--vayu-muted)] hover:text-[var(--vayu-text)] underline-offset-4 hover:underline cursor-pointer"
                >
                  {city.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Regional Coordinate Air Map + Active City Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <SectionSurface className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold tracking-tight">Regional Air Grid</h2>
              <p className="text-xs text-[var(--vayu-muted)] mt-0.5">
                Select any plotted marker to inspect its live Open-Meteo readings.
              </p>
            </div>
            <SegmentedControl<MapRegion>
              layoutGroupId="explorer-map-region"
              ariaLabel="Map view region"
              value={mapRegion}
              onChange={setMapRegion}
              options={[
                { id: 'india', label: 'India Focus' },
                { id: 'world', label: 'Global View' },
              ]}
            />
          </div>

          <div className="relative rounded-xl border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] overflow-hidden">
            <svg
              viewBox={mapRegion === 'india' ? '0 0 600 420' : '0 0 600 340'}
              className="w-full h-auto block"
              role="img"
              aria-label={`Interactive ${mapRegion === 'india' ? 'India' : 'Global'} air quality coordinate map`}
            >
              {/* Reticle Gridlines */}
              {Array.from({ length: 6 }).map((_, i) => (
                <line
                  key={`v-${i}`}
                  x1={(i + 1) * 86}
                  y1={0}
                  x2={(i + 1) * 86}
                  y2={420}
                  stroke="currentColor"
                  className="text-[#142A22]/[0.07] dark:text-[#F2F6EF]/[0.07]"
                  strokeDasharray="3 5"
                />
              ))}
              {Array.from({ length: 5 }).map((_, i) => (
                <line
                  key={`h-${i}`}
                  x1={0}
                  y1={(i + 1) * 70}
                  x2={600}
                  y2={(i + 1) * 70}
                  stroke="currentColor"
                  className="text-[#142A22]/[0.07] dark:text-[#F2F6EF]/[0.07]"
                  strokeDasharray="3 5"
                />
              ))}

              {/* Coordinate labels */}
              {mapRegion === 'india' && (
                <g className="font-mono-num" fontSize="9" fill="var(--vayu-muted)" opacity="0.65">
                  <text x="12" y="72">30°N</text>
                  <text x="12" y="212">20°N</text>
                  <text x="12" y="352">10°N</text>
                  <text x="86" y="408" textAnchor="middle">70°E</text>
                  <text x="260" y="408" textAnchor="middle">80°E</text>
                  <text x="435" y="408" textAnchor="middle">90°E</text>
                </g>
              )}

              {/* Landmass Silhouette */}
              {mapRegion === 'india' ? (
                <path
                  d="M175,38 L225,28 L272,58 L302,115 L360,136 L435,128 L495,148 L470,192 L418,182 L396,210 L358,242 L292,298 L244,358 L206,392 L182,368 L156,315 L126,258 L108,218 L76,204 L74,174 L112,158 L128,118 L148,74 Z"
                  fill="currentColor"
                  className="text-[#16865B]/[0.08] dark:text-[#20B879]/[0.09] stroke-[#16865B]/30 dark:stroke-[#20B879]/30"
                  strokeWidth="1.4"
                />
              ) : (
                <g
                  className="text-[#16865B]/[0.08] dark:text-[#20B879]/[0.09] stroke-[#16865B]/25 dark:stroke-[#20B879]/25"
                  fill="currentColor"
                  strokeWidth="1.2"
                >
                  <path d="M80,62 L175,58 L195,112 L152,162 L198,210 L172,295 L140,260 L126,188 L88,125 Z" />
                  <path d="M268,68 L355,62 L365,126 L388,175 L358,268 L315,275 L292,196 L262,148 Z" />
                  <path d="M358,64 L528,68 L545,136 L496,178 L442,198 L412,165 L366,138 Z" />
                  <path d="M472,226 L538,228 L544,274 L486,282 Z" />
                </g>
              )}

              {/* City AQI Markers */}
              {trackedCities.map((city) => {
                const pt = projectCoords(city.latitude, city.longitude, mapRegion);
                if (!pt) return null;
                const ds = citySnapshots[city.id];
                const aqi = ds ? getAqiValueForStandard(ds.current, standard) : null;
                const cat = getAqiCategory(aqi, standard);
                const selected = city.id === currentCity.id;
                return (
                  <g
                    key={city.id}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    onClick={() => onSelectCity(city)}
                    className="cursor-pointer group"
                    role="button"
                    tabIndex={0}
                    aria-label={`${city.name}: ${aqi !== null ? `${aqi} ${cat.label}` : 'Loading'}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectCity(city);
                      }
                    }}
                  >
                    {selected && <circle r={22} fill={cat.color} fillOpacity={0.2} />}
                    <circle
                      r={selected ? 13.5 : 10.5}
                      fill={cat.color}
                      stroke="var(--vayu-surface)"
                      strokeWidth={selected ? 2.5 : 1.5}
                    />
                    <text
                      textAnchor="middle"
                      dy="0.35em"
                      fontSize={selected ? '9.5' : '8.5'}
                      fontWeight="700"
                      fill={cat.textColor}
                      className="font-mono-num pointer-events-none"
                    >
                      {aqi !== null ? aqi : '·'}
                    </text>
                    <text
                      y={selected ? 26 : 22}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={selected ? '700' : '500'}
                      fill="var(--vayu-text)"
                      className="pointer-events-none"
                    >
                      {city.name.split(' ')[0]}
                    </text>
                  </g>
                );
              })}
            </svg>

            {loadingMapCities && (
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-[var(--vayu-surface)]/92 border border-[var(--vayu-border)] text-[11px] text-[var(--vayu-muted)] inline-flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                Syncing markers
              </div>
            )}
          </div>

          <div className="flex items-start gap-2 text-[11.5px] text-[var(--vayu-muted)]">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Coverage note: Markers plot live Open-Meteo atmospheric grid points rather than street-level continuous heatmap interpolation.
            </span>
          </div>
        </SectionSurface>

        {/* Active City Detail & Pollutant Chart */}
        <SectionSurface className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[var(--vayu-muted)]">Active Location</div>
                <h2 className="font-display text-xl font-bold tracking-tight mt-0.5 truncate">
                  {currentCity.name}
                </h2>
                <div className="text-xs text-[var(--vayu-muted)] mt-0.5 truncate">
                  {[currentCity.region, currentCity.country].filter(Boolean).join(', ')} ·{' '}
                  <span className="font-mono-num">
                    {currentCity.latitude.toFixed(2)}°, {currentCity.longitude.toFixed(2)}°
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleFavourite(currentCity)}
                  aria-label={isCurrentFav ? 'Remove favourite' : 'Save favourite'}
                  className="vayu-pressable w-9 h-9 rounded-xl border border-[var(--vayu-border)] hover:bg-[var(--vayu-elevated)] inline-flex items-center justify-center cursor-pointer"
                >
                  <Star
                    className={`w-4 h-4 ${
                      isCurrentFav ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[var(--vayu-muted)]'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => handleAddToCompare(currentCity)}
                  className="vayu-pressable h-9 px-3 rounded-xl border border-[var(--vayu-border)] hover:bg-[var(--vayu-elevated)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Compare
                </button>
              </div>
            </div>

            {currentDataset ? (
              <>
                <div className="mt-6 pt-5 border-t border-[var(--vayu-border)] grid grid-cols-3 gap-4">
                  <div>
                    <div className="text-xs text-[var(--vayu-muted)]">{standardMeta.shortName}</div>
                    <div
                      className="mt-1 font-display font-bold text-2xl font-mono-num"
                      style={{
                        color: getAqiCategory(
                          getAqiValueForStandard(currentDataset.current, standard),
                          standard
                        ).color,
                      }}
                    >
                      {getAqiValueForStandard(currentDataset.current, standard) ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[var(--vayu-muted)]">Primary</div>
                    <div className="mt-1 font-display font-bold text-2xl font-mono-num">
                      {getPrimaryPollutant(currentDataset.current.pollutants, standard)?.formula || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[var(--vayu-muted)]">PM2.5</div>
                    <div className="mt-1 font-display font-bold text-2xl font-mono-num">
                      {currentDataset.current.pollutants.pm2_5 ?? '—'}
                      <span className="text-[11px] font-normal text-[var(--vayu-muted)] ml-0.5">µg</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6">
                  <div className="text-xs font-medium text-[var(--vayu-muted)] mb-3">
                    Current Pollutant Breakdown (µg/m³)
                  </div>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={pollutantBarData}
                        margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 4"
                          vertical={false}
                          strokeOpacity={0.45}
                          stroke="currentColor"
                          className="text-[#142A22]/10 dark:text-[#F2F6EF]/10"
                        />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'var(--vayu-elevated)', opacity: 0.45 }}
                          contentStyle={{
                            backgroundColor: 'var(--vayu-surface)',
                            border: '1px solid var(--vayu-border-strong)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar
                          dataKey="value"
                          fill="var(--vayu-accent)"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={36}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </>
            ) : (
              <div className="mt-8 space-y-3">
                <div className="h-10 rounded-lg vayu-skeleton" />
                <div className="h-44 rounded-xl vayu-skeleton" />
              </div>
            )}
          </div>

          <div className="mt-5 pt-3.5 border-t border-[var(--vayu-border)] text-[11.5px] text-[var(--vayu-muted)]">
            Source: {currentDataset?.source.provider || 'Open-Meteo Air Quality API'}
          </div>
        </SectionSurface>
      </div>

      {/* Multi-City Comparison */}
      <SectionSurface className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">
              City Comparison (Up to 3 Locations)
            </h2>
            <p className="text-xs text-[var(--vayu-muted)] mt-1">
              Consistent evaluation strictly on the {standardMeta.name} methodology.
            </p>
          </div>
          {cleanestComparison && (
            <div className="text-xs text-[var(--vayu-muted)]">
              Cleanest for outdoor activity:{' '}
              <strong className="text-[var(--vayu-accent)] font-semibold">
                {cleanestComparison.city.name} ({cleanestComparison.aqi} {standardMeta.shortName})
              </strong>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--vayu-border)] text-left text-xs text-[var(--vayu-muted)]">
                <th className="py-2.5 pr-4 font-medium">City</th>
                <th className="py-2.5 px-3 font-medium text-right">{standardMeta.shortName}</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">PM2.5 (µg/m³)</th>
                <th className="py-2.5 px-3 font-medium text-right">PM10 (µg/m³)</th>
                <th className="py-2.5 px-3 font-medium">Primary</th>
                <th className="py-2.5 pl-3 font-medium text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--vayu-border)]">
              {compareCities.map((city, index) => {
                const ds = citySnapshots[city.id];
                const aqi = ds ? getAqiValueForStandard(ds.current, standard) : null;
                const cat = getAqiCategory(aqi, standard);
                const primary = ds ? getPrimaryPollutant(ds.current.pollutants, standard) : null;
                const isBest = cleanestComparison?.city.id === city.id;
                return (
                  <tr key={city.id} className="hover:bg-[var(--vayu-subtle)]/70 transition-colors">
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: COMPARE_COLORS[index % COMPARE_COLORS.length] }}
                          aria-hidden="true"
                        />
                        <div>
                          <button
                            type="button"
                            onClick={() => onSelectCity(city)}
                            className="font-semibold hover:text-[var(--vayu-accent)] text-left cursor-pointer"
                          >
                            {city.name}
                          </button>
                          <div className="text-xs text-[var(--vayu-muted)]">
                            {city.country}
                            {isBest ? ' · Cleanest now' : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-num font-bold" style={{ color: cat.color }}>
                      {aqi !== null ? aqi : '—'}
                    </td>
                    <td className="py-3.5 px-3 text-xs font-medium">{cat.label}</td>
                    <td className="py-3.5 px-3 text-right font-mono-num">
                      {ds?.current.pollutants.pm2_5 ?? '—'}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-num">
                      {ds?.current.pollutants.pm10 ?? '—'}
                    </td>
                    <td className="py-3.5 px-3 font-mono-num text-xs">
                      {primary ? primary.formula : '—'}
                    </td>
                    <td className="py-3.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveCompare(city.id)}
                        disabled={compareCities.length <= 1}
                        aria-label={`Remove ${city.name} from comparison`}
                        className="p-1.5 rounded-lg text-[var(--vayu-muted)] hover:text-[var(--vayu-text)] hover:bg-[var(--vayu-elevated)] disabled:opacity-30 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {compareCities.length < 3 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--vayu-muted)]">Add a city:</span>
            {PRESET_CITIES.filter((c) => !compareCities.some((x) => x.id === c.id))
              .slice(0, 6)
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleAddToCompare(c)}
                  className="vayu-pressable px-2.5 py-1.5 rounded-lg border border-[var(--vayu-border)] bg-[var(--vayu-subtle)] hover:bg-[var(--vayu-elevated)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  {c.name}
                </button>
              ))}
          </div>
        )}

        {comparisonChartData.length > 0 && (
          <div className="pt-2">
            <div className="text-xs font-medium text-[var(--vayu-muted)] mb-3">
              Next 24-Hour Comparative Forecast ({standardMeta.shortName})
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={comparisonChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    strokeOpacity={0.45}
                    stroke="currentColor"
                    className="text-[#142A22]/10 dark:text-[#F2F6EF]/10"
                  />
                  <XAxis
                    dataKey="hourOffset"
                    tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }}
                    axisLine={false}
                    tickLine={false}
                    interval={3}
                  />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--vayu-muted)' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--vayu-surface)',
                      border: '1px solid var(--vayu-border-strong)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  {compareCities.map((city, idx) => (
                    <Line
                      key={city.id}
                      type="monotone"
                      dataKey={city.id}
                      name={city.region ? `${city.name} (${city.region})` : city.name}
                      stroke={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                      strokeWidth={2.2}
                      dot={false}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </SectionSurface>

      <NoticeBar title="Consistent Index Standard">
        VayuAI never compares incompatible AQI scales across cities. Switch between Indian NAQI, US EPA AQI, and European EAQI anytime in Settings.
      </NoticeBar>
    </div>
  );
}
