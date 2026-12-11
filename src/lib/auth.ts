import { randomUUID } from "node:crypto";
import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { genericOAuth, twoFactor } from "better-auth/plugins";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { db, dialect } from "@/db";
import { invite, user as userTable, verification } from "@/db/schema";
import { env } from "@/lib/env";
import { canCreateAccount, oidcDiscoveryUrl, oidcProfileName } from "@/lib/oidc";

/**
 * The first registered user becomes an administrator
 * (databaseHooks user.create.before).
 *
 * Accounts are created only by the first-run setup or from an invite: there is no public
 * sign-up. This mirrors familee.
 *
 * The invite role is passed from the registration before-hook (where the code is known)
 * into databaseHooks through the `verification` table
 * (identifier = `homehub:invite:<email>`). This used to be a process-local Map:
 * it was lost on process restart and accumulated expired entries.
 * The "used" mark is made in the plugin's after-hook on /sign-up/email —
 * databaseHooks user.create.after in better-auth 1.7.30, in a Next.js production build,
 * is not called (the after-commit hook queue is not flushed).
 */
const PENDING_PREFIX = "homehub:invite:";
const PENDING_TTL_MS = 10 * 60 * 1000;

function pendingKey(email: string): string {
  return `${PENDING_PREFIX}${email.toLowerCase()}`;
}

/** Remembers the confirmed invite until the user is created. */
async function putPendingInvite(email: string, code: string): Promise<void> {
  const key = pendingKey(email);
  const now = new Date();
  await db.delete(verification).where(eq(verification.identifier, key));
  await db.insert(verification).values({
    id: randomUUID(),
    identifier: key,
    value: code,
    expiresAt: new Date(now.getTime() + PENDING_TTL_MS),
    createdAt: now,
    updatedAt: now,
  });
}

async function getPendingInvite(email: string): Promise<string | undefined> {
  const [row] = await db
    .select({ value: verification.value })
    .from(verification)
    .where(
      and(eq(verification.identifier, pendingKey(email)), gt(verification.expiresAt, new Date())),
    )
    .limit(1);
  return row?.value;
}

async function clearPendingInvite(email: string): Promise<void> {
  await db.delete(verification).where(eq(verification.identifier, pendingKey(email)));
}

/** An invite that can still be used. */
async function findUsableInvite(code: string) {
  const trimmed = code.trim();
  if (!trimmed) return null;
  const [inv] = await db.select().from(invite).where(eq(invite.code, trimmed)).limit(1);
  if (!inv || inv.usedAt) return null;
  if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) return null;
  return inv;
}

/** Registration gate: the first-run setup or a valid invite. */
const registrationGate: BetterAuthPlugin = {
  id: "registration-gate",
  hooks: {
    before: [
      {
        matcher: (ctx) => ctx.path === "/sign-up/email",
        handler: createAuthMiddleware(async (ctx) => {
          const body = (ctx.body ?? {}) as { email?: string; inviteCode?: string };
          const [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
          // The first user is created without an invite: this is the first-run setup
          // (there is no admin to issue an invite yet).
          if (userCount === 0) return;
          const inv = await findUsableInvite(body.inviteCode ?? "");
          if (!inv) {
            throw APIError.from("BAD_REQUEST", {
              code: "INVALID_INVITE_CODE",
              message: "Invalid invitation code",
            });
          }
          if (!body.email) {
            throw APIError.from("BAD_REQUEST", {
              code: "EMAIL_REQUIRED",
              message: "Email is required",
            });
          }
          await putPendingInvite(body.email, inv.code);
        }),
      },
    ],
    after: [
      {
        matcher: (ctx) => ctx.path === "/sign-up/email",
        handler: createAuthMiddleware(async (ctx) => {
          const newUser = ctx.context.newSession?.user;
          const email = newUser?.email;
          if (!newUser || !email) return;
          const code = await getPendingInvite(email);
          if (!code) return;
          // Atomically: the code is marked used only if it is still free.
          await db
            .update(invite)
            .set({ usedBy: newUser.id, usedAt: new Date() })
            .where(and(eq(invite.code, code), isNull(invite.usedAt)));
          await clearPendingInvite(email);
        }),
      },
    ],
  },
};

const { OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET } = env;

const oidcPlugin =
  OIDC_ISSUER && OIDC_CLIENT_ID && OIDC_CLIENT_SECRET
    ? genericOAuth({
        config: [
          {
            providerId: "oidc",
            name: "OIDC",
            // OIDC_ISSUER is the provider's base issuer URL; better-auth wants
            // the discovery document URL, derived in lib/oidc.ts. The callback
            // to register at the provider is `<BASE_URL>/api/auth/callback/oidc`.
            discoveryUrl: oidcDiscoveryUrl(OIDC_ISSUER),
            clientId: OIDC_CLIENT_ID,
            clientSecret: OIDC_CLIENT_SECRET,
            scopes: ["openid", "profile", "email"],
            // The user name is mandatory locally, but providers vary in which
            // profile claims they send; fall back like Anchor does.
            mapProfileToUser: (profile) => {
              const name = oidcProfileName(profile);
              return name ? { name } : {};
            },
          },
        ],
      })
    : undefined;

const trustedOrigins = env.TRUSTED_ORIGINS.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const auth = betterAuth({
  baseURL: env.BASE_URL,
  trustedOrigins,
  secret: env.AUTH_SECRET,
  database: drizzleAdapter(db, { provider: dialect, usePlural: false }),
  emailAndPassword: {
    enabled: true,
  },
  session: {
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  account: {
    accountLinking: {
      enabled: true,
      // Local accounts are created by invite, without local email
      // verification, so requiring it would block every invited user's
      // first OIDC sign-in. Implicit linking instead trusts the provider's
      // `email_verified` claim alone (better-auth does not accept an
      // unverified provider email for an untrusted provider). Weaker
      // "trusted provider" linking for "oidc" is deliberately not enabled:
      // it would also link accounts whose email the provider never verified.
      requireLocalEmailVerified: false,
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (userRecord) => {
          const email = "email" in userRecord ? String(userRecord.email) : "";
          const pendingCode = await getPendingInvite(email);
          const inv = pendingCode ? await findUsableInvite(pendingCode) : null;
          const [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
          // The single choke point for account creation. The registration
          // gate above only sees /sign-up/email; an OIDC callback creates the
          // user without passing that endpoint, so without this check anyone
          // the identity provider lets in would get an account invite-free.
          // The first user (setup form or first OIDC sign-in) becomes the
          // administrator; afterwards a valid invite is required. Signing in
          // to an existing account never reaches this hook, so OIDC sign-in
          // and verified-email linking keep working for invited users.
          if (!canCreateAccount(userCount, inv?.role ?? null)) {
            throw APIError.from("FORBIDDEN", {
              code: "REGISTRATION_CLOSED",
              message: "Registration is closed: an invitation is required",
            });
          }
          let role = inv?.role ?? "user";
          if (userCount === 0) role = "admin";
          return { data: { ...userRecord, role } };
        },
      },
    },
  },
  plugins: [
    registrationGate,
    // TOTP second factor for password sign-ins. The plugin challenges only
    // the credential sign-in endpoints, so OIDC sign-ins rely on the
    // provider's own login instead; allowPasswordless lets an OIDC-only
    // account manage 2FA without a password it does not have.
    twoFactor({ issuer: "HomeHub", allowPasswordless: true }),
    ...(oidcPlugin ? [oidcPlugin] : []),
  ],
});

export type Session = typeof auth.$Infer.Session;
