"use client";

/**
 * HomeHub — the "Clock" widget.
 *
 * Digital (the time with seconds, the date under it) or analog with a choice of dial:
 *   · minimal  — ticks only, the current hour as a number where the hand points;
 *   · classic  — full numerals, a minute track and pointed hands;
 *   · sport    — bold hour bars and a seconds progress ring;
 *   · military — a 24-hour dial (0/6/12/18), the hour hand turning once a day;
 *   · casio    — a square digital watch case with an LCD screen.
 * The second hand sweeps smoothly (it reads the milliseconds too).
 */

import { Clock as ClockIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Tooltip } from "@/components/tooltip";
import { cityFromZone, validTimeZone } from "@/lib/time";
import { WidgetCaption } from "@/widgets/widget-caption";

type ClockFace = "minimal" | "classic" | "sport" | "military" | "casio";

/** Clock tick angles (12 ticks at 30°). The key is the angle itself, to avoid using the index. */
const TICKS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

/** Tick color: 12 is red, 3/6/9 are green (like the second hand), the rest are muted. */
function tickClass(angle: number): string {
  if (angle === 0) return "stroke-error";
  if (angle % 90 === 0) return "stroke-primary";
  return "stroke-base-content/40";
}

/** The radius at which the current hour's number is drawn (minimal dial). */
const NUMBER_RADIUS = 38;

/** A point on the dial: angle 0 is twelve o'clock, turning clockwise. */
function polar(radius: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: 50 + radius * Math.sin(rad), y: 50 - radius * Math.cos(rad) };
}

/** The number's coordinates on the dial (minimal face). */
function hourPosition(hour: number): { x: number; y: number } {
  return polar(NUMBER_RADIUS, (hour % 12) * 30);
}

/** Number color by dial position: 12 is red, 3/6/9 are green (like the second hand), the rest muted. */
function numberClass(index: number): string {
  if (index === 0) return "fill-error";
  if (index % 3 === 0) return "fill-primary";
  return "fill-base-content/40";
}

/** A pointed hand (classic dial): a tapered polygon with a short tail past the centre. */
function PointedHand({
  angle,
  length,
  width,
  tail = 7,
  className,
}: {
  angle: number;
  length: number;
  width: number;
  tail?: number;
  className: string;
}) {
  const tip = polar(length, angle);
  const tailPoint = polar(tail, angle + 180);
  // polar() is centred on the dial, so the perpendicular radius lands on the hand's base corners.
  const baseLeft = polar(width / 2, angle - 90);
  const baseRight = polar(width / 2, angle + 90);
  const points = `${tip.x},${tip.y} ${baseLeft.x},${baseLeft.y} ${tailPoint.x},${tailPoint.y} ${baseRight.x},${baseRight.y}`;
  return <polygon points={points} className={className} />;
}

/** A straight hand with a tail past the centre (sport and military dials). */
function StraightHand({
  angle,
  length,
  tail = 8,
  className,
  strokeWidth,
}: {
  angle: number;
  length: number;
  tail?: number;
  className: string;
  strokeWidth: number;
}) {
  const tip = polar(length, angle);
  const back = polar(tail, angle + 180);
  return (
    <line
      x1={back.x}
      y1={back.y}
      x2={tip.x}
      y2={tip.y}
      className={className}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
  );
}

interface HandAngles {
  hour: number;
  minute: number;
  second: number;
  secondFloat: number;
}

