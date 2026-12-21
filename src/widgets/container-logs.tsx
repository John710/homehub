"use client";

/**
 * HomeHub — the container logs viewer, drawn like Dozzle's: a dark terminal panel with the
 * timestamp muted, the level badged and coloured, ANSI colours kept, and a small toolbar
 * (search, wrap, follow-tail with refresh, download). Read-only and line based: structured
 * JSON lines show their message with the level badge, everything else shows as written.
 */

import { Download, WrapText } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

const FG_CLASSES: Record<number, string> = {
  30: "text-neutral-400",
  31: "text-red-400",
  32: "text-green-400",
  33: "text-yellow-300",
  34: "text-blue-400",
  35: "text-fuchsia-400",
  36: "text-cyan-300",
  37: "text-neutral-100",
  90: "text-neutral-500",
  91: "text-red-300",
  92: "text-green-300",
  93: "text-yellow-200",
  94: "text-blue-300",
  95: "text-fuchsia-300",
  96: "text-cyan-200",
  97: "text-white",
};

const BG_CLASSES: Record<number, string> = {
  40: "bg-neutral-600/40",
  41: "bg-red-500/30",
  42: "bg-green-500/30",
  43: "bg-yellow-500/30",
  44: "bg-blue-500/30",
  45: "bg-fuchsia-500/30",
  46: "bg-cyan-500/30",
  47: "bg-neutral-300/30",
  100: "bg-neutral-500/40",
  101: "bg-red-400/40",
  102: "bg-green-400/40",
  103: "bg-yellow-400/40",
  104: "bg-blue-400/40",
  105: "bg-fuchsia-400/40",
  106: "bg-cyan-400/40",
  107: "bg-neutral-100/40",
};

/** Renders one line's ANSI SGR colours as spans; every other escape sequence is dropped. */
function ansiNodes(text: string, keyPrefix: string): ReactNode[] {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching the real ANSI escapes in log text
  const clean = text.replace(/\r$/, "").replace(/\x1b\[[0-9;]*[A-DF-Za-df-rt-z~]/g, "");
  const nodes: ReactNode[] = [];
  let fg: string | null = null;
  let bg: string | null = null;
  let bold = false;
  let dim = false;
  let key = 0;

  const push = (segment: string) => {
    if (!segment) return;
    const classes = [fg, bg, bold ? "font-bold" : null, dim ? "opacity-60" : null]
      .filter(Boolean)
      .join(" ");
    nodes.push(
      classes ? (
        <span key={`${keyPrefix}-${key++}`} className={classes}>
          {segment}
        </span>
      ) : (
        segment
      ),
    );
  };

  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching the real ANSI escapes in log text
  const pattern = /\x1b\[([0-9;]*)m/g;
  let last = 0;
  for (let match = pattern.exec(clean); match; match = pattern.exec(clean)) {
    push(clean.slice(last, match.index));
    for (const codeText of (match[1] || "0").split(";")) {
      const code = Number.parseInt(codeText || "0", 10);
      if (code === 0) {
        fg = null;
        bg = null;
        bold = false;
        dim = false;
      } else if (code === 1) bold = true;
      else if (code === 2) dim = true;
      else if (code === 22) {
        bold = false;
        dim = false;
      } else if (code === 39) fg = null;
      else if (code === 49) bg = null;
      else if (FG_CLASSES[code]) fg = FG_CLASSES[code];
      else if (BG_CLASSES[code]) bg = BG_CLASSES[code];
    }
    last = match.index + match[0].length;
  }
  push(clean.slice(last));
  return nodes;
}

/** The line without its ANSI colours (for searching and level detection). */
function stripAnsi(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching the real ANSI escapes in log text
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r$/, "");
}

type LogLevel = "error" | "warn" | "info" | "debug";

/** The level word's colour (the dot beside it shares the hue). */
const LEVEL_TEXT: Record<LogLevel, string> = {
  error: "text-red-300",
  warn: "text-yellow-200",
  info: "text-sky-300",
  debug: "text-neutral-content/50",
};

const LEVEL_DOT: Record<LogLevel, string> = {
  error: "bg-red-400",
  warn: "bg-yellow-300",
  info: "bg-sky-400",
  debug: "bg-neutral-500",
};

/** The row's left accent and wash: errors and warnings stand out, the rest stays quiet. */
const LEVEL_ROW: Record<LogLevel, string> = {
  error: "border-red-400/60 bg-red-500/10",
  warn: "border-yellow-400/60 bg-yellow-500/10",
  info: "border-transparent",
  debug: "border-transparent opacity-80",
};

const LEVEL_WORD: Record<LogLevel, RegExp> = {
  error: /\b(FATAL|ERROR|ERR|CRITICAL)\b/i,
  warn: /\b(WARN|WARNING|WRN)\b/,
  info: /\b(INFO|INF)\b/,
  debug: /\b(DEBUG|DBG|TRACE)\b/,
};

function detectLevel(plain: string): LogLevel | null {
  if (LEVEL_WORD.error.test(plain)) return "error";
  if (LEVEL_WORD.warn.test(plain)) return "warn";
  if (LEVEL_WORD.info.test(plain)) return "info";
  if (LEVEL_WORD.debug.test(plain)) return "debug";
  return null;
}

/** A leading ISO or clock timestamp, taken out of the text so it can sit in its own column. */
function splitTimestamp(plain: string): { time: string | null; rest: string } {
  // The "08/09/2026 12:50:42 PM" shape (Radarr/Sonarr-style loggers) stays as written.
  const usStyle = plain.match(/^(\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}(?:\.\d+)?\s*[AP]M)\s+/i);
  if (usStyle) return { time: usStyle[1], rest: plain.slice(usStyle[0].length) };
  const match = plain.match(
    /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?|\d{2}:\d{2}:\d{2}(?:\.\d+)?)\s+/,
  );
  if (!match) return { time: null, rest: plain };
  const parsed = new Date(match[1].replace(" ", "T"));
  const time = Number.isNaN(parsed.getTime())
    ? match[1]
    : parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return { time, rest: plain.slice(match[0].length) };
}

