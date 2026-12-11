/**
 * HomeHub — the liveness probe for the container healthcheck.
 *
 * It only answers whether the process is up: the database is deliberately not consulted, so a
 * database that is briefly gone does not send a healthy process into a restart loop. Public by
 * necessity (a probe carries no session) and content-free: status and time, nothing else.
 */

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok", time: new Date().toISOString() });
}