/** The ticks, numerals and hands of one dial (the face circle is drawn by the caller). */
function DialFace({
  face,
  hour,
  hour12,
  angles,
}: {
  face: ClockFace;
  hour: number;
  hour12: boolean;
  angles: HandAngles;
}) {
  if (face === "classic") {
    return (
      <>
        {Array.from({ length: 60 }).map((_, i) => {
          const angle = i * 6;
          const outer = polar(46, angle);
          const inner = polar(i % 5 === 0 ? 42.5 : 44.5, angle);
          return (
            <line
              key={angle}
              x1={outer.x}
              y1={outer.y}
              x2={inner.x}
              y2={inner.y}
              className="stroke-base-content/35"
              strokeWidth={i % 5 === 0 ? 1.1 : 0.5}
            />
          );
        })}
        {Array.from({ length: 12 }).map((_, i) => {
          const value = i === 0 ? 12 : i;
          const pos = polar(34, i * 30);
          return (
            <text
              key={value}
              x={pos.x}
              y={pos.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="8.5"
              fontWeight="600"
              className="fill-base-content font-serif"
            >
              {value}
            </text>
          );
        })}
        <circle cx="50" cy="50" r="28" className="fill-none stroke-base-300" strokeWidth="0.6" />
        <PointedHand angle={angles.hour} length={23} width={3.4} className="fill-base-content" />
        <PointedHand angle={angles.minute} length={33} width={2.4} className="fill-base-content" />
        <StraightHand
          angle={angles.second}
          length={38}
          tail={10}
          className="stroke-primary"
          strokeWidth={0.9}
        />
        <circle cx="50" cy="50" r="2" className="fill-base-content" />
        <circle cx="50" cy="50" r="0.9" className="fill-primary" />
      </>
    );
  }

  if (face === "sport") {
    return (
      <>
        {TICKS.map((angle) => {
          const outer = polar(42, angle);
          const inner = polar(33, angle);
          return (
            <line
              key={angle}
              x1={outer.x}
              y1={outer.y}
              x2={inner.x}
              y2={inner.y}
              className={angle % 90 === 0 ? "stroke-base-content" : "stroke-base-content/35"}
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          );
        })}
        <circle
          cx="50"
          cy="50"
          r="47"
          fill="none"
          className="stroke-primary"
          strokeWidth="2"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${(angles.secondFloat / 60) * 100} 100`}
          transform="rotate(-90 50 50)"
        />
        <StraightHand
          angle={angles.hour}
          length={25}
          tail={0}
          className="stroke-primary"
          strokeWidth={5}
        />
        <StraightHand
          angle={angles.minute}
          length={37}
          tail={0}
          className="stroke-base-content"
          strokeWidth={3.2}
        />
        <StraightHand
          angle={angles.second}
          length={41}
          tail={9}
          className="stroke-error"
          strokeWidth={1.2}
        />
        <circle
          cx="50"
          cy="50"
          r="2.4"
          className="fill-base-100 stroke-primary"
          strokeWidth="1.6"
        />
      </>
    );
  }

  if (face === "military") {
    const labels: Array<{ value: number; angle: number }> = [
      { value: 0, angle: 0 },
      { value: 6, angle: 90 },
      { value: 12, angle: 180 },
      { value: 18, angle: 270 },
    ];
    return (
      <>
        {Array.from({ length: 24 }).map((_, i) => {
          const angle = i * 15;
          const outer = polar(46, angle);
          const inner = polar(i % 6 === 0 ? 40 : 43, angle);
          return (
            <line
              key={angle}
              x1={outer.x}
              y1={outer.y}
              x2={inner.x}
              y2={inner.y}
              className={i % 6 === 0 ? "stroke-primary" : "stroke-base-content/40"}
              strokeWidth={i % 6 === 0 ? 2.2 : 1.2}
              strokeLinecap="round"
            />
          );
        })}
        {labels.map((label) => {
          const pos = polar(34, label.angle);
          return (
            <text
              key={label.value}
              x={pos.x}
              y={pos.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="8"
              fontWeight="700"
              className="fill-base-content/70 font-mono"
            >
              {label.value}
            </text>
          );
        })}
        <StraightHand
          angle={angles.hour}
          length={27}
          tail={8}
          className="stroke-base-content"
          strokeWidth={3.2}
        />
        <StraightHand
          angle={angles.minute}
          length={38}
          tail={8}
          className="stroke-base-content"
          strokeWidth={2}
        />
        <StraightHand
          angle={angles.second}
          length={42}
          tail={10}
          className="stroke-primary"
          strokeWidth={1}
        />
        <circle cx="50" cy="50" r="2.2" className="fill-primary" />
      </>
    );
  }

  // minimal — the original dial: ticks, the current hour as a number, rounded hands.
  const dialIndex = hour % 12;
  const hourNumber = !hour12 && hour >= 13 ? hour : dialIndex === 0 ? 12 : dialIndex;
  const marker = hourPosition(dialIndex);
  return (
    <>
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
            strokeLinecap="round"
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
      <StraightHand
        angle={angles.hour}
        length={22}
        tail={0}
        className="stroke-base-content"
        strokeWidth={3.5}
      />
      <StraightHand
        angle={angles.minute}
        length={32}
        tail={0}
        className="stroke-base-content"
        strokeWidth={2.2}
      />
      <StraightHand
        angle={angles.second}
        length={36}
        tail={6}
        className="stroke-primary"
        strokeWidth={1}
      />
      <circle cx="50" cy="50" r="2.6" className="fill-primary" />
    </>
  );
}

export function ClockWidget({ config }: { config: Record<string, unknown> }) {
  const t = useTranslations();
  const locale = useLocale();
  const zone = typeof config.tz === "string" ? config.tz : undefined;
  const tz = useMemo(() => validTimeZone(zone), [zone]);
  const hour12 = config.format === "12";
  const view = config.view === "analog" ? "analog" : "digital";
  const face: ClockFace =
    config.face === "classic" ||
    config.face === "sport" ||
    config.face === "military" ||
    config.face === "casio"
      ? config.face
      : "minimal";
  const place = typeof config.place === "string" && config.place ? config.place : "";
  // Only the city itself, never the full geocoding label ("City, Region, Country").
  const cityName =
    place.split(",")[0]?.trim() ||
    cityFromZone(typeof config.tz === "string" ? config.tz : undefined);
  const title = typeof config.title === "string" ? config.title : "";
  const showTitle = config.showTitle !== false;
  // The caption is the owner's label when given, else the city — and the city line on the dial
  // is gone, so with the caption off the city disappears too.
  const caption = (
    <WidgetCaption
      icon={<ClockIcon className="size-4" aria-hidden="true" />}
      title={title || cityName || t("widgetType.clock")}
      showTitle={showTitle}
    />
  );
  const formats = useMemo(
    () => ({
      analog: new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
        timeZone: tz,
      }),
      tooltip: new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "medium",
        timeZone: tz,
      }),
      weekday: new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: tz }),
      shortDate: new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "2-digit",
        timeZone: tz,
      }),
      date: new Intl.DateTimeFormat(locale, {
        weekday: "short",
        day: "2-digit",
        month: "long",
        timeZone: tz,
      }),
      time: new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12,
        timeZone: tz,
      }),
    }),
    [locale, tz, hour12],
  );
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!now) {
    return <div className="flex h-full items-center justify-center text-2xl opacity-50">—</div>;
  }

  // Hover tooltip: date and time with seconds in the selected zone.
  const tooltip = formats.tooltip.format(now);

  if (view === "analog") {
    const parts = formats.analog.formatToParts(now);
    const get = (type: string) => Number(parts.find((entry) => entry.type === type)?.value ?? 0);
    const hour = get("hour");
    const minute = get("minute");
    const second = get("second");
    const secondFloat = second + now.getMilliseconds() / 1000;
    const angles: HandAngles = {
      second: secondFloat * 6,
      secondFloat,
      minute: minute * 6 + secondFloat * 0.1,
      hour:
        face === "military" ? (hour % 24) * 15 + minute * 0.25 : ((hour % 12) + minute / 60) * 30,
    };

    if (face === "casio") {
      const displayHour = hour12 ? ((hour + 11) % 12) + 1 : hour;
      const pad = (value: number) => String(value).padStart(2, "0");
      const weekday = formats.weekday.format(now);
      const dayDate = formats.shortDate.format(now);
      const dayPeriod = hour12
        ? (formats.time.formatToParts(now).find((entry) => entry.type === "dayPeriod")?.value ?? "")
        : "";
      return (
        <div className="flex h-full flex-col">
          {caption}
          <Tooltip label={tooltip} className="block min-h-0 flex-1">
            <div className="flex h-full w-full items-center justify-center p-2">
              <div className="flex aspect-square max-h-full w-full max-w-60 flex-col justify-between rounded-[1.5rem] bg-neutral p-3 shadow-lg">
                <div className="flex items-center justify-between px-1 font-semibold text-[9px] text-neutral-content/50 uppercase tracking-[0.2em]">
                  <span>{weekday}</span>
                  <span>{t("clock.casioDigital")}</span>
                </div>
                <div className="rounded-xl bg-[#a9b596] px-3 py-2.5 shadow-inner">
                  <div className="flex items-baseline justify-center gap-1 font-mono text-[2rem] leading-none font-bold tracking-[0.14em] text-[#22281d] tabular-nums">
                    <span>
                      {pad(displayHour)}:{pad(minute)}
                    </span>
                    <span className="text-base">:{pad(second)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] font-semibold tracking-widest text-[#3d4634]">
                    <span>{dayDate}</span>
                    <span>{dayPeriod}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between px-1 text-[8px] text-neutral-content/40 uppercase tracking-[0.2em]">
                  <span>{t("clock.casioMode")}</span>
                  <span>{t("clock.casioLight")}</span>
                </div>
              </div>
            </div>
          </Tooltip>
        </div>
      );
    }

    return (
      <div className="flex h-full flex-col">
        {caption}
        <Tooltip label={tooltip} className="block min-h-0 flex-1">
          <div className="hh-clock flex h-full w-full flex-col items-center justify-center gap-1 p-1">
            <svg
              viewBox="0 0 100 100"
              role="img"
              aria-label={cityName || t("widgetType.clock")}
              className="min-h-0 w-full flex-1"
            >
              <circle
                cx="50"
                cy="50"
                r="48"
                className="fill-base-200/60 stroke-base-300"
                strokeWidth="1"
              />
              <DialFace face={face} hour={hour} hour12={hour12} angles={angles} />
            </svg>
          </div>
        </Tooltip>
      </div>
    );
  }

  const parts = formats.time.formatToParts(now);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  const date = formats.date.format(now);

  return (
    <div className="flex h-full flex-col">
      {caption}
      <Tooltip label={tooltip} className="block min-h-0 flex-1">
        <div className="hh-clock flex h-full w-full flex-col items-center justify-center gap-1 p-1">
          <span className="hh-clock-time font-semibold tabular-nums">
            {part("hour")}:{part("minute")}
            <span className="text-[0.45em] text-base-content/45">:{part("second")}</span>
            {part("dayPeriod") && (
              <span className="text-[0.35em] text-base-content/50"> {part("dayPeriod")}</span>
            )}
          </span>
          <span className="hh-clock-extra text-base-content/60 text-xs">{date}</span>
        </div>
      </Tooltip>
    </div>
  );
}
