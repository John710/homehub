"use client";

export function NoteWidget({ config }: { config: Record<string, unknown> }) {
  const text = typeof config.text === "string" ? config.text : "";
  return <p className="whitespace-pre-wrap text-sm">{text}</p>;
}
