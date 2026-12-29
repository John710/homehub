import type { WidgetType } from "@/lib/widgets";

/**
 * HomeHub — a schematic of a widget for the "Add widget" picker.
 *
 * A few muted shapes that hint at what the widget shows, so the cards are told apart at a glance
 * instead of by name only. Purely decorative: the name under the card is what a reader uses.
 */

function Line({ className = "" }: { className?: string }) {
  return <span className={`block h-1.5 rounded-full bg-base-content/20 ${className}`} />;
}

/** A list row: a dot and a line (a check, a birthday, a device). */
function Row() {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-3 shrink-0 rounded-full bg-base-content/25" />
      <Line className="w-full" />
    </span>
  );
}

/** The availability bar of the status widget. */
function Bars() {
  return (
    <span className="flex h-4 items-stretch gap-[2px]">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((slot) => (
        <span key={slot} className="flex-1 rounded-[2px] bg-base-content/20" />
      ))}
    </span>
  );
}

export function WidgetPreview({ type }: { type: WidgetType }) {
  switch (type) {
    case "link":
      return (
        <div className="flex w-full flex-col gap-1.5">
          {[0, 1].map((row) => (
            <span key={row} className="flex items-center gap-1.5 rounded bg-base-content/15 p-1">
              <span className="size-4 shrink-0 rounded bg-base-content/25" />
              <span className="flex flex-1 flex-col gap-1">
                <Line className="w-8" />
                <Line className="w-5" />
              </span>
            </span>
          ))}
        </div>
      );
    case "note":
    case "note-add":
      return (
        <div className="flex flex-col gap-1.5">
          <Line className="w-5" />
          <Line className="w-full" />
          <Line className="w-4/5" />
          <Line className="w-3/5" />
        </div>
      );
    case "checklist":
      return (
        <div className="flex flex-col gap-1.5">
          {[0, 1, 2].map((row) => (
            <span key={row} className="flex items-center gap-1.5">
              <span className="size-3 shrink-0 rounded-[4px] bg-base-content/25" />
              <Line className="w-full" />
            </span>
          ))}
        </div>
      );
    case "clock":
      return (
        <svg viewBox="0 0 24 24" className="size-8 text-base-content/30" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M12 6.5V12l3.5 2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case "status":
      return (
        <div className="flex flex-col gap-1.5">
          <Row />
          <Bars />
        </div>
      );
    case "container":
      return (
        <div className="flex flex-col gap-1.5">
          <span className="h-4 rounded bg-base-content/20" />
          <Bars />
        </div>
      );
    case "familee":
      return (
        <div className="flex flex-col gap-1.5">
          <Row />
          <Row />
        </div>
      );
    case "homeassistant-switch":
      return (
        <div className="flex flex-col items-center gap-1.5">
          <span className="flex size-7 items-center justify-center rounded-full bg-base-content/25">
            <span className="size-2.5 rounded-full bg-base-content/40" />
          </span>
          <Line className="w-8" />
        </div>
      );
    case "homeassistant-sensor":
      return (
        <div className="flex flex-col items-center gap-1.5">
          <Line className="w-6" />
          <span className="flex items-center gap-1.5">
            <span className="size-4 shrink-0 rounded-full bg-base-content/25" />
            <span className="h-3.5 w-8 rounded bg-base-content/20" />
          </span>
        </div>
      );
    case "homeassistant-list":
      return (
        <div className="flex flex-col gap-1.5">
          <Row />
          <Row />
          <Row />
        </div>
      );
    case "homeassistant-icons":
      return (
        <div className="grid grid-cols-3 gap-1">
          {[0, 1, 2, 3, 4, 5].map((tile) => (
            <span key={tile} className="size-4 rounded bg-base-content/20" />
          ))}
        </div>
      );
    case "homeassistant-camera":
      return (
        <span className="flex h-8 w-12 items-center justify-center rounded bg-base-content/20">
          <span className="size-3 rounded-full bg-base-content/35" />
        </span>
      );
    case "weather":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="size-6 shrink-0 rounded-full bg-base-content/25" />
            <span className="flex flex-1 flex-col gap-1">
              <Line className="w-8" />
              <Line className="w-6" />
            </span>
          </div>
          <span className="flex gap-1">
            {[0, 1, 2, 3].map((day) => (
              <span key={day} className="h-4 flex-1 rounded bg-base-content/15" />
            ))}
          </span>
        </div>
      );
    case "finapp-balance":
      return (
        <div className="flex w-full flex-col gap-1 rounded bg-base-content/15 p-1.5">
          <Line className="w-6" />
          <Line className="w-10" />
          <Line className="w-5" />
        </div>
      );
    case "fitapp":
    case "finapp-accounts":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Row />
          <Row />
          <Row />
        </div>
      );
    case "finapp-month":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <span className="flex gap-1">
            {[0, 1].map((card) => (
              <span
                key={card}
                className="flex h-5 flex-1 flex-col justify-center gap-1 rounded bg-base-content/15 p-1"
              >
                <Line className="w-5" />
                <Line className="w-7" />
              </span>
            ))}
          </span>
          <Bars />
        </div>
      );
    case "finapp-categories":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Row />
          <Row />
          <Row />
        </div>
      );
    case "finapp-budgets":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <span className="flex flex-col gap-1 rounded bg-base-content/15 p-1.5">
            <Line className="w-8" />
            <Bars />
          </span>
          <span className="flex flex-col gap-1 rounded bg-base-content/15 p-1.5">
            <Line className="w-6" />
            <Bars />
          </span>
        </div>
      );
    case "finapp-debts":
      return (
        <span className="flex w-full gap-1">
          {[0, 1].map((card) => (
            <span
              key={card}
              className="flex h-6 flex-1 flex-col justify-center gap-1 rounded bg-base-content/15 p-1"
            >
              <Line className="w-5" />
              <Line className="w-7" />
            </span>
          ))}
        </span>
      );
    case "finapp-upcoming":
      return (
        <div className="flex w-full flex-col gap-1.5">
          {[0, 1, 2].map((row) => (
            <span key={row} className="flex items-center gap-1.5">
              <span className="size-3.5 shrink-0 rounded bg-base-content/25" />
              <Line className="w-full" />
            </span>
          ))}
        </div>
      );
    case "finapp-add":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <span className="flex h-3 overflow-hidden rounded bg-base-content/20">
            <span className="flex-1 bg-base-content/25" />
            <span className="flex-1" />
          </span>
          <span className="h-3 rounded bg-base-content/15" />
          <span className="h-3 rounded bg-base-content/15" />
          <span className="h-3 w-2/3 self-center rounded bg-base-content/25" />
        </div>
      );
    case "system":
      return (
        <div className="grid w-full grid-cols-2 gap-1">
          {[0, 1, 2, 3].map((card) => (
            <span
              key={card}
              className="flex h-5 flex-col justify-center gap-1 rounded bg-base-content/15 p-1"
            >
              <Line className="w-4" />
              <Line className="w-6" />
            </span>
          ))}
        </div>
      );
    case "proxmox":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Row />
          <span className="ml-4 flex flex-col gap-1.5">
            <Row />
            <Row />
          </span>
        </div>
      );
    case "openwrt":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Row />
          <Row />
          <Row />
        </div>
      );
    case "3x-ui":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <span className="h-4 rounded bg-base-content/20" />
          <Row />
          <Row />
        </div>
      );
    case "immich":
      return <span className="h-10 w-full rounded bg-base-content/20" />;
    case "forkop":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <span className="h-4 rounded bg-base-content/20" />
          <Row />
          <Row />
          <Row />
        </div>
      );
    case "3x-ui-stats":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Bars />
          <Bars />
        </div>
      );
    case "proxmox-node":
    case "proxmox-info":
      return (
        <div className="grid w-full grid-cols-2 gap-1">
          {[0, 1, 2, 3].map((card) => (
            <span
              key={card}
              className="flex h-5 flex-col justify-center gap-1 rounded bg-base-content/15 p-1"
            >
              <Line className="w-4" />
              <Line className="w-6" />
            </span>
          ))}
        </div>
      );
    case "proxmox-guest":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Row />
          <Bars />
        </div>
      );
    case "proxmox-storage":
    case "proxmox-tasks":
    case "proxmox-backups":
    case "proxmox-replication":
    case "proxmox-ha":
    case "proxmox-network":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Row />
          <Row />
          <Row />
        </div>
      );
    case "proxmox-rrd":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <span className="h-4 rounded bg-base-content/20" />
          <span className="h-4 rounded bg-base-content/20" />
        </div>
      );
    case "speedtest":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Bars />
          <span className="h-3.5 w-16 self-end rounded bg-base-content/25" />
        </div>
      );
    case "traefik":
    case "crowdsec":
    case "databasus":
    case "adguard":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <Row />
          <Row />
          <Row />
        </div>
      );
    case "zerobyte":
      return (
        <div className="flex w-full flex-col gap-1.5">
          <span className="h-4 rounded bg-base-content/20" />
          <Row />
        </div>
      );
  }
}
