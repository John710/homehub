/** Cookie-authenticated API mutations accept only explicitly trusted browser origins. */
import { apiErrorBody } from "@/i18n/server-messages";
import { env } from "@/lib/env";
import { createMutationOriginPolicy } from "@/lib/mutation-origin-policy";

const trustedMutation = createMutationOriginPolicy(
  [env.BASE_URL, ...env.TRUSTED_ORIGINS.split(",")],
  { strictConfiguration: true },
);

export async function rejectUntrustedMutation(request: Request): Promise<Response | null> {
  if (!trustedMutation(request)) {
    return Response.json(await apiErrorBody("FORBIDDEN"), { status: 403 });
  }
  return null;
}
