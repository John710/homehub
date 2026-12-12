/** Regression scenarios exercise real clients/callbacks with intercepted network and isolated data. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { it } from "node:test";
import { promisify } from "node:util";
import { normalizeNoteMarkdown } from "@/lib/note-markdown";

it("keeps literal code intact while converting legacy presentation markup to Markdown", () => {
  assert.equal(
    normalizeNoteMarkdown(
      '<mark class="hl-pink"><span class="tc-mint">**Keep**</span></mark> <u>text</u>',
    ),
    "**Keep** text",
  );
  assert.equal(normalizeNoteMarkdown("a==b==c"), "a==b==c");
  for (const code of [
    '`<mark class="hl-pink">code</mark>`',
    '```html\n<span class="tc-pink">code</span>\n```',
    "~~~~html\n<mark>code</mark>\n~~~~",
    '    <span class="tc-pink">code</span>',
  ])
    assert.equal(normalizeNoteMarkdown(code), code);
});

it("keeps new widgets correct across account changes, failures and concurrent work", async () => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["--import", "./tests/loader.mjs", "tests/new-widget-fixes-probe.mjs"],
    { timeout: 30_000 },
  );
  const cases = new Map(
    stdout
      .trim()
      .split("\n")
      .map((line) => {
        const r = JSON.parse(line);
        return [r.scenario, r];
      }),
  );
  assert.equal(cases.size, 17);
  assert.equal(cases.get("databasus-switch-credentials").newLogin, true);
  assert.equal(
    cases.get("databasus-switch-credentials").cookie,
    "databasus_session=bob@example.com",
  );
  assert.equal(cases.get("databasus-switch-host").newLogin, true);
  assert.equal(cases.get("databasus-switch-host").cookieForwarded, undefined);
  assert.match(cases.get("zerobyte-backups-forbidden").error, /403/);
  assert.equal(cases.get("traefik-auth-ignored").credentialHeaders, 3);
  assert.equal(cases.get("traefik-provider-collision").unique, 2);
  assert.equal(cases.get("crowdsec-password-delimiter").preserved, true);
  const requests = cases.get("crowdsec-switch-host-token").requests;
  assert.equal(requests.at(-1).authorization, "Bearer token-for-new-machine");
  assert.equal(requests[0].method, "POST");
  assert.equal(cases.get("speed-history-concurrent-write").points, 2);
  assert.equal(cases.get("speed-invalid-body-runs-test").status, 400);
  assert.equal(cases.get("speed-invalid-body-runs-test").speedCalls, 0);
  assert.equal(cases.get("speed-parallel-measurements").parallel, 1);
  assert.equal(cases.get("speed-parallel-measurements").successful, 1);
  assert.equal(cases.get("speed-parallel-measurements").busy, 2);
  const nodes = cases.get("speed-node-selection-and-custom-backend");
  assert.equal(nodes.selected, "2");
  assert.equal(nodes.rejectedBroken, true);
  assert.equal(nodes.customId, "custom");
  assert.equal(nodes.customUrl, "https://working.example.com/backend/");
  assert.equal(nodes.measured, true);
  assert.equal(cases.get("mutations-untrusted-origin").speedStatus, 403);
  assert.equal(cases.get("mutations-untrusted-origin").crowdsecStatus, 403);
  assert.equal(cases.get("mutations-untrusted-origin").mockedDeletes, 0);
  const crowdsec = cases.get("crowdsec-bounded-render");
  assert.equal(crowdsec.rows, 50);
  assert.ok(crowdsec.first && crowdsec.hidden && crowdsec.total);
  const note = cases.get("note-rendering");
  assert.ok(note.bold && note.legacyText && note.task && note.scriptEscaped && note.nestedBold);
  assert.equal(note.nestedMarkersVisible, false);
  const editor = cases.get("note-upload-loses-typing");
  assert.ok(!editor.error, JSON.stringify(editor));
  assert.equal(editor.typingLost, false);
  assert.ok(
    editor.image &&
      editor.singleVisual &&
      editor.singleSource &&
      editor.clean &&
      editor.restoredVisual,
    JSON.stringify(editor),
  );
  assert.equal(cases.get("service-old-request-overwrites-new").shownSource, "new");
  assert.equal(cases.get("service-error-hidden-with-stale-data").errorShown, true);
});
