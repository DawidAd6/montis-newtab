import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Umbrella,
  Wind,
  X,
} from 'lucide-react';
import {
  describeEuropeanAqi,
  describeWmoCode,
  formatDayLabel,
  formatHourLabel,
  formatTemperature,
  searchOpenMeteoLocations,
  type WeatherIconKind,
} from '../../shared/api/weather';
import type { WeatherLocation } from '../../shared/types';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

function WeatherGlyph({ kind, className }: { kind: WeatherIconKind; className?: string }) {
  const props = { className: className ?? 'h-6 w-6 stroke-[1.6]' };
  switch (kind) {
    case 'clear-day':
      return <Sun {...props} />;
    case 'clear-night':
      return <Moon {...props} />;
    case 'partly-cloudy-day':
      return <CloudSun {...props} />;
    case 'partly-cloudy-night':
      return <CloudMoon {...props} />;
    case 'fog':
      return <CloudFog {...props} />;
    case 'drizzle':
      return <CloudDrizzle {...props} />;
    case 'rain':
      return <CloudRain {...props} />;
    case 'snow':
      return <CloudSnow {...props} />;
    case 'thunder':
      return <CloudLightning {...props} />;
    case 'cloudy':
    default:
      return <Cloud {...props} />;
  }
}

interface WeatherWidgetProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}

type WeatherTab = 'now' | 'forecast' | 'city';