interface ParsedLine {
  time: string | null;
  level: LogLevel | null;
  body: ReactNode;
}

/**
 * The key=value tail of a structured line, drawn the way the screenshot draws it: the
 * message bright, every other pair muted (key dimmer than its value), the level pair
 * dropped (the badge already says it). Returns null when the line has no pairs.
 */
function structuredBody(rest: string, keyPrefix: string): ReactNode | null {
  const pairPattern = /([A-Za-z_][\w.-]*)=("(?:[^"\\]|\\.)*"|[^\s]+)/g;
  const nodes: ReactNode[] = [];
  let last = 0;
  let count = 0;
  let found = false;
  for (let match = pairPattern.exec(rest); match; match = pairPattern.exec(rest)) {
    found = true;
    if (match.index > last) nodes.push(rest.slice(last, match.index));
    const key = match[1];
    const raw = match[2];
    const value = raw.startsWith('"') ? raw.slice(1, -1).replace(/\\"/g, '"') : raw;
    const nodeKey = `${keyPrefix}-${count++}`;
    if (key === "level" || key === "lvl" || key === "severity") {
      // The badge already carries the level.
    } else if (key === "msg" || key === "message") {
      nodes.push(
        <span key={nodeKey} className="font-medium text-neutral-content">
          {value}
        </span>,
      );
    } else {
      nodes.push(
        <span key={nodeKey}>
          <span className="text-neutral-content/35">{key}=</span>
          <span className="text-neutral-content/70">{value}</span>
        </span>,
      );
    }
    last = match.index + match[0].length;
  }
  if (!found) return null;
  if (last < rest.length) nodes.push(rest.slice(last));
  return <>{nodes}</>;
}

