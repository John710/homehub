import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { HttpError, httpRequest } from "@/lib/http";

/**
 * GET /api/weather/geocode?q=<city> — a city search for the weather widget's editor.
 *
 * Open-Meteo's geocoding API turns a name into coordinates, which is what the widget stores: the
 * owner types "Moscow", picks the right row, and the config gets the latitude and longitude.
 */

const GEOCODE = "https://geocoding-api.open-meteo.com/v1/search";

interface RawPlace {
  name?: string;
  admin1?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const params = new URL(request.url).searchParams;
  const query = (params.get("q") ?? "").trim();
  if (query.length < 2) return NextResponse.json({ places: [] });
  // Names come back in the panel's language when the editor asks for it (Russian by default,
  // as before); the search itself matches the query in any language Open-Meteo knows.
  const language = params.get("lang") === "en" ? "en" : "ru";

  try {
    const url = new URL(GEOCODE);
    url.searchParams.set("name", query);
    url.searchParams.set("count", "8");
    url.searchParams.set("language", language);
    url.searchParams.set("format", "json");

    const res = await httpRequest(url.toString(), { timeoutMs: 8000, maxBytes: 256 * 1024 });
    if (res.status >= 400) throw new HttpError(502, `Geocoding: HTTP ${res.status}`);

    const data = JSON.parse(res.text) as { results?: RawPlace[] };
    const places = (data.results ?? []).map((place) => ({
      name: place.name ?? "",
      region: place.admin1 ?? "",
      country: place.country ?? "",
      lat: place.latitude ?? 0,
      lon: place.longitude ?? 0,
      timezone: place.timezone ?? "",
    }));
    return NextResponse.json({ places });
  } catch {
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