export function WeatherWidget({ isOpen, onToggle, onClose }: WeatherWidgetProps) {
  const weather = useAppStore((s) => s.weatherCache);
  const location = useAppStore((s) => s.settings.weatherLocation);
  const unit = useAppStore((s) => s.settings.temperatureUnit);
  const clockFormat = useAppStore((s) => s.settings.clockFormat);
  const isRefreshing = useAppStore((s) => s.isRefreshingWeather);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setWeatherLocation = useAppStore((s) => s.setWeatherLocation);
  const refreshWeather = useAppStore((s) => s.refreshWeather);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [anchorPos, setAnchorPos] = useState<{ top: number; right: number }>({
    top: 72,
    right: 16,
  });

  const [tab, setTab] = useState<WeatherTab>('now');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WeatherLocation[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      setAnchorPos({
        top: Math.round(rect.bottom + 10),
        right: Math.max(16, Math.round(window.innerWidth - rect.right)),
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setResults([]);
      setSearchError(null);
      setIsSearching(false);
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const found = await searchOpenMeteoLocations(trimmed, controller.signal);
        setResults(found);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setSearchError('Could not search cities right now.');
        }
      } finally {
        setIsSearching(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, isOpen]);

  const weatherInfo = weather
    ? describeWmoCode(weather.weatherCode, weather.isDay)
    : { label: 'Loading', icon: 'partly-cloudy-night' as WeatherIconKind };

  const tempDisplay = weather ? formatTemperature(weather.temperatureC, unit) : '--°';
  const feelsLikeDisplay = weather
    ? formatTemperature(weather.apparentTemperatureC, unit)
    : '--°';
  const precipNow = weather?.precipitationProbability ?? 0;
  const aqi = weather?.airQuality ?? null;
  const aqiInfo = aqi ? describeEuropeanAqi(aqi.europeanAqi) : null;

  const hourly = weather?.hourly ?? [];
  const daily = weather?.daily ?? [];

  // Compute 5-day min/max bounds for temperature range bars
  const weekMin = daily.length > 0 ? Math.min(...daily.map((d) => d.tempMinC)) : 0;
  const weekMax = daily.length > 0 ? Math.max(...daily.map((d) => d.tempMaxC)) : 1;
  const weekSpan = Math.max(1, weekMax - weekMin);

  const handleSelectCity = async (loc: WeatherLocation) => {
    setQuery('');
    setResults([]);
    setTab('now');
    await setWeatherLocation(loc);
  };

  return (
    <div className="flex flex-col items-end">
      {/* Top-right trigger: minimal at rest, subtle rounded-full Liquid Glass pill when open */}
      <button
        ref={triggerRef}
        type="button"
        data-weather-trigger="true"
        onClick={onToggle}
        aria-expanded={isOpen}
        title="Weather & Air Quality"
        className={`group flex cursor-pointer flex-col items-end rounded-full px-4.5 py-1.5 text-right text-white transition ${
          isOpen
            ? 'glass-surface glass-surface--pill glass-surface--interactive'
            : 'hover:bg-white/12'
        }`}
      >
        <div className="flex items-center gap-1.5 [text-shadow:var(--text-shadow-subtle)]">
          <WeatherGlyph
            kind={weatherInfo.icon}
            className="h-[21px] w-[21px] stroke-[1.6] text-white/95 drop-shadow-[0_1px_5px_rgba(0,0,0,0.32)]"
          />
          <span className="text-[23px] font-medium leading-none tracking-tight tabular-nums">
            {tempDisplay}
          </span>
        </div>
        <span className="mt-0.5 text-[11px] font-medium tracking-wide text-white/88 [text-shadow:var(--text-shadow-subtle)]">
          {location.name}
        </span>
      </button>

      {/* Portaled Liquid Glass Weather Pro Popover (100% out of document flow) */}
      {isOpen &&
        createPortal(
          <div
            ref={popoverRef}
            className="fixed z-40"
            style={{ top: anchorPos.top, right: anchorPos.right }}
          >
            <GlassSurface
              variant="panel"
              className="animate-glass-in flex w-[320px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[352px]"
              style={{ maxHeight: `calc(100vh - ${anchorPos.top + 16}px)` }}
            >
              {/* Header */}
              <div className="mb-3 flex shrink-0 items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-white/80" />
                    <span className="truncate">{location.name}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-white/68">
                    {[location.admin1, location.country].filter(Boolean).join(', ') || 'Open-Meteo'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void refreshWeather(true)}
                    aria-label="Refresh weather"
                    title="Refresh weather"
                    className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close weather panel"
                    title="Close"
                    className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Segmented Navigation */}
              <div className="glass-segmented mb-3.5 w-full shrink-0" role="tablist" aria-label="Weather views">
                {(
                  [
                    ['now', 'Now & 24h'],
                    ['forecast', '5-Day'],
                    ['city', 'Location'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={`glass-segmented__btn flex-1 cursor-pointer px-2.5 py-1 text-xs font-medium ${
                      tab === id ? 'glass-segmented__btn--active' : ''
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Body */}
              <div className="glass-scroll min-h-0 flex-1 overflow-y-auto pr-0.5">
                {tab === 'now' && (
                  <div className="space-y-3.5">
                    {/* Current conditions summary */}
                    <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                      <div className="flex items-center gap-3">
                        <WeatherGlyph kind={weatherInfo.icon} className="h-10 w-10 stroke-[1.5] text-white" />
                        <div>
                          <div className="text-3xl font-semibold leading-none tabular-nums text-white">
                            {tempDisplay}
                          </div>
                          <div className="mt-1 text-xs text-white/82">{weatherInfo.label}</div>
                          <div className="text-[11px] text-white/62">Feels like {feelsLikeDisplay}</div>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-right text-[11px] text-white/82">
                        <div className="flex items-center justify-end gap-1.5" title="Wind speed">
                          <Wind className="h-3.5 w-3.5 text-white/70" />
                          <span className="tabular-nums">
                            {weather ? `${Math.round(weather.windSpeedKmh)} km/h` : '--'}
                          </span>
                        </div>
                        <div className="flex items-center justify-end gap-1.5" title="Precipitation probability">
                          <Umbrella className="h-3.5 w-3.5 text-white/70" />
                          <span className="tabular-nums">{weather ? `${precipNow}%` : '--'}</span>
                        </div>
                        <div className="flex items-center justify-end gap-1.5" title="Relative humidity">
                          <Droplets className="h-3.5 w-3.5 text-white/70" />
                          <span className="tabular-nums">{weather ? `${weather.humidity}%` : '--'}</span>
                        </div>
                      </div>
                    </div>

                    {/* European AQI readout */}
                    <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                      <div>
                        <div className="text-[11px] font-medium uppercase tracking-wider text-white/65">
                          European AQI
                        </div>
                        {aqi && (aqi.pm25 !== undefined || aqi.pm10 !== undefined) && (
                          <div className="mt-0.5 text-[10px] text-white/62 tabular-nums">
                            {aqi.pm25 !== undefined ? `PM2.5 ${aqi.pm25}` : ''}
                            {aqi.pm25 !== undefined && aqi.pm10 !== undefined ? ' · ' : ''}
                            {aqi.pm10 !== undefined ? `PM10 ${aqi.pm10}` : ''} µg/m³
                          </div>
                        )}
                      </div>
                      {aqi && aqiInfo ? (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium tabular-nums ${aqiInfo.pillClass}`}
                        >
                          <span className={`h-2 w-2 rounded-full ${aqiInfo.dotClass}`} />
                          {aqi.europeanAqi} · {aqiInfo.label}
                        </span>
                      ) : (
                        <span className="text-xs text-white/55">Unavailable</span>
                      )}
                    </div>

                    {/* Next 24h hourly strip */}
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-white/65">
                          Next 24 Hours
                        </span>
                        <span className="text-[10px] text-white/55">Scroll →</span>
                      </div>
                      {hourly.length > 0 ? (
                        <div className="glass-scroll flex gap-1 overflow-x-auto pb-1.5">
                          {hourly.map((pt, idx) => {
                            const info = describeWmoCode(pt.weatherCode, pt.isDay);
                            return (
                              <div
                                key={pt.time}
                                title={`${info.label} · Wind ${pt.windSpeedKmh} km/h · Precip ${pt.precipitationProbability}%`}
                                className="flex w-[50px] shrink-0 flex-col items-center gap-1 rounded-xl py-2 transition hover:bg-white/[0.11]"
                              >
                                <span className="text-[10px] font-medium text-white/74 tabular-nums">
                                  {formatHourLabel(pt.time, clockFormat, idx === 0)}
                                </span>
                                <WeatherGlyph kind={info.icon} className="h-4 w-4 stroke-[1.7] text-white/95" />
                                <span className="text-xs font-semibold tabular-nums text-white">
                                  {formatTemperature(pt.temperatureC, unit)}
                                </span>
                                <span className="text-[10px] tabular-nums text-sky-200/85">
                                  {pt.precipitationProbability > 0
                                    ? `${pt.precipitationProbability}%`
                                    : '·'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="py-3 text-center text-xs text-white/65">
                          Click refresh to load 24-hour forecast.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {tab === 'forecast' && (
                  <div>
                    {daily.length > 0 ? (
                      <ul>
                        {daily.map((day, idx) => {
                          const info = describeWmoCode(day.weatherCode, true);
                          const rawWidthPct = ((day.tempMaxC - day.tempMinC) / weekSpan) * 100;
                          const widthPct = Math.max(10, Math.min(100, rawWidthPct));
                          const leftPct = Math.max(
                            0,
                            Math.min(100 - widthPct, ((day.tempMinC - weekMin) / weekSpan) * 100)
                          );

                          return (
                            <li
                              key={day.date}
                              title={`${info.label} · Max wind ${day.windSpeedMaxKmh} km/h · Precip ${day.precipitationProbabilityMax}%`}
                              className="glass-list-row flex items-center gap-2.5 rounded-lg px-2 py-2.5 text-xs"
                            >
                              <span className="w-11 shrink-0 font-medium text-white/92">
                                {formatDayLabel(day.date, idx)}
                              </span>
                              <WeatherGlyph
                                kind={info.icon}
                                className="h-4 w-4 shrink-0 stroke-[1.7] text-white/90"
                              />
                              <span className="flex w-10 shrink-0 items-center gap-0.5 text-[10px] tabular-nums text-sky-200/85">
                                <Umbrella className="h-2.5 w-2.5 opacity-80" />
                                {day.precipitationProbabilityMax}%
                              </span>

                              {/* Min / range bar / Max */}
                              <span className="w-7 shrink-0 text-right text-[11px] tabular-nums text-white/68">
                                {formatTemperature(day.tempMinC, unit)}
                              </span>
                              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/14">
                                <div
                                  className="absolute inset-y-0 rounded-full bg-gradient-to-r from-sky-300/85 to-amber-200/95"
                                  style={{
                                    left: `${leftPct}%`,
                                    width: `${widthPct}%`,
                                  }}
                                />
                              </div>
                              <span className="w-7 shrink-0 text-right text-[11px] font-semibold tabular-nums text-white">
                                {formatTemperature(day.tempMaxC, unit)}
                              </span>
                              <span className="w-11 shrink-0 text-right text-[10px] tabular-nums text-white/62">
                                {day.windSpeedMaxKmh} km/h
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="py-6 text-center text-xs text-white/68">
                        Click refresh to load the 5-day forecast.
                      </p>
                    )}
                  </div>
                )}

                {tab === 'city' && (
                  <div className="space-y-3.5">
                    {/* Temperature unit */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-white/85">Temperature unit</span>
                      <div className="glass-segmented" role="group" aria-label="Temperature unit">
                        <button
                          type="button"
                          aria-pressed={unit === 'C'}
                          onClick={() => void updateSettings({ temperatureUnit: 'C' })}
                          className={`glass-segmented__btn cursor-pointer px-3 py-1 text-xs font-medium ${
                            unit === 'C' ? 'glass-segmented__btn--active' : ''
                          }`}
                        >
                          °C
                        </button>
                        <button
                          type="button"
                          aria-pressed={unit === 'F'}
                          onClick={() => void updateSettings({ temperatureUnit: 'F' })}
                          className={`glass-segmented__btn cursor-pointer px-3 py-1 text-xs font-medium ${
                            unit === 'F' ? 'glass-segmented__btn--active' : ''
                          }`}
                        >
                          °F
                        </button>
                      </div>
                    </div>

                    {/* Manual city search via Open-Meteo Geocoding */}
                    <div className="border-t border-white/[0.08] pt-3">
                      <label
                        htmlFor="weather-city-search"
                        className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-white/70"
                      >
                        Change City
                      </label>
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-white/65" />
                        <input
                          id="weather-city-search"
                          type="text"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Search city (e.g. Kraków, London)..."
                          className="glass-field w-full rounded-xl py-1.5 pr-3 pl-8 text-xs text-white"
                        />
                      </div>

                      {isSearching && (
                        <p className="mt-2 text-[11px] text-white/68">Searching Open-Meteo...</p>
                      )}
                      {searchError && <p className="mt-2 text-[11px] text-red-200">{searchError}</p>}

                      {results.length > 0 && (
                        <ul className="glass-scroll mt-2 max-h-44 overflow-y-auto">
                          {results.map((item) => (
                            <li key={`${item.latitude}-${item.longitude}`} className="glass-list-row rounded-lg">
                              <button
                                type="button"
                                onClick={() => void handleSelectCity(item)}
                                className="flex w-full cursor-pointer items-center justify-between px-2.5 py-2 text-left text-xs text-white/95"
                              >
                                <span className="truncate font-medium">{item.name}</span>
                                <span className="ml-2 shrink-0 text-[10px] text-white/65">
                                  {[item.admin1, item.country].filter(Boolean).join(', ')}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </GlassSurface>
          </div>,
          document.body
        )}
    </div>
  );
}
