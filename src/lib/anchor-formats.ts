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
