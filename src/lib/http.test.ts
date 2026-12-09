import { describe, expect, it } from "vitest";
import { httpRequest } from "@/lib/http";
import { SsrfError } from "@/lib/ssrf";

/**
 * Проверка, что SSRF-гейт стоит перед самим запросом: запрещённый адрес
 * отсекается до обращения к сети.
 */
describe("httpRequest: SSRF-проверка до запроса", () => {
  it("не идёт на loopback", async () => {
    await expect(httpRequest("http://127.0.0.1:9/")).rejects.toBeInstanceOf(SsrfError);
  });

  it("не идёт на cloud metadata", async () => {
    await expect(httpRequest("http://169.254.169.254/latest/meta-data/")).rejects.toBeInstanceOf(
      SsrfError,
    );
  });

  it("не идёт по запрещённой схеме", async () => {
    await expect(httpRequest("file:///etc/passwd")).rejects.toBeInstanceOf(SsrfError);
  });
});
