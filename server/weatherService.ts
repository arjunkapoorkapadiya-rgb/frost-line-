import type { NwsLiveAlert, ProvenanceStatus, WeatherSnapshot } from '../src/utils/frostguardLogic.ts';
import { calculateWindChillF } from '../src/utils/winterPhysics.ts';
import { logStructured } from './security.ts';

interface CachedEntry<T> {
  value: T;
  fetchedAtMs: number;
}

const WEATHER_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh
const WEATHER_MAX_STALE_MS = 30 * 60 * 1000; // 30 minutes stale fallback
const NWS_TTL_MS = 3 * 60 * 1000; // 3 minutes fresh

const weatherCache = new Map<string, CachedEntry<WeatherSnapshot>>();
const nwsCache = new Map<
  string,
  CachedEntry<{
    alerts: NwsLiveAlert[];
    source: string;
    provenance: ProvenanceStatus;
    fetchedAt: string;
    isLiveNwsApi: boolean;
    activeAlertCount: number;
  }>
>();

function cacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

function interpretWmoCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code >= 1 && code <= 3) return 'Partly Cloudy / Overcast';
  if (code === 45 || code === 48) return 'Freezing Fog';
  if (code >= 51 && code <= 57) return 'Freezing Drizzle';
  if (code >= 61 && code <= 67) return 'Freezing Rain / Sleet';
  if (code >= 71 && code <= 77) return 'Active Snowfall / Ice Grains';
  if (code >= 85 && code <= 86) return 'Heavy Snow Showers';
  return 'Winter Storm Conditions';
}

