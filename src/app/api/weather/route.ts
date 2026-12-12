import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody, localizedErrorMessage } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { connectionJson } from "@/lib/connection-http";
import { HttpError, httpRequest } from "@/lib/http";
import {
  conditionFromHa,
  conditionFromWmo,
  type WeatherDay,
  type WeatherHour,
  type WeatherNow,
} from "@/lib/weather";

/**
 * GET /api/weather — the current weather and a short forecast.
 *
 * Two sources:
 *   · openmeteo      — `?lat=<n>&lon=<n>&place=<name>`, the free Open-Meteo API (no key);
 *   · homeassistant  — `?connectionId=<id>&entityId=weather.<x>`, a `weather.*` entity of a
 *                      connection (the long-lived token stays on the server).
 */

const HA_PROVIDER_ID = "homeassistant";
const OPEN_METEO = "https://api.open-meteo.com/v1/forecast";
/** How many days the widget may show, this one included. */
const FORECAST_DAYS = 7;
/** How many hours of the hourly forecast the widget may show. */
const FORECAST_HOURS = 24;

function num(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

async function openMeteo(lat: number, lon: number, place: string): Promise<WeatherNow> {
  const url = new URL(OPEN_METEO);
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set(
    "current",
    "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m",
  );
  url.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min");
  url.searchParams.set("hourly", "temperature_2m,precipitation_probability,weather_code");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", String(FORECAST_DAYS));

  const res = await httpRequest(url.toString(), { timeoutMs: 10_000, maxBytes: 512 * 1024 });
  if (res.status >= 400)
    throw new HttpError(502, `Open-Meteo: HTTP ${res.status}`, "upstreamStatus", {
      source: "Open-Meteo",
      status: res.status,
    });

  const data = JSON.parse(res.text) as {
    current?: Record<string, unknown>;
    daily?: {
      time?: string[];
      weather_code?: number[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
    };
    hourly?: {
      time?: string[];
      temperature_2m?: number[];
      precipitation_probability?: number[];
      weather_code?: number[];
    };
  };
  const current = data.current ?? {};
  const daily = data.daily ?? {};
  const forecast: WeatherDay[] = (daily.time ?? []).map((date, index) => ({
    date,
    min: num(daily.temperature_2m_min?.[index]),
    max: num(daily.temperature_2m_max?.[index]),
    condition: conditionFromWmo(Number(daily.weather_code?.[index] ?? -1)),
  }));

  // The next 24 hours from the current one: the hourly arrays start at midnight, so skip ahead.
  const hourlyTimes = data.hourly?.time ?? [];
  const nowText = typeof current.time === "string" ? current.time : "";
  const firstHour = Math.max(
    0,
    hourlyTimes.findIndex((time) => time >= nowText.slice(0, 13)),
  );
  const hourly: WeatherHour[] = hourlyTimes
    .slice(firstHour, firstHour + FORECAST_HOURS)
    .map((time, i) => ({
      time,
      temperature: num(data.hourly?.temperature_2m?.[firstHour + i]),
      condition: conditionFromWmo(Number(data.hourly?.weather_code?.[firstHour + i] ?? -1)),
      precipProbability: num(data.hourly?.precipitation_probability?.[firstHour + i]),
    }));

  return {
    source: "openmeteo",
    place: place || null,
    temperature: num(current.temperature_2m),
    apparent: num(current.apparent_temperature),
    condition: conditionFromWmo(Number(current.weather_code ?? -1)),
    text: null,
    humidity: num(current.relative_humidity_2m),
    wind: num(current.wind_speed_10m),
    precipitation: num(current.precipitation),
    updatedAt: typeof current.time === "string" ? current.time : null,
    forecast,
    hourly,
  };
}

interface HaWeatherState {
  state?: string;
  last_updated?: string;
  attributes?: Record<string, unknown>;
}

type ConnectionRow = typeof integrationConnection.$inferSelect;

async function homeAssistant(conn: ConnectionRow, entityId: string): Promise<WeatherNow> {
  const state = await connectionJson<HaWeatherState>(
    conn,
    `/api/states/${entityId}`,
    "GET",
    256 * 1024,
  );
  const attributes = state.attributes ?? {};
  const temperature = (value: unknown) => {
    const n = num(value);
    if (n === null) return null;
    const unit = String(attributes.temperature_unit ?? "°C");
    return unit === "°F" ? ((n - 32) * 5) / 9 : unit === "K" ? n - 273.15 : n;
  };
  const wind = num(attributes.wind_speed);
  const windUnit = String(attributes.wind_speed_unit ?? "km/h");
  const windFactors: Record<string, number> = {
    "m/s": 3.6,
    mph: 1.609344,
    kn: 1.852,
    knots: 1.852,
    "ft/s": 1.09728,
  };
  const entityState = typeof state.state === "string" ? state.state : "unknown";

  // The forecast is a service call; an older Home Assistant does not have it, and the current
  // weather is still worth showing, so a failure here is not an error.
  let forecast: WeatherDay[] = [];
  try {
    const answer = await connectionJson<{
      service_response?: Record<string, { forecast?: Array<Record<string, unknown>> }>;
    }>(
      conn,
      "/api/services/weather/get_forecasts?return_response",
      "POST",
      512 * 1024,
      JSON.stringify({ type: "daily", entity_id: entityId }),
    );
    const days = answer?.service_response?.[entityId]?.forecast ?? [];
    forecast = days.slice(0, FORECAST_DAYS).map((day) => ({
      date: String(day.datetime ?? "").slice(0, 10),
      min: temperature(day.templow),
      max: temperature(day.temperature),
      condition: conditionFromHa(String(day.condition ?? "")),
    }));
  } catch {
    forecast = [];
  }

  // The hourly forecast is a service call too; older integrations may not offer it.
  let hourly: WeatherHour[] = [];
  try {
    const answer = await connectionJson<{
      service_response?: Record<string, { forecast?: Array<Record<string, unknown>> }>;
    }>(
      conn,
      "/api/services/weather/get_forecasts?return_response",
      "POST",
      512 * 1024,
      JSON.stringify({ type: "hourly", entity_id: entityId }),
    );
    const hours = answer?.service_response?.[entityId]?.forecast ?? [];
    hourly = hours.slice(0, FORECAST_HOURS).map((hour) => ({
      time: String(hour.datetime ?? ""),
      temperature: temperature(hour.temperature),
      condition: conditionFromHa(String(hour.condition ?? "")),
      precipProbability: num(hour.precipitation_probability),
    }));
  } catch {
    hourly = [];
  }

  return {
    source: "homeassistant",
    place: typeof attributes.friendly_name === "string" ? attributes.friendly_name : null,
    temperature: temperature(attributes.temperature),
    apparent: temperature(attributes.apparent_temperature),
    condition: conditionFromHa(entityState),
    text: entityState,
    humidity: num(attributes.humidity),
    wind: wind === null ? null : wind * (windFactors[windUnit] ?? 1),
    precipitation: num(attributes.precipitation),
    updatedAt: typeof state.last_updated === "string" ? state.last_updated : null,
    forecast,
    hourly,
  };
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const url = new URL(request.url);
  const source = url.searchParams.get("source") ?? "openmeteo";

  try {
    if (source === "homeassistant") {
      const connectionId = url.searchParams.get("connectionId") ?? "";
      const entityId = url.searchParams.get("entityId") ?? "";
      if (!connectionId || !entityId) {
        return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
      }
      const [conn] = await db
        .select()
        .from(integrationConnection)
        .where(
          and(
            eq(integrationConnection.id, connectionId),
            eq(integrationConnection.userId, session.user.id),
          ),
        )
        .limit(1);
      if (!conn || conn.providerId !== HA_PROVIDER_ID) {
        return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
      }
      return NextResponse.json(await homeAssistant(conn, entityId));
    }

    const lat = num(url.searchParams.get("lat"));
    const lon = num(url.searchParams.get("lon"));
    if (lat === null || lon === null) {
      return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
    }
    const place = url.searchParams.get("place") ?? "";
    return NextResponse.json(await openMeteo(lat, lon, place));
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json(
        { error: "UNAVAILABLE", message: await localizedErrorMessage(err) },
        { status: 502 },
      );
    }
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
