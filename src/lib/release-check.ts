import { APP_VERSION, REPOSITORY } from "@/lib/app-version";
import { createReleaseClient } from "@/lib/release-client";
export const fetchLatestReleaseVersion = createReleaseClient({
  repository: REPOSITORY,
  userAgent: `homehub/${APP_VERSION}`,
});
