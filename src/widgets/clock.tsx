"use client";

import { Clock as ClockIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { cityFromZone, validTimeZone, zonedTime } from "@/lib/time";
import { WidgetCaption } from "@/widgets/widget-caption";

/** Clock tick angles (12 ticks at 30°). The key is the angle itself, to avoid using the index. */
const TICKS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

/** Tick color: 12 is red, 3/6/9 are green (like the second hand), the rest are muted. */
function tickClass(angle: number): string {
  if (angle === 0) return "stroke-error";
  if (angle % 90 === 0) return "stroke-primary";
  return "stroke-base-content/40";
}

/** The radius at which the current hour's number is drawn (center 50,50). */
const NUMBER_RADIUS = 38;

/** The number's coordinates on the dial (12 at the top, clockwise). */
function hourPosition(hour: number): { x: number; y: number } {
  const angle = ((hour % 12) * 30 * Math.PI) / 180;
  return {
    x: 50 + NUMBER_RADIUS * Math.sin(angle),
    y: 50 - NUMBER_RADIUS * Math.cos(angle),
  };
}

/** Number color by dial position: 12 is red, 3/6/9 are green (like the second hand), the rest muted. */
function numberClass(index: number): string {
  if (index === 0) return "fill-error";
  if (index % 3 === 0) return "fill-primary";
  return "fill-base-content/40";
}

export function ClockWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const tz = validTimeZone(typeof config.tz === "string" ? config.tz : undefined);
  const hour12 = config.format === "12";
  const view = config.view === "analog" ? "analog" : "digital";
  const city = cityFromZone(typeof config.tz === "string" ? config.tz : undefined);
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  const caption = (
    <WidgetCaption
      icon={<ClockIcon className="size-4" aria-hidden="true" />}
      title={title || t("widgetType.clock")}
      showTitle={showTitle}
    />
  );
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!now) {
    return <div className="flex h-full items-center justify-center text-2xl opacity-50">—</div>;
  }

  // Hover tooltip: date and time with seconds in the selected zone.
  const tooltip = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: tz,
  }).format(now);

  if (view === "analog") {
    const { hour, minute, second } = zonedTime(now, tz);
    const secondAngle = second * 6;
    const minuteAngle = minute * 6 + second * 0.1;
    const hourAngle = (hour % 12) * 30 + minute * 0.5;
    // Show only the current hour's number — where the hour hand points. With the 24-hour
    // format the afternoon reads 13..23; the colour follows the dial position.
    const dialIndex = hour % 12;
    const hourNumber = !hour12 && hour >= 13 ? hour : dialIndex === 0 ? 12 : dialIndex;
    const marker = hourPosition(dialIndex);

    return (
      <div className="flex h-full flex-col">
        {caption}
        <Tooltip label={tooltip} className="block min-h-0 flex-1">
          <div className="hh-clock flex h-full w-full flex-col items-center justify-center gap-1 p-1">
            {city && <span className="hh-clock-extra text-base-content/60 text-xs">{city}</span>}
            <svg
              viewBox="0 0 100 100"
              role="img"
              aria-label={city || t("widgetType.clock")}
              className="min-h-0 w-full flex-1"
            >
              <circle
                cx="50"
                cy="50"
                r="48"
                className="fill-base-200 stroke-base-300"
                strokeWidth="1"
              />
              {TICKS.map((angle) =>
                // The current hour's tick is replaced by a number.
                angle === dialIndex * 30 ? null : (
                  <line
                    key={angle}
                    x1="50"
                    y1="8"
                    x2="50"
                    y2="14"
                    className={tickClass(angle)}
                    strokeWidth="2"
                    transform={`rotate(${angle} 50 50)`}
                  />
                ),
              )}
              <text
                x={marker.x}
                y={marker.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="11"
                fontWeight="700"
                className={numberClass(dialIndex)}
              >
                {hourNumber}
              </text>
              <line
                x1="50"
                y1="50"
                x2="50"
                y2="28"
                className="stroke-base-content"
                strokeWidth="3.5"
                strokeLinecap="round"
                transform={`rotate(${hourAngle} 50 50)`}
              />
              <line
                x1="50"
                y1="50"
                x2="50"
                y2="18"
                className="stroke-base-content"
                strokeWidth="2.2"
                strokeLinecap="round"
                transform={`rotate(${minuteAngle} 50 50)`}
              />
              <line
                x1="50"
                y1="56"
                x2="50"
                y2="14"
                className="stroke-primary"
                strokeWidth="1"
                strokeLinecap="round"
                transform={`rotate(${secondAngle} 50 50)`}
              />
              <circle cx="50" cy="50" r="2.6" className="fill-primary" />
            </svg>
          </div>
        </Tooltip>
      </div>
    );
  }

  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12,
    timeZone: tz,
  }).format(now);
  const date = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "2-digit",
    month: "long",
    timeZone: tz,
  }).format(now);

  return (
    <div className="flex h-full flex-col">
      {caption}
      <Tooltip label={tooltip} className="block min-h-0 flex-1">
        <div className="hh-clock flex h-full w-full flex-col items-center justify-center gap-1 p-1">
          {city && <span className="hh-clock-extra text-base-content/60 text-xs">{city}</span>}
          <span className="hh-clock-time font-semibold tabular-nums">{time}</span>
          <span className="hh-clock-extra text-base-content/60 text-xs">{date}</span>
        </div>
      </Tooltip>
    </div>
  );
}
