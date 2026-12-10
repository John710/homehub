import pkg from "../../package.json";

export const APP_VERSION = pkg.version;

/** The project the releases come from. A fork changes this line and its own name follows. */
export const REPOSITORY = "John710/homehub";

export const REPOSITORY_URL = `https://github.com/${REPOSITORY}`;

/** Where a reader reports a problem; the profile menu links to it. */
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;
