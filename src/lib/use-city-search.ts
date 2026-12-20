"use client";

/** One cancellable geocoding state machine for the clock and weather editors. */
import { useCallback, useEffect, useRef, useState } from "react";

export interface CityPlace {
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  timezone?: string;
}

function normalizePlaces(value: unknown): CityPlace[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.name !== "string" ||
      !Number.isFinite(item.lat) ||
      !Number.isFinite(item.lon) ||
      item.lat < -90 ||
      item.lat > 90 ||
      item.lon < -180 ||
      item.lon > 180
    )
      return [];
    return [
      {
        name: item.name,
        region: typeof item.region === "string" ? item.region : "",
        country: typeof item.country === "string" ? item.country : "",
        lat: item.lat,
        lon: item.lon,
        ...(typeof item.timezone === "string" ? { timezone: item.timezone } : {}),
      },
    ];
  });
}

export function useCitySearch(initialLabel: string, locale: string, enabled = true) {
  const [query, updateQuery] = useState(initialLabel);
  const [chosen, setChosen] = useState(initialLabel);
  const [places, setPlaces] = useState<CityPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const generation = useRef(0);
  const setQuery = useCallback((value: string) => {
    generation.current++;
    updateQuery(value);
    setPlaces([]);
    setSearching(false);
  }, []);
  const chooseLabel = useCallback(
    (value: string) => {
      setQuery(value);
      setChosen(value);
    },
    [setQuery],
  );

  useEffect(() => {
    const current = ++generation.current;
    const controller = new AbortController();
    setPlaces([]);
    setSearching(false);
    const term = query.trim();
    if (!enabled || term.length < 2 || term === chosen) return;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void (async () => {
        try {
          const response = await fetch(
            `/api/weather/geocode?q=${encodeURIComponent(term)}&lang=${encodeURIComponent(locale)}`,
            { signal: controller.signal },
          );
          if (!response.ok) throw new Error("Geocoding request failed");
          const data: unknown = await response.json();
          if (current !== generation.current) return;
          setPlaces(
            normalizePlaces(
              data && typeof data === "object" && "places" in data ? data.places : undefined,
            ),
          );
        } catch {
          if (current === generation.current) setPlaces([]);
        } finally {
          if (current === generation.current) setSearching(false);
        }
      })();
    }, 350);
    return () => {
      generation.current++;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, chosen, locale, enabled]);

  return { query, setQuery, places, searching, chooseLabel };
}
