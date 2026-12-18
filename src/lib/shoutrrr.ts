/**
 * HomeHub — shoutrrr notifications (webhooks and the shoutrrr CLI services), as in FinApp.
 *
 * The user's encrypted shoutrrr URL may hold several comma-separated targets: http(s)
 * webhooks are POSTed directly (through the SSRF-guarded client, which re-checks every
 * redirect hop), everything else goes through the `shoutrrr` CLI the image installs.
 * Errors never carry the URL itself — it embeds bot tokens and API keys.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";
import { notificationGateway } from "@/lib/notification-gateway";
import { splitShoutrrrTargets } from "@/lib/notify-types";
import { assertUrlAllowed } from "@/lib/ssrf";

const execFileAsync = promisify(execFile);

/** Only scheme://host[:port] is safe to show: paths and query carry tokens. */
export function maskUrl(u: string): string {
  try {
    const p = new URL(u);
    return `${p.protocol}//${p.host}`;
  } catch {
    return "invalid-url";
  }
}

/** Replaces userinfo, path segments and query values in CLI output with ***, so stderr is loggable. */
export function redactUrlSecrets(text: unknown, u: string): string {
  let out = String(text ?? "");
  const secrets = new Set<string>([u]);
  try {
    const p = new URL(u);
    for (const s of [
      p.username,
      p.password,
      ...p.pathname.split("/"),
      ...p.searchParams.values(),
    ]) {
      if (!s) continue;
      secrets.add(s);
      try {
        secrets.add(decodeURIComponent(s));
      } catch {
        // Keep the raw form.
      }
    }
    for (const pair of p.search.slice(1).split("&")) {
      const val = pair.includes("=") ? pair.slice(pair.indexOf("=") + 1) : "";
      if (val) secrets.add(val);
    }
  } catch {
    // Unparsable URL: redact it whole (already in the set).
  }
  for (const s of [...secrets].filter(Boolean).sort((a, b) => b.length - a.length)) {
    out = out.split(s).join("***");
  }
  return out;
}

export interface ShoutrrrMessage {
  title?: string;
  message: string;
}

export async function sendShoutrrr(
  encryptedUrl: string | null | undefined,
  { title, message }: ShoutrrrMessage,
): Promise<void> {
  let url: string | null = null;
  if (encryptedUrl) {
    try {
      url = decryptSecret(encryptedUrl);
    } catch {
      url = null;
    }
  }
  if (!url) {
    throw new Error("Shoutrrr URL is required");
  }

  const urls = splitShoutrrrTargets(url);
  const errors: string[] = [];

  for (const u of urls) {
    if (u.startsWith("http://") || u.startsWith("https://")) {
      // Generic webhook: the guarded client re-checks the address (and every redirect hop).
      try {
        await assertUrlAllowed(u);
        const res = await httpRequest(u, {
          method: "POST",
          headers: { "content-type": "application/json" },
          // `message` rides along for receivers that name the body field so (Gotify's
          // /message endpoint rejects a body without it); generic webhooks read `text`.
          // `priority` rides along for Gotify: without it the server stores the message
          // at priority 0, which clients silently do not surface as a notification.
          body: JSON.stringify({ title, text: `${title}\n${message}`, message, priority: 5 }),
          timeoutMs: 15_000,
        });
        if (res.status >= 400) {
          console.warn(
            { status: res.status, body: res.text.slice(0, 300) },
            "Shoutrrr webhook failed",
          );
          errors.push(`Webhook ${maskUrl(u)} responded with HTTP ${res.status}`);
        }
      } catch (err) {
        const e = err as Error & { name: string };
        console.warn({ err: e.message, url: maskUrl(u) }, "Shoutrrr webhook error");
        errors.push(
          `Webhook ${maskUrl(u)} failed: ${e.name === "TimeoutError" ? "timeout" : "network error"}`,
        );
      }
      continue;
    }

    // Everything else (gotify, discord, telegram, slack, email, …) goes through the CLI.
    const gateway = await notificationGateway();
    try {
      const args = ["send", "--url", u, "--message", message];
      if (title) args.push("--title", title);
      await execFileAsync("homehub-shoutrrr", args, {
        timeout: 30_000,
        env: {
          ...process.env,
          SUITE_NOTIFICATION_GATEWAY: gateway.address,
          SUITE_NOTIFICATION_GATEWAY_TOKEN: gateway.token,
        },
      });
    } catch (err) {
      const e = err as { stderr?: unknown };
      console.warn(
        { stderr: redactUrlSecrets(String(e.stderr || ""), u).slice(0, 300) },
        "Shoutrrr CLI failed",
      );
      errors.push(`Shoutrrr (${maskUrl(u)}) failed`);
    } finally {
      await gateway.close();
    }
  }

  if (errors.length) {
    throw new Error(errors.join("; "));
  }
}
