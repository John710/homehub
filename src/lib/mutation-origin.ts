/** Cookie-authenticated API mutations accept only explicitly trusted browser origins. */
import { apiErrorBody } from "@/i18n/server-messages";
import { env } from "@/lib/env";

const trusted = new Set(
  [env.BASE_URL, ...env.TRUSTED_ORIGINS.split(",")]
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => new URL(value).origin),
);

export async function rejectUntrustedMutation(request: Request): Promise<Response | null> {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  // Non-browser HTTP clients may omit Origin and Fetch Metadata. Browser sibling origins may not.
  if (origin !== null ? !trusted.has(origin) : site === "cross-site" || site === "same-site") {
    return Response.json(await apiErrorBody("FORBIDDEN"), { status: 403 });
  }
  return null;
}