/** One log line as Dozzle draws it: muted time, level badge, coloured text. */
function parseLine(line: string, keyPrefix: string, levelHint?: LogLevel | null): ParsedLine {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("{")) {
    try {
      const record = JSON.parse(trimmed) as Record<string, unknown>;
      const message = record.msg ?? record.message;
      if (typeof message === "string") {
        const rawLevel = record.level;
        const level: LogLevel =
          typeof rawLevel === "number"
            ? rawLevel >= 50
              ? "error"
              : rawLevel >= 40
                ? "warn"
                : rawLevel <= 20
                  ? "debug"
                  : "info"
            : (detectLevel(String(rawLevel ?? "")) ?? "info");
        const timeValue = record.time ?? record.timestamp;
        const date =
          typeof timeValue === "number"
            ? new Date(timeValue)
            : typeof timeValue === "string"
              ? new Date(timeValue)
              : null;
        const rest = Object.entries(record).filter(
          ([key]) =>
            !["level", "time", "timestamp", "msg", "message", "pid", "hostname"].includes(key),
        );
        return {
          time:
            date && !Number.isNaN(date.getTime())
              ? date.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })
              : null,
          level,
          body: (
            <>
              <span className="font-medium text-neutral-content">{message}</span>
              {rest.map(([field, value]) => (
                <span key={field} className="ml-2">
                  <span className="text-neutral-content/35">{field}=</span>
                  <span className="text-neutral-content/70">
                    {typeof value === "object" ? JSON.stringify(value) : String(value)}
                  </span>
                </span>
              ))}
            </>
          ),
        };
      }
    } catch {
      // Not JSON after all — fall through to the plain rendering below.
    }
  }

  const plain = stripAnsi(line);
  const { time, rest } = splitTimestamp(plain);
  // Structured lines (key=value tails) get the dimmed-pairs treatment; anything else keeps
  // whatever ANSI colours the application itself printed.
  const structured = line.includes("\x1b") ? null : structuredBody(rest, keyPrefix);
  return {
    time,
    level: levelHint ?? detectLevel(plain),
    body: structured ?? ansiNodes(rest, keyPrefix),
  };
}

/**
 * The level of every line, with traceback blocks carried as errors: an exception's stack —
 * the "Traceback (most recent call last):" header, its indented frames and the exception
 * line itself — is one error, even though only its last line names the failure.
 */
function lineLevels(lines: string[]): Array<LogLevel | null> {
  const out: Array<LogLevel | null> = [];
  let inTraceback = false;
  for (const line of lines) {
    const plain = stripAnsi(line);
    const trimmed = plain.trimStart();
    if (/^Traceback \(most recent call last\):/.test(trimmed)) {
      inTraceback = true;
      out.push("error");
      continue;
    }
    if (inTraceback) {
      const continuation =
        trimmed === "" ||
        /^\s/.test(plain) ||
        /^(The above exception|During handling of the above exception)/.test(trimmed) ||
        /^[A-Za-z_][\w.]*(Error|Exception|Warning|Interrupt|Timeout|NotReady|Failure):/.test(
          trimmed,
        );
      if (continuation) {
        out.push("error");
        continue;
      }
      inTraceback = false;
    }
    out.push(detectLevel(plain));
  }
  return out;
}

