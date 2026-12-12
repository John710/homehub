/** Regression scenarios exercise real clients/callbacks with intercepted network and isolated data. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { it } from "node:test";
import { promisify } from "node:util";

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
  assert.equal(cases.size, 11);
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
  assert.equal(cases.get("mutations-untrusted-origin").crowdsecStatus, 403);
  assert.equal(cases.get("mutations-untrusted-origin").mockedDeletes, 0);
  const crowdsec = cases.get("crowdsec-bounded-render");
  assert.equal(crowdsec.rows, 50);
  assert.ok(crowdsec.first && crowdsec.hidden && crowdsec.total);
  assert.equal(cases.get("service-old-request-overwrites-new").shownSource, "new");
  assert.equal(cases.get("service-error-hidden-with-stale-data").errorShown, true);
});
