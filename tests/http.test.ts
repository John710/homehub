import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { httpRequest } from "@/lib/http";
import { SsrfError } from "@/lib/ssrf";

/**
 * Проверка, что SSRF-гейт стоит перед самим запросом: запрещённый адрес
 * отсекается до обращения к сети.
 */
describe("httpRequest: SSRF-проверка до запроса", () => {
  it("не идёт на loopback", async () => {
    await assert.rejects(httpRequest("http://127.0.0.1:9/"), SsrfError);
  });

  it("не идёт на cloud metadata", async () => {
    await assert.rejects(httpRequest("http://169.254.169.254/latest/meta-data/"), SsrfError);
  });

  it("не идёт по запрещённой схеме", async () => {
    await assert.rejects(httpRequest("file:///etc/passwd"), SsrfError);
  });
});
