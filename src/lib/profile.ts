import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { locales } from "@/i18n/routing";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { createAvatarStore } from "@/lib/avatar-store";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { hasPasswordCredential } from "@/lib/password-credential";
import { createProfileApi } from "@/lib/profile-api";
import { avatarsDir } from "@/lib/uploads";

const users = schema.user;
const avatars = createAvatarStore(avatarsDir);
export const profileApi = createProfileApi({
  locales,
  avatar: avatars,
  origin: rejectUntrustedMutation,
  hasPassword: hasPasswordCredential,
  async actor(request) {
    const session = await auth.api.getSession({ headers: request.headers });
    return session ? session.user.id : null;
  },
  async read(id) {
    const [row] = await db
      .select({
        id: users.id,
        name: users.name,
        username: users.username,
        displayUsername: users.displayUsername,
        email: users.email,
        image: users.image,
        locale: users.locale,
      })
      .from(users)
      .where(eq(users.id, String(id)))
      .limit(1);
    return row ? { ...row } : null;
  },
  async update(id, input) {
    const { locale, ...rest } = input;
    delete rest.clearLegacyAvatar;
    await db
      .update(users)
      .set({ ...rest, ...(locale === undefined ? {} : { locale: locale }), updatedAt: new Date() })
      .where(eq(users.id, String(id)));
  },
  error: async (_request, status) =>
    Response.json(
      await apiErrorBody(
        status === 401
          ? "UNAUTHORIZED"
          : status === 403
            ? "FORBIDDEN"
            : status === 404
              ? "NOT_FOUND"
              : status < 500
                ? "VALIDATION"
                : "INTERNAL",
      ),
      { status },
    ),
});

import { oidcEnabled, oidcProviderName } from "@/lib/env";
import { createProfileAuthApi, type ProfileAuthApi } from "@/lib/profile-auth-api";
export const profileAuthApi = createProfileAuthApi({
  profile: profileApi,
  api: auth.api as unknown as ProfileAuthApi,
  providerName: oidcEnabled ? oidcProviderName : null,
  hasPassword: hasPasswordCredential,
  async twoFactorEnabled(id) {
    const [row] = await db
      .select({ enabled: users.twoFactorEnabled })
      .from(users)
      .where(eq(users.id, String(id)))
      .limit(1);
    return !!row?.enabled;
  },
});

import { randomUUID } from "node:crypto";
import { and, desc } from "drizzle-orm";
import { insertReturning } from "@/db/helpers";
import { affectedRows } from "@/lib/db-result";
import { createProfileKeyApi } from "@/lib/profile-key-api";

const keys = schema.apiKey;
export const profileKeyApi = createProfileKeyApi({
  profile: profileApi,
  token: { prefix: "hh_" },
  async list(owner) {
    return db
      .select({
        id: keys.id,
        name: keys.name,
        last4: keys.last4,
        createdAt: keys.createdAt,
        lastUsedAt: keys.lastUsedAt,
      })
      .from(keys)
      .where(eq(keys.userId, String(owner)))
      .orderBy(desc(keys.createdAt));
  },
  async create(owner, record) {
    return insertReturning(
      keys,
      { id: randomUUID(), ...record, userId: String(owner), createdAt: new Date() },
      keys.id,
    );
  },
  async remove(owner, id) {
    if (!/^[a-f0-9-]{36}$/i.test(id)) return false;
    return (
      affectedRows(
        await db.delete(keys).where(and(eq(keys.id, id), eq(keys.userId, String(owner)))),
      ) > 0
    );
  },
});