export async function fetchVerifiedWeather(
  lat: number,
  lng: number,
  locationLabel: string
): Promise<{ ok: boolean; statusCode: number; snapshot: WeatherSnapshot }> {
  const key = cacheKey(lat, lng);
  const now = Date.now();
  const cached = weatherCache.get(key);
  if (cached && now - cached.fetchedAtMs <= WEATHER_TTL_MS) {
    const ageSec = Math.round((now - cached.fetchedAtMs) / 1000);
    return {
      ok: true,
      statusCode: 200,
      snapshot: {
        ...cached.value,
        locationLabel,
        dataAgeSeconds: ageSec,
        provenance: 'LIVE',
      },
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(
      lng
    )}&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,snowfall,weather_code&hourly=temperature_2m,wind_speed_10m,precipitation_probability&temperature_unit=fahrenheit&wind_speed_unit=mph&forecast_days=1`;

    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        wind_speed_10m?: number;
        wind_gusts_10m?: number;
        snowfall?: number;
        weather_code?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        wind_speed_10m?: number[];
        precipitation_probability?: number[];
      };
    };

    const tempF = Number(data.current?.temperature_2m);
    const windMph = Number(data.current?.wind_speed_10m);
    if (!Number.isFinite(tempF) || !Number.isFinite(windMph)) {
      throw new Error('Malformed Open-Meteo response payload');
    }

    const apparentF = Number.isFinite(Number(data.current?.apparent_temperature))
      ? Number(data.current?.apparent_temperature)
      : calculateWindChillF(tempF, Math.max(0, windMph));
    const gustsMph = Number.isFinite(Number(data.current?.wind_gusts_10m))
      ? Number(data.current?.wind_gusts_10m)
      : Math.max(0, windMph);
    const snowfallCm = Number.isFinite(Number(data.current?.snowfall))
      ? Number(data.current?.snowfall)
      : 0;
    const weatherCode = Number.isFinite(Number(data.current?.weather_code))
      ? Number(data.current?.weather_code)
      : 0;

    const times = data.hourly?.time || [];
    const temps = data.hourly?.temperature_2m || [];
    const winds = data.hourly?.wind_speed_10m || [];
    const probs = data.hourly?.precipitation_probability || [];

    const hourlyForecast = times.slice(0, 8).map((iso, idx) => ({
      timeLabel: typeof iso === 'string' && iso.includes('T') ? iso.split('T')[1] : `+${idx}h`,
      tempF: Math.round((temps[idx] ?? tempF) * 10) / 10,
      windMph: Math.round((winds[idx] ?? windMph) * 10) / 10,
      snowChancePct: Math.round(probs[idx] ?? 0),
    }));

    const windChillF = calculateWindChillF(tempF, Math.max(0, windMph));
    let winterWarning = 'No extreme cold threshold exceeded in current Open-Meteo observation.';
    if (windChillF <= -25) {
      winterWarning =
        'Extreme Wind Chill Observed (<= -25°F) — Frostbite possible in ~10 minutes on exposed skin.';
    } else if (snowfallCm > 0.5 || tempF <= 20) {
      winterWarning =
        'Sub-Freezing / Winter Precipitation Observed — Black ice and drifting snow risk.';
    } else if (tempF <= 32) {
      winterWarning = 'Freezing Surface Conditions (<= 32°F) — Monitor bridges and overpasses for ice.';
    }

    const fetchedAt = new Date().toISOString();
    const snapshot: WeatherSnapshot = {
      locationLabel,
      lat,
      lng,
      isLiveApi: true,
      sourceLabel: 'Open-Meteo Live Weather API',
      provenance: 'LIVE',
      dataAgeSeconds: 0,
      temperatureC: Math.round((((tempF - 32) * 5) / 9) * 10) / 10,
      temperatureF: Math.round(tempF * 10) / 10,
      apparentTemperatureF: Math.round(apparentF * 10) / 10,
      windSpeedMph: Math.round(Math.max(0, windMph) * 10) / 10,
      windGustsMph: Math.round(Math.max(0, gustsMph) * 10) / 10,
      snowfallCm: Math.round(Math.max(0, snowfallCm) * 10) / 10,
      conditionText: interpretWmoCode(weatherCode),
      winterWarning,
      fetchedAt,
      hourlyForecast,
    };

    weatherCache.set(key, { value: snapshot, fetchedAtMs: now });
    return { ok: true, statusCode: 200, snapshot };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Weather provider unreachable';
    logStructured('WARN', 'weather_provider_error', { lat, lng, reason });

    // If we have a recent cached observation (< 30 min), return it explicitly labeled STALE
    if (cached && now - cached.fetchedAtMs <= WEATHER_MAX_STALE_MS) {
      const ageSec = Math.round((now - cached.fetchedAtMs) / 1000);
      return {
        ok: true,
        statusCode: 200,
        snapshot: {
          ...cached.value,
          locationLabel,
          isLiveApi: false,
          sourceLabel: 'Open-Meteo Cached Observation (STALE)',
          provenance: 'STALE',
          dataAgeSeconds: ageSec,
          unavailableReason: `Live refresh failed (${reason}); displaying cached observation from ${ageSec}s ago.`,
        },
      };
    }

    // Never invent fake live weather — return honest UNAVAILABLE state
    return {
      ok: false,
      statusCode: 503,
      snapshot: {
        locationLabel,
        lat,
        lng,
        isLiveApi: false,
        sourceLabel: 'Open-Meteo Weather Feed Unavailable',
        provenance: 'UNAVAILABLE',
        dataAgeSeconds: undefined,
        unavailableReason: `Unable to reach Open-Meteo API (${reason}). No synthetic weather substituted.`,
        temperatureC: Number.NaN,
        temperatureF: Number.NaN,
        apparentTemperatureF: Number.NaN,
        windSpeedMph: Number.NaN,
        windGustsMph: Number.NaN,
        snowfallCm: Number.NaN,
        conditionText: 'Weather Telemetry Unavailable',
        winterWarning:
          'Live weather telemetry is temporarily unavailable. Check local official weather broadcasts.',
        fetchedAt: new Date().toISOString(),
        hourlyForecast: [],
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchVerifiedNwsAlerts(lat: number, lng: number): Promise<{
  ok: boolean;
  statusCode: number;
  alerts: NwsLiveAlert[];
  source: string;
  provenance: ProvenanceStatus;
  fetchedAt: string;
  dataAgeSeconds: number;
  isLiveNwsApi: boolean;
  activeAlertCount: number;
  unavailableReason?: string;
}> {
  const key = cacheKey(lat, lng);
  const now = Date.now();
  const cached = nwsCache.get(key);
  if (cached && now - cached.fetchedAtMs <= NWS_TTL_MS) {
    return {
      ok: true,
      statusCode: 200,
      ...cached.value,
      dataAgeSeconds: Math.round((now - cached.fetchedAtMs) / 1000),
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(
      `https://api.weather.gov/alerts/active?point=${encodeURIComponent(
        lat.toFixed(4)
      )},${encodeURIComponent(lng.toFixed(4))}`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Frostline-Winter-Resilience/2.0 (contact@frostline.org)',
          Accept: 'application/geo+json',
        },
      }
    );

    if (!res.ok) {
      throw new Error(`NWS API HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      features?: Array<{
        id?: string;
        properties?: {
          id?: string;
          event?: string;
          headline?: string;
          severity?: string;
          areaDesc?: string;
          effective?: string;
          expires?: string;
          '@id'?: string;
        };
      }>;
    };

    const seenIds = new Set<string>();
    const liveAlerts: NwsLiveAlert[] = [];
    for (const f of data.features || []) {
      const p = f.properties;
      if (!p) continue;
      const alertId = String(p.id || f.id || `NWS-${liveAlerts.length + 1}`);
      if (seenIds.has(alertId)) continue;
      seenIds.add(alertId);
      liveAlerts.push({
        id: alertId,
        event: p.event || 'Weather Alert',
        headline: p.headline || p.event || 'Official NWS Weather Bulletin',
        severity: p.severity || 'Unknown',
        areaDesc: p.areaDesc || 'Selected Coordinates',
        effective: p.effective || new Date().toISOString(),
        expires: p.expires,
        sourceUrl: p['@id'] || f.id,
        isLiveNwsApi: true,
        provenance: 'LIVE',
      });
    }

    const fetchedAt = new Date().toISOString();
    // NEVER fabricate an artificial active warning when NWS returns 0 alerts!
    const payload = {
      alerts: liveAlerts,
      source:
        liveAlerts.length > 0
          ? 'NOAA / National Weather Service (api.weather.gov) — Active Alerts'
          : 'NOAA / National Weather Service (api.weather.gov) — 0 Active Alerts at Selected Coordinates',
      provenance: 'LIVE' as ProvenanceStatus,
      fetchedAt,
      isLiveNwsApi: true,
      activeAlertCount: liveAlerts.length,
    };

    nwsCache.set(key, { value: payload, fetchedAtMs: now });
    return {
      ok: true,
      statusCode: 200,
      ...payload,
      dataAgeSeconds: 0,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'NWS API unreachable';
    logStructured('WARN', 'nws_alerts_provider_error', { lat, lng, reason });

    if (cached) {
      const ageSec = Math.round((now - cached.fetchedAtMs) / 1000);
      return {
        ok: true,
        statusCode: 200,
        ...cached.value,
        provenance: 'STALE',
        source: `NOAA / NWS Cached Feed (STALE — ${ageSec}s old)`,
        dataAgeSeconds: ageSec,
        unavailableReason: `Live NWS query failed (${reason}); serving cached result.`,
      };
    }

    return {
      ok: false,
      statusCode: 503,
      alerts: [],
      source: 'NOAA / NWS Active Alerts Unavailable',
      provenance: 'UNAVAILABLE',
      fetchedAt: new Date().toISOString(),
      dataAgeSeconds: 0,
      isLiveNwsApi: false,
      activeAlertCount: 0,
      unavailableReason: `Unable to fetch official NWS alerts (${reason}). No synthetic warning substituted.`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function getLatestCachedWeatherSummary(): WeatherSnapshot | null {
  let latest: CachedEntry<WeatherSnapshot> | null = null;
  for (const entry of weatherCache.values()) {
    if (!latest || entry.fetchedAtMs > latest.fetchedAtMs) {
      latest = entry;
    }
  }
  return latest ? latest.value : null;
}
