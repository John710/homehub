import { twoFactorClient, usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/**
 * better-auth client for the browser. We do not set baseURL: the panel and the API live
 * on the same origin, so better-fetch uses the relative /api/auth.
 * The two-factor client plugin adds the `twoFactor.*` methods (enable, verifyTotp,
 * backup codes); the social/OIDC sign-in is the standard core client API in 1.7.
 */
export const authClient = createAuthClient({
  plugins: [usernameClient(), twoFactorClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
