/** HomeHub destination policy for the suite notification sender. */
import { createNotificationGateway } from "@/lib/notification-gateway-core";
import { resolveAllowedAddress } from "@/lib/ssrf";

export function notificationGateway() {
  return createNotificationGateway(resolveAllowedAddress);
}
