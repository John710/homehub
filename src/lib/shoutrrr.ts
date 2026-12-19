/** HomeHub transport and key adapter for suite Shoutrrr delivery. */
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";
import { notificationGateway } from "@/lib/notification-gateway";
import { createShoutrrrDelivery } from "@/lib/shoutrrr-delivery";

export const sendShoutrrr = createShoutrrrDelivery({
  binary: "homehub-shoutrrr",
  decrypt: decryptSecret,
  gateway: notificationGateway,
  async postWebhook(url, body) {
    const response = await httpRequest(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      maxBytes: 64 * 1024,
      timeoutMs: 15_000,
    });
    return response.status;
  },
});
