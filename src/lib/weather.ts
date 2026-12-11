/**
 * HomeHub — the shapes of the "Weather" widget and the mapping of the codes the sources use.
 *
 * Two sources: Open-Meteo (free, no key, by coordinates) and Home Assistant (a `weather.*` entity of
 * a connection). Both are normalized here, so the widget draws one picture whatever the source.
 */

export type WeatherCondition =
  | "clear"
  | "partly"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "thunder"
  | "wind"
  | "unknown";

export type WeatherSource = "openmeteo" | "homeassistant";

/** One hour of the hourly forecast (the next 24 hours, when the source offers it). */
export interface WeatherHour {
  /** "YYYY-MM-DDTHH:00" in the place's time. */
  time: string;
  temperature: number | null;
  condition: WeatherCondition;
  /** Chance of precipitation, %; null when the source does not say. */
  precipProbability: number | null;
}

/** One day of the forecast. */
export interface WeatherDay {
  /** "YYYY-MM-DD". */
  date: string;
  min: number | null;
  max: number | null;
  condition: WeatherCondition;
}

/** The current weather, whatever the source. */
export interface WeatherNow {
  source: WeatherSource;
  /** The place, when the source knows it (a searched city, or the entity's name). */
  place: string | null;
  temperature: number | null;
  apparent: number | null;
  condition: WeatherCondition;
  /** What the source itself calls the weather (Home Assistant gives a text). */
  text: string | null;
  humidity: number | null;
  wind: number | null;
  precipitation: number | null;
  /** When the reading was taken ("ISO"), when the source says it. */
  updatedAt: string | null;
  forecast: WeatherDay[];
  /** The next hours, when the source offers an hourly forecast. */
  hourly?: WeatherHour[];
}

/** The WMO weather codes Open-Meteo uses. */
export function conditionFromWmo(code: number): WeatherCondition {
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunder";
  return "unknown";
}

/** The conditions Home Assistant reports. */
export function conditionFromHa(state: string): WeatherCondition {
  switch (state) {
    case "sunny":
    case "clear-night":
      return "clear";
    case "partlycloudy":
      return "partly";
    case "cloudy":
      return "cloudy";
    case "fog":
      return "fog";
    case "rainy":
    case "pouring":
      return "rain";
    case "snowy":
    case "snowy-rainy":
    case "hail":
      return "snow";
    case "lightning":
    case "lightning-rainy":
      return "thunder";
    case "windy":
    case "windy-variant":
      return "wind";
    default:
      return "unknown";
  }
}

/** The Open-Meteo conditions, in the same words the widget translates. */
export const WEATHER_CONDITION_KEYS: Record<WeatherCondition, string> = {
  clear: "weather.clear",
  partly: "weather.partly",
  cloudy: "weather.cloudy",
  fog: "weather.fog",
  drizzle: "weather.drizzle",
  rain: "weather.rain",
  snow: "weather.snow",
  thunder: "weather.thunder",
  wind: "weather.wind",
  unknown: "weather.unknown",
};
