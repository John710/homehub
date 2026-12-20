/** Adapter for the application's notification catalogue and preferences endpoint. */

import { profileMutation, profileRequest } from "@/components/profile/profile-ui";
import {
  HA_UNAVAILABLE_ALL_KEY,
  NOTIFICATION_GROUPS,
  NOTIFICATION_SOURCES,
  type NotificationPrefs,
} from "@/lib/notify-types";

const endpoint = "/api/profile/notifications";

export async function loadNotificationPreferences(signal: AbortSignal) {
  const { notificationPrefs } = await profileRequest<{ notificationPrefs: NotificationPrefs }>(
    endpoint,
    { signal },
  );
  return notificationPrefs;
}

export async function saveNotificationPreference(type: string, enabled: boolean) {
  await profileMutation(endpoint, "PATCH", { notificationPrefs: { [type]: enabled } });
}

export const notificationGroups = NOTIFICATION_GROUPS;
export const notificationSources: readonly {
  type: string;
  group: string;
  labelKey: string;
  hintKey: string;
  defaultEnabled?: boolean;
}[] = [
  ...NOTIFICATION_SOURCES,
  {
    type: HA_UNAVAILABLE_ALL_KEY,
    group: "homeassistant",
    labelKey: "profile.haUnavailableAll",
    hintKey: "profile.haUnavailableAllHint",
    defaultEnabled: false,
  },
];
