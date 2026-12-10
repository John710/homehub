import { createAuthClient } from "better-auth/react";

/**
 * better-auth client for the browser. We do not set baseURL: the panel and the API live
 * on the same origin, so better-fetch uses the relative /api/auth.
 */
export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession } = authClient;
