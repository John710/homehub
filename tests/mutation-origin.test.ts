/** Browser origins are checked independently of authentication and route-specific input. */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { it } from "node:test";

it("rejects sibling origins and opaque origins while preserving trusted and non-browser callers", async () => {
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@/i18n/server-messages")
        return {
          url: "data:text/javascript,export async function apiErrorBody(error){return {error,message:error}}",
          shortCircuit: true,
        };
      return next(specifier, context);
    },
  });
  try {
    const { rejectUntrustedMutation } = await import("@/lib/mutation-origin");
    for (const headers of [
      { origin: "https://untrusted.example.com" },
      { origin: "null" },
      { origin: "" },
      { "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "cross-site" },
    ] as Record<string, string>[]) {
      assert.equal(
        (
          await rejectUntrustedMutation(
            new Request("http://localhost:3000/api/pages", { method: "POST", headers }),
          )
        )?.status,
        403,
      );
    }
    for (const headers of [
      { origin: "http://localhost:3000" },
      {},
      { "sec-fetch-site": "same-origin" },
    ] as Record<string, string>[]) {
      assert.equal(
        await rejectUntrustedMutation(
          new Request("http://localhost:3000/api/pages", { method: "POST", headers }),
        ),
        null,
      );
    }
  } finally {
    hook.deregister();
  }
});
