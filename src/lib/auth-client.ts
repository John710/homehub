import { createAuthClient } from "better-auth/react";

/**
 * Клиент better-auth для браузера. baseURL не задаём: панель и API живут
 * на одном origin, поэтому better-fetch использует относительный /api/auth.
 */
export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession } = authClient;