export function ContainerLogs({
  logs,
  name,
  onRefresh,
  streamUrl,
  onAppend,
}: {
  logs: string;
  name: string;
  /** Re-reads the logs (the follow-tail refresh); omitted for a static view. */
  onRefresh?: () => Promise<void> | void;
  /** The live-tail endpoint: when set, follow streams instead of polling. */
  streamUrl?: string;
  /** Appends a streamed chunk to the log text the parent holds. */
  onAppend?: (text: string, replace: boolean) => void;
}) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const [wrap, setWrap] = useState(true);
  const [follow, setFollow] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => logs.split("\n"), [logs]);
  const levels = useMemo(() => lineLevels(lines), [lines]);
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? lines
          .map((line, index) => ({ line, index }))
          .filter(({ line }) => stripAnsi(line).toLowerCase().includes(term))
      : lines.map((line, index) => ({ line, index }));
  }, [lines, query]);

  // Follow-tail: keep the newest line in view, and re-read on a timer while it is on.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when new logs arrive (the body only reads the DOM)
  useEffect(() => {
    const el = scrollRef.current;
    if (follow && el) el.scrollTop = el.scrollHeight;
  }, [logs, follow]);

  useEffect(() => {
    if (!follow || !onRefresh || streamUrl) return;
    const timer = window.setInterval(() => void onRefresh(), 5000);
    return () => window.clearInterval(timer);
  }, [follow, onRefresh, streamUrl]);

  // The live tail: read the stream chunk by chunk and append each as it lands.
  useEffect(() => {
    if (!follow || !streamUrl || !onAppend) return;
    const controller = new AbortController();
    let retry: number | undefined;
    let delay = 1000;
    async function connect() {
      try {
        const res = await fetch(streamUrl as string, { signal: controller.signal });
        if (!res.ok || !res.body) throw new Error();
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let first = true;
        setReconnecting(false);
        for (;;) {
          const { done, value } = await reader.read();
          const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
          if (text && !controller.signal.aborted) {
            onAppend?.(text, first);
            first = false;
            delay = 1000;
          }
          if (done) break;
        }
      } catch {
        // Retry transient Docker/proxy failures until the viewer is closed.
      }
      if (!controller.signal.aborted) {
        setReconnecting(true);
        retry = window.setTimeout(() => void connect(), delay);
        delay = Math.min(delay * 2, 30_000);
      }
    }
    void connect();
    return () => {
      controller.abort();
      window.clearTimeout(retry);
    };
  }, [follow, streamUrl, onAppend]);

  const download = () => {
    const blob = new Blob([logs], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${name.replace(/[^\w.-]+/g, "-")}.log`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const toggleClass = (active: boolean) =>
    `btn btn-xs border-neutral-content/20 ${active ? "bg-base-100/20 text-neutral-content" : "btn-ghost text-neutral-content/70"}`;

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          className="input input-sm min-w-0 flex-1 border-neutral-content/20 bg-neutral text-neutral-content placeholder:text-neutral-content/40"
          placeholder={t("container.searchLogs")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          className={toggleClass(wrap)}
          aria-pressed={wrap}
          onClick={() => setWrap((value) => !value)}
        >
          <WrapText className="size-3.5" />
          {t("container.wrap")}
        </button>
        <button
          type="button"
          className={toggleClass(follow)}
          aria-pressed={follow}
          onClick={() => setFollow((value) => !value)}
        >
          {t("container.follow")}
        </button>
        <button type="button" className={`${toggleClass(false)} btn-ghost`} onClick={download}>
          <Download className="size-3.5" />
          {t("container.download")}
        </button>
      </div>

      {follow && reconnecting && (
        <p role="status" className="text-warning text-xs">
          {t("container.logsReconnecting")}
        </p>
      )}
      <div
        ref={scrollRef}
        className="max-h-[55vh] min-h-40 overflow-auto rounded-box bg-neutral px-1 py-2 font-mono text-xs text-neutral-content"
      >
        {visible.length === 0 ? (
          <p className="px-2 py-4 text-center text-neutral-content/50">
            {query.trim() ? t("homeassistant.none") : t("container.noLogs")}
          </p>
        ) : (
          visible.map(({ line, index }) => {
            const parsed = parseLine(line, `line-${index}`, levels[index] ?? null);
            return (
              <div
                key={index}
                className={`flex gap-2 rounded-r-field border-l-2 px-2 py-1 hover:bg-base-100/5 ${parsed.level ? LEVEL_ROW[parsed.level] : ""}`}
              >
                {parsed.time && (
                  <span className="w-36 shrink-0 truncate text-neutral-content/40 tabular-nums">
                    {parsed.time}
                  </span>
                )}
                {parsed.level && (
                  <span
                    className={`flex w-16 shrink-0 items-center gap-1.5 pt-px font-sans text-[10px] font-semibold uppercase tracking-wide ${LEVEL_TEXT[parsed.level]}`}
                  >
                    <span className={`size-1.5 shrink-0 rounded-full ${LEVEL_DOT[parsed.level]}`} />
                    {parsed.level}
                  </span>
                )}
                <span
                  className={`min-w-0 flex-1 ${parsed.level === "error" ? "text-red-200" : parsed.level === "warn" ? "text-yellow-100" : ""} ${wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"}`}
                >
                  {parsed.body}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
