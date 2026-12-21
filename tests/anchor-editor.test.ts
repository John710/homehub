/** Real React and Quill behavior in a DOM, with local fixture HTTP only. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import type Quill from "quill";
import React, { act } from "react";

const { JSDOM } = createRequire(import.meta.url)("jsdom");
const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost:3000" });
for (const name of [
  "window",
  "document",
  "navigator",
  "Node",
  "Element",
  "HTMLElement",
  "Text",
  "MutationObserver",
  "DOMParser",
  "Range",
  "Event",
  "MouseEvent",
  "KeyboardEvent",
  "getComputedStyle",
]) {
  Object.defineProperty(globalThis, name, {
    value: dom.window[name],
    configurable: true,
    writable: true,
  });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
dom.window.Range.prototype.getBoundingClientRect = () => ({
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
  width: 0,
  height: 0,
});
dom.window.Range.prototype.getClientRects = () => [];
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/i18n/navigation" || specifier === "next/navigation")
      return { url: 'data:text/javascript,export const usePathname=()=>"/";', shortCircuit: true };
    if (specifier === "next-intl")
      return {
        url: 'data:text/javascript,export const useTranslations=()=>key=>key;export const useLocale=()=>"en";',
        shortCircuit: true,
      };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    if (url.endsWith(".tsx"))
      return {
        format: "module",
        source: transformSync(readFileSync(fileURLToPath(url), "utf8"), {
          loader: "tsx",
          jsx: "automatic",
          format: "esm",
          target: "esnext",
        }).code,
        shortCircuit: true,
      };
    return next(url, context);
  },
});
const { createRoot } = await import("react-dom/client");
const { AnchorEditor } = await import("@/components/anchor-editor");
const { NoteWidget, NoteAddWidget } = await import("@/widgets/note");
const { SpeedtestWidget } = await import("@/widgets/speedtest");
const { default: QuillClass } = await import("quill");
const { anchorDrafts } = await import("@/lib/anchor-drafts");
const oldFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = oldFetch;
  hooks.deregister();
  dom.window.close();
});
const delta = JSON.stringify({
  ops: [
    { insert: "Highlighted", attributes: { highlight: "pink", bold: true } },
    { insert: "\n", attributes: { header: 2 } },
    { insert: "Task", attributes: { italic: true, underline: true, strike: true } },
    { insert: "\n", attributes: { list: "unchecked", indent: 1 } },
    { insert: "Example code" },
    { insert: "\n", attributes: { "code-block": "plain" } },
    { insert: "Example link", attributes: { link: "https://example.com" } },
    { insert: "\n", attributes: { blockquote: true } },
  ],
});
const note = { id: "note", title: "Fixture", content: delta, updatedAt: "2026-12-12T00:00:00Z" };

async function until(test: () => boolean) {
  for (let attempt = 0; attempt < 100; attempt++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    if (test()) return;
  }
  assert.ok(test(), "Expected DOM state did not appear");
}
function button(label: string) {
  const result = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  assert.ok(result, `Missing button: ${label}`);
  return result;
}
async function mounted(render: React.ReactNode, run: () => Promise<void>) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(render));
    await run();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}
function quill() {
  const host = document.querySelector(".ql-container");
  assert.ok(host);
  return QuillClass.find(host) as Quill;
}

describe("Anchor editing", () => {
  it("round-trips Anchor highlights and provides the expected toolbar controls", async () => {
    let error = "";
    let content = "";
    await mounted(
      React.createElement(AnchorEditor, {
        initialContent: delta,
        onChange: (value) => {
          content = value;
        },
        onError: (message) => {
          error = message;
        },
        onAttachment: () => {},
      }),
      async () => {
        await until(() => Boolean(document.querySelector("mark[data-hl=pink]")));
        assert.equal(error, "");
        for (const label of [
          "anchor.tools.undo",
          "anchor.tools.redo",
          "H1",
          "H2",
          "H3",
          "anchor.tools.indent",
          "anchor.tools.outdent",
          "anchor.tools.attachment",
        ])
          assert.ok(button(label));
        assert.equal(document.querySelector(".ql-clean"), null);
        await act(async () => {
          quill().insertText(0, "New ", "user");
        });
        assert.match(content, /highlight.*pink/);
        assert.ok(document.querySelector('button.ql-list[value="unchecked"]'));
        await act(async () => {
          quill().setSelection(0, 3, "silent");
          button("anchor.tools.italic").click();
        });
        assert.equal(quill().getFormat(0, 3).italic, true);
        await act(async () => button("anchor.tools.undo").click());
        assert.equal(quill().getFormat(0, 3).italic, undefined);
        await act(async () => button("anchor.tools.redo").click());
        assert.equal(quill().getFormat(0, 3).italic, true);
        await act(async () => {
          quill().setSelection(0, 3, "user");
        });
        await act(async () => button("anchor.tools.highlightColors").click());
        assert.equal(document.querySelectorAll(".hh-anchor-color").length, 5);
        await act(async () => button("anchor.tools.green").click());
        assert.equal(quill().getFormat(0, 3).highlight, "green");
        await act(async () => button("anchor.tools.highlightColors").click());
        await act(async () => button("anchor.tools.green").click());
        assert.equal(quill().getFormat(0, 3).highlight, undefined);
      },
    );
  });
  it("refuses unknown formatting before it can silently strip it", async () => {
    let error = "";
    await mounted(
      React.createElement(AnchorEditor, {
        initialContent: JSON.stringify({
          ops: [{ insert: "Future", attributes: { unknownFutureFormat: true } }, { insert: "\n" }],
        }),
        onChange: () => assert.fail("Unsupported data was changed"),
        onError: (message) => {
          error = message;
        },
        onAttachment: () => {},
      }),
      async () => {
        await until(() => Boolean(error));
        assert.equal(error, "anchor.unsupportedContent");
        assert.equal(document.querySelector('[contenteditable="true"]'), null);
      },
    );
  });
  it("keeps the editor and draft after a failed save, then closes after retry succeeds", async () => {
    let fail = true;
    let persistedNote = note;
    const writes: string[] = [];
    globalThis.fetch = async (_url, options) => {
      if (options?.method === "PATCH") {
        const content = JSON.parse(String(options.body)).content;
        writes.push(content);
        if (!fail) persistedNote = { ...note, content };
        return Response.json(fail ? { message: "Offline fixture" } : { note: persistedNote }, {
          status: fail ? 502 : 200,
        });
      }
      return Response.json(
        String(_url).includes("attachments=1") ? { attachments: [] } : { note: persistedNote },
      );
    };
    await mounted(
      React.createElement(NoteWidget, { config: { connectionId: "fixture", noteId: "note" } }),
      async () => {
        await until(() => Boolean(document.querySelector('[aria-label="anchor.editNote"]')));
        await act(async () => button("anchor.editNote").click());
        await until(() => Boolean(document.querySelector(".ql-editor")));
        await act(async () => {
          quill().insertText(0, "Draft ", "user");
        });
        await act(async () => button("anchor.doneEditing").click());
        assert.ok(document.querySelector(".ql-editor"));
        assert.match(document.body.textContent ?? "", /Offline fixture/);
        assert.equal(anchorDrafts.size, 1);
        fail = false;
        await act(async () => button("anchor.doneEditing").click());
        assert.equal(document.querySelector(".ql-editor"), null);
        assert.match(document.body.textContent ?? "", /Draft/);
        assert.equal(writes.length, 2);
        assert.equal(anchorDrafts.size, 0);
      },
    );
  });
  it("flushes a pending draft on unmount rather than discarding its debounce timer", async () => {
    let writes = 0;
    globalThis.fetch = async (url, options) => {
      if (options?.method === "PATCH") {
        writes++;
        return Response.json({ note });
      }
      return Response.json(String(url).includes("attachments=1") ? { attachments: [] } : { note });
    };
    await mounted(
      React.createElement(NoteWidget, { config: { connectionId: "unmount", noteId: "note" } }),
      async () => {
        await until(() => Boolean(document.querySelector('[aria-label="anchor.editNote"]')));
        await act(async () => button("anchor.editNote").click());
        await until(() => Boolean(document.querySelector(".ql-editor")));
        await act(async () => {
          quill().insertText(0, "Pending ", "user");
        });
        assert.equal(writes, 0);
      },
    );
    assert.equal(writes, 1);
  });
  it("locks create fields during the request and restores them if creation fails", async () => {
    let finish: ((response: Response) => void) | undefined;
    globalThis.fetch = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    await mounted(
      React.createElement(NoteAddWidget, { config: { connectionId: "create" } }),
      async () => {
        await until(() => Boolean(document.querySelector(".ql-editor")));
        await act(async () => {
          quill().insertText(0, "New note", "user");
        });
        await act(async () =>
          document
            .querySelector("form")
            ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
        );
        assert.equal(document.querySelector<HTMLInputElement>(".input")?.disabled, true);
        assert.equal(quill().isEnabled(), false);
        await act(async () =>
          finish?.(Response.json({ message: "Offline fixture" }, { status: 502 })),
        );
        assert.equal(document.querySelector<HTMLInputElement>(".input")?.disabled, false);
        assert.equal(quill().isEnabled(), true);
        assert.match(quill().getText(), /New note/);
      },
    );
  });
});

describe("Speedtest polling", () => {
  it("labels the averages and shows the selected measurement time and server on hover", async () => {
    const earlier = Date.parse("2026-12-12T08:00:00Z");
    const later = Date.parse("2026-12-12T09:00:00Z");
    globalThis.fetch = async () =>
      Response.json({
        results: [
          { id: 2, at: later, pingMs: 20, downMbps: 60, upMbps: 10, serverName: "Recent server" },
          {
            id: 1,
            at: earlier,
            pingMs: 10,
            downMbps: 40,
            upMbps: 20,
            serverName: "Earlier server",
          },
        ],
      });
    await mounted(
      React.createElement(SpeedtestWidget, { config: { connectionId: "speed" } }),
      async () => {
        await until(() => document.body.textContent?.includes("speedtest.average") === true);
        assert.equal(document.body.textContent?.split("speedtest.download").length, 3);
        assert.match(document.body.textContent ?? "", /50\.0 Mbps/);
        const chart = document.querySelector('svg[viewBox="0 0 100 30"]')?.parentElement;
        assert.ok(chart);
        assert.equal(document.querySelector("time"), null);
        assert.doesNotMatch(document.body.textContent ?? "", /Recent server|Earlier server/);
        chart.getBoundingClientRect = () => new dom.window.DOMRect(0, 0, 100, 50);
        await act(async () =>
          chart.dispatchEvent(
            new MouseEvent("mousemove", {
              clientX: 1,
              bubbles: true,
            }),
          ),
        );
        assert.equal(chart.querySelector("time")?.dateTime, new Date(earlier).toISOString());
        assert.match(
          chart.querySelector("time")?.parentElement?.textContent ?? "",
          /Earlier server/,
        );
        assert.doesNotMatch(chart.textContent ?? "", /Recent server/);
        await act(async () =>
          chart.dispatchEvent(new MouseEvent("mousemove", { clientX: 99, bubbles: true })),
        );
        assert.equal(chart.querySelector("time")?.dateTime, new Date(later).toISOString());
        assert.match(
          chart.querySelector("time")?.parentElement?.textContent ?? "",
          /Recent server/,
        );
        assert.doesNotMatch(chart.textContent ?? "", /Earlier server/);
      },
    );
  });

  it("aborts an in-flight manual request when the widget unmounts", async () => {
    let signal: AbortSignal | undefined;
    globalThis.fetch = async (_url, options) => {
      if (options?.method === "POST") {
        signal = options.signal ?? undefined;
        return new Promise((_resolve, reject) =>
          signal?.addEventListener("abort", () => reject(new Error("aborted"))),
        );
      }
      return Response.json({ results: [] });
    };
    await mounted(
      React.createElement(SpeedtestWidget, { config: { connectionId: "speed" } }),
      async () => {
        const run = [...document.querySelectorAll("button")].find((entry) =>
          entry.textContent?.includes("speedtest.run"),
        );
        assert.ok(run);
        await act(async () => run.click());
        assert.ok(signal);
        assert.equal(signal.aborted, false);
      },
    );
    assert.equal(signal?.aborted, true);
  });
});
