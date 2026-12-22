/** Anchor stores highlight names, not CSS colors, in its Quill Deltas. */
import type Quill from "quill";
import type { Delta } from "quill";

export const highlightColors: Record<string, string> = {
  yellow: "var(--hh-anchor-hl-yellow)",
  green: "var(--hh-anchor-hl-green)",
  blue: "var(--hh-anchor-hl-blue)",
  pink: "var(--hh-anchor-hl-pink)",
  purple: "var(--hh-anchor-hl-purple)",
};

export function registerAnchorFormats(QuillClass: typeof Quill) {
  if (QuillClass.imports["formats/highlight"]) return;
  const Inline = QuillClass.import("blots/inline") as typeof import("quill/blots/inline").default;
  class Highlight extends Inline {
    static blotName = "highlight";
    static tagName = "MARK";
    static create(value: string) {
      // biome-ignore lint/complexity/noThisInStatic: Parchment reads the subclass tagName through super
      const node = super.create(value) as HTMLElement;
      node.dataset.hl = value;
      return node;
    }
    static formats(node: HTMLElement) {
      return node.dataset.hl;
    }
  }
  QuillClass.register(Highlight, true);
  const CodeBlock = QuillClass.import(
    "formats/code-block",
  ) as typeof import("quill/formats/code").default;
  class AnchorCodeBlock extends CodeBlock {
    static create(value: unknown) {
      // biome-ignore lint/complexity/noThisInStatic: preserve Parchment subclass construction
      const node = super.create(value) as HTMLElement;
      if (typeof value === "string") node.dataset.language = value;
      return node;
    }
    static formats(node: HTMLElement) {
      return node.dataset.language || true;
    }
    format(name: string, value: unknown) {
      if (name === "code-block" && value) {
        if (typeof value === "string") this.domNode.dataset.language = value;
        else delete this.domNode.dataset.language;
      } else super.format(name, value);
    }
  }
  QuillClass.register("formats/code-block", AnchorCodeBlock, true);
}

/** Fail closed before editing formats the current editor cannot round-trip. */
export function editorDelta(content: string, QuillClass: typeof Quill): Delta {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    parsed = { ops: [{ insert: content }] };
  }
  const candidate = parsed as { ops?: unknown[] } | null;
  if (!candidate || !Array.isArray(candidate.ops)) throw new Error("unsupported");
  const ops = candidate.ops as Array<{ insert?: unknown; attributes?: Record<string, unknown> }>;
  for (const op of ops) {
    if (!op || typeof op !== "object" || op.insert === undefined) throw new Error("unsupported");
    for (const name of Object.keys(op.attributes ?? {})) {
      if (!QuillClass.imports[`formats/${name}`]) throw new Error("unsupported");
    }
    if (typeof op.insert !== "string") {
      if (!op.insert || typeof op.insert !== "object") throw new Error("unsupported");
      for (const name of Object.keys(op.insert)) {
        if (!QuillClass.imports[`formats/${name}`]) throw new Error("unsupported");
      }
    }
  }
  const DeltaClass = QuillClass.import("delta") as typeof Delta;
  const delta = new DeltaClass(ops as ConstructorParameters<typeof Delta>[0]);
  const last = ops.at(-1)?.insert;
  if (typeof last !== "string" || !last.endsWith("\n")) delta.insert("\n");
  return delta;
}

/** Anchor's background identifiers with their light and dark surface colors. */
export const anchorNoteBackgrounds = {
  color_yellow: ["#fff3ca", "#372904"],
  color_orange: ["#ffead6", "#3f240c"],
  color_brown: ["#faede5", "#352820"],
  color_red: ["#ffe8e4", "#431f1d"],
  color_pink: ["#ffe8f3", "#3f1f2f"],
  color_purple: ["#faeafd", "#37223c"],
  color_dark_blue: ["#eceeff", "#262748"],
  color_blue: ["#e0f3ff", "#102e45"],
  color_teal: ["#daf7f6", "#083232"],
  color_green: ["#e0f7e4", "#17321e"],
  pattern_dots: ["#eef0f3", "#282c30"],
  pattern_grid: ["#fff3ca", "#372904"],
  pattern_lines: ["#e0f3ff", "#102e45"],
  pattern_waves: ["#e0f7e4", "#17321e"],
  pattern_groceries: ["#ffe8e4", "#431f1d"],
  pattern_music: ["#faeafd", "#37223c"],
  pattern_travel: ["#daf7f6", "#083232"],
  pattern_code: ["#e9f2f7", "#212d35"],
} as const;

export type AnchorNoteBackground = keyof typeof anchorNoteBackgrounds;

export function isAnchorNoteBackground(value: unknown): value is AnchorNoteBackground {
  return typeof value === "string" && Object.hasOwn(anchorNoteBackgrounds, value);
}
