import type {
  AirQualityData,
  DailyWeatherPoint,
  HourlyWeatherPoint,
  WeatherData,
  WeatherLocation,
} from '../types';

export type WeatherIconKind =
  | 'clear-day'
  | 'clear-night'
  | 'partly-cloudy-day'
  | 'partly-cloudy-night'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'thunder';

export interface WeatherCodeInfo {
  label: string;
  icon: WeatherIconKind;
}

export function describeWmoCode(code: number, isDay: boolean): WeatherCodeInfo {
  if (code === 0) {
    return { label: 'Clear', icon: isDay ? 'clear-day' : 'clear-night' };
  }
  if (code === 1 || code === 2) {
    return {
      label: code === 1 ? 'Mostly clear' : 'Partly cloudy',
      icon: isDay ? 'partly-cloudy-day' : 'partly-cloudy-night',
    };
  }
  if (code === 3) {
    return { label: 'Overcast', icon: 'cloudy' };
  }
  if (code === 45 || code === 48) {
    return { label: 'Fog', icon: 'fog' };
  }
  if (code >= 51 && code <= 57) {
    return { label: 'Drizzle', icon: 'drizzle' };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: 'Rain', icon: 'rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { label: 'Snow', icon: 'snow' };
  }
  if (code >= 95) {
    return { label: 'Thunderstorm', icon: 'thunder' };
  }
  return { label: 'Cloudy', icon: 'cloudy' };
}

export interface AqiDescription {
  label: string;
  dotClass: string;
  pillClass: string;
}

/** European Environment Agency (EEA) Air Quality Index scale */
export function describeEuropeanAqi(aqi: number): AqiDescription {
  if (aqi <= 20) {
    return {
      label: 'Good',
      dotClass: 'bg-emerald-400',
      pillClass: 'bg-emerald-500/20 text-emerald-100',
    };
  }
  if (aqi <= 40) {
    return {
      label: 'Fair',
      dotClass: 'bg-teal-300',
      pillClass: 'bg-teal-500/20 text-teal-100',
    };
  }
  if (aqi <= 60) {
    return {
      label: 'Moderate',
      dotClass: 'bg-amber-300',
      pillClass: 'bg-amber-500/20 text-amber-100',
    };
  }
  if (aqi <= 80) {
    return {
      label: 'Poor',
      dotClass: 'bg-orange-400',
      pillClass: 'bg-orange-500/22 text-orange-100',
    };
  }
  if (aqi <= 100) {
    return {
      label: 'Very Poor',
      dotClass: 'bg-red-400',
      pillClass: 'bg-red-500/22 text-red-100',
    };
  }
  return {
    label: 'Extremely Poor',
    dotClass: 'bg-fuchsia-400',
    pillClass: 'bg-fuchsia-500/22 text-fuchsia-100',
  };
}

interface OpenMeteoForecastResponse {
  current?: {
    time?: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    is_day: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    weather_code: number[];
    is_day: number[];
    precipitation_probability: number[];
    wind_speed_10m: number[];
  };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    wind_speed_10m_max: number[];
  };
}

interface OpenMeteoAirQualityResponse {
  current?: {
    european_aqi?: number;
    pm2_5?: number;
    pm10?: number;
  };
}

async function fetchOpenMeteoAirQuality(location: WeatherLocation): Promise<AirQualityData | null> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: 'european_aqi,pm2_5,pm10',
    timezone: 'auto',
  });

  const signal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(8000)
      : undefined;

  const res = await fetch(
    `https://air-quality-api.open-meteo.com/v1/air-quality?${params.toString()}`,
    { cache: 'no-store', signal }
  );
  if (!res.ok) return null;

  const json = (await res.json()) as OpenMeteoAirQualityResponse;
  const aqi = json.current?.european_aqi;
  if (typeof aqi !== 'number' || !Number.isFinite(aqi)) return null;

  return {
    europeanAqi: Math.round(aqi),
    pm25:
      typeof json.current?.pm2_5 === 'number' && Number.isFinite(json.current.pm2_5)
        ? Number(json.current.pm2_5.toFixed(1))
        : undefined,
    pm10:
      typeof json.current?.pm10 === 'number' && Number.isFinite(json.current.pm10)
        ? Number(json.current.pm10.toFixed(1))
        : undefined,
  };
}

export function extractNext24HourlyPoints(
  hourly: OpenMeteoForecastResponse['hourly'],
  currentTime?: string
): HourlyWeatherPoint[] {
  if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) return [];

  // Open-Meteo current.time is local ISO e.g. "2026-12-09T14:15", hourly.time is "2026-12-09T14:00"
  const currentHourPrefix = currentTime ? currentTime.slice(0, 13) : '';
  let startIdx = currentHourPrefix
    ? hourly.time.findIndex((t) => t.slice(0, 13) >= currentHourPrefix)
    : 0;
  if (startIdx < 0) startIdx = 0;

  const endIdx = Math.min(hourly.time.length, startIdx + 24);
  const points: HourlyWeatherPoint[] = [];

  for (let i = startIdx; i < endIdx; i++) {
    points.push({
      time: hourly.time[i],
      temperatureC: hourly.temperature_2m?.[i] ?? 0,
      weatherCode: hourly.weather_code?.[i] ?? 0,
      isDay: (hourly.is_day?.[i] ?? 1) === 1,
      precipitationProbability: Math.round(hourly.precipitation_probability?.[i] ?? 0),
      windSpeedKmh: Math.round(hourly.wind_speed_10m?.[i] ?? 0),
    });
  }

  return points;
}

export function extractDailyPoints(
  daily: OpenMeteoForecastResponse['daily'],
  maxDays = 5
): DailyWeatherPoint[] {
  if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) return [];
  const count = Math.min(maxDays, daily.time.length);
  const points: DailyWeatherPoint[] = [];

  for (let i = 0; i < count; i++) {
    points.push({
      date: daily.time[i],
      weatherCode: daily.weather_code?.[i] ?? 0,
      tempMaxC: daily.temperature_2m_max?.[i] ?? 0,
      tempMinC: daily.temperature_2m_min?.[i] ?? 0,
      precipitationProbabilityMax: Math.round(daily.precipitation_probability_max?.[i] ?? 0),
      windSpeedMaxKmh: Math.round(daily.wind_speed_10m_max?.[i] ?? 0),
    });
  }

  return points;
}

export async function fetchOpenMeteoWeather(location: WeatherLocation): Promise<WeatherData> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current:
      'temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m',
    hourly: 'temperature_2m,weather_code,is_day,precipitation_probability,wind_speed_10m',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
    forecast_days: '6',
    timezone: 'auto',
  });

  const [forecastRes, aqiResult] = await Promise.allSettled([
    fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
      cache: 'no-store',
    }),
    fetchOpenMeteoAirQuality(location),
  ]);

  if (forecastRes.status === 'rejected') {
    throw forecastRes.reason;
  }
  const res = forecastRes.value;
  if (!res.ok) {
    throw new Error(`Open-Meteo forecast error: HTTP ${res.status}`);
  }

  const json = (await res.json()) as OpenMeteoForecastResponse;
  if (!json.current) {
    throw new Error('Open-Meteo response missing current weather payload');
  }

  const hourly = extractNext24HourlyPoints(json.hourly, json.current.time);
  const daily = extractDailyPoints(json.daily, 5);
  const airQuality = aqiResult.status === 'fulfilled' ? aqiResult.value : null;

  return {
    temperatureC: json.current.temperature_2m,
    apparentTemperatureC: json.current.apparent_temperature,
    weatherCode: json.current.weather_code,
    isDay: json.current.is_day === 1,
    windSpeedKmh: json.current.wind_speed_10m,
    humidity: json.current.relative_humidity_2m,
    precipitationProbability: hourly[0]?.precipitationProbability ?? daily[0]?.precipitationProbabilityMax ?? 0,
    hourly,
    daily,
    airQuality,
    fetchedAt: Date.now(),
    locationName: location.name,
  };
}

interface OpenMeteoGeocodingResponse {
  results?: Array<{
    name: string;
    admin1?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }>;
}

export async function searchOpenMeteoLocations(
  query: string,
  signal?: AbortSignal
): Promise<WeatherLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    name: trimmed,
    count: '6',
    language: 'en',
    format: 'json',
  });

  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Open-Meteo geocoding error: HTTP ${res.status}`);
  }

  const json = (await res.json()) as OpenMeteoGeocodingResponse;
  return (json.results ?? []).map((r) => ({
    name: r.name,
    admin1: r.admin1,
    country: r.country,
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}

export function formatTemperature(tempC: number, unit: 'C' | 'F'): string {
  const value = unit === 'F' ? (tempC * 9) / 5 + 32 : tempC;
  return `${Math.round(value)}°`;
}

export function formatHourLabel(isoLocal: string, clockFormat: '24h' | '12h', isFirst: boolean): string {
  if (isFirst) return 'Now';
  const hourStr = isoLocal.slice(11, 13);
  const hour = Number.parseInt(hourStr, 10);
  if (!Number.isFinite(hour)) return isoLocal.slice(11, 16);
  if (clockFormat === '12h') {
    const suffix = hour >= 12 ? 'PM' : 'AM';
    const h12 = hour % 12 || 12;
    return `${h12}${suffix}`;
  }
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatDayLabel(isoDate: string, index: number): string {
  if (index === 0) return 'Today';
  const parts = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString('en-US', { weekday: 'short' });
}
