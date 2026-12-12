import { randomUUID } from "node:crypto";
import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { genericOAuth, twoFactor } from "better-auth/plugins";
import { and, count, eq, gt, isNull, lt, or } from "drizzle-orm";
import { db, dialect } from "@/db";
import { invite, user as userTable } from "@/db/schema";
import { acquireDbLock } from "@/lib/db-lock";
import { env } from "@/lib/env";
import { canCreateAccount, oidcDiscoveryUrl, oidcProfileName } from "@/lib/oidc";
import { proxyIpOptions } from "@/lib/proxy-ip";

/** Invite leases reserve a code atomically across concurrent requests and database dialects. */
type InviteClaim = { id: string; token: string };
type InviteContext = {
  homehubInviteCode?: string;
  homehubInviteClaim?: InviteClaim;
  homehubSetupRelease?: () => Promise<void>;
};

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
          (ctx.context as InviteContext).homehubInviteCode = inv.code;
        }),
      },
    ],
    after: [
      {
        matcher: (ctx) => ctx.path === "/sign-up/email",
        handler: createAuthMiddleware(async (ctx) => {
          const release = (ctx.context as InviteContext).homehubSetupRelease;
          if (release) {
            await release();
            delete (ctx.context as InviteContext).homehubSetupRelease;
          }
          const claim = (ctx.context as InviteContext).homehubInviteClaim;
          if (!claim) return;
          const newUser = ctx.context.newSession?.user;
          await db
            .update(invite)
            .set({
              ...(newUser ? { usedBy: newUser.id, usedAt: new Date() } : {}),
              reservationToken: null,
              reservedUntil: null,
            })
            .where(and(eq(invite.id, claim.id), eq(invite.reservationToken, claim.token)));
          delete (ctx.context as InviteContext).homehubInviteClaim;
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
  advanced: { ipAddress: proxyIpOptions(env.TRUSTED_PROXIES) },
  baseURL: env.BASE_URL,
  trustedOrigins,
  secret: env.AUTH_SECRET,
  database: drizzleAdapter(db, { provider: dialect, usePlural: false }),
  emailAndPassword: {
    enabled: true,
  },
  session: {
    // Session revocation must apply on the next request, including cached cookies.
    cookieCache: { enabled: false },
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
      bootstrapKey: { type: "string", required: false, input: false, returned: false },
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
        before: async (userRecord, context) => {
          const code = (context?.context as InviteContext | undefined)?.homehubInviteCode ?? "";
          const inv = code ? await findUsableInvite(code) : null;
          let [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
          if (userCount === 0) {
            const release = await acquireDbLock("initial-setup");
            [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
            if (userCount > 0) {
              await release();
            } else if (context) {
              (context.context as InviteContext).homehubSetupRelease = release;
            } else {
              await release();
              throw APIError.from("FORBIDDEN", {
                code: "REGISTRATION_CLOSED",
                message: "Setup requires a request context",
              });
            }
          }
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
          if (inv && context) {
            const token = randomUUID();
            const now = new Date();
            await db
              .update(invite)
              .set({ reservationToken: token, reservedUntil: new Date(now.getTime() + 120_000) })
              .where(
                and(
                  eq(invite.id, inv.id),
                  isNull(invite.usedAt),
                  or(isNull(invite.expiresAt), gt(invite.expiresAt, now)),
                  or(isNull(invite.reservationToken), lt(invite.reservedUntil, now)),
                ),
              );
            const [reserved] = await db
              .select({ token: invite.reservationToken })
              .from(invite)
              .where(eq(invite.id, inv.id))
              .limit(1);
            if (reserved?.token !== token)
              throw APIError.from("FORBIDDEN", {
                code: "INVALID_INVITE_CODE",
                message: "Invitation is already being used",
              });
            (context.context as InviteContext).homehubInviteClaim = { id: inv.id, token };
          }
          let role = inv?.role ?? "user";
          if (userCount === 0) role = "admin";
          return {
            data: {
              ...userRecord,
              role,
              ...(userCount === 0 ? { bootstrapKey: "initial-admin" } : {}),
            },
          };
        },
        after: async (createdUser, context) => {
          const inviteContext = context?.context as InviteContext | undefined;
          if (inviteContext?.homehubSetupRelease) {
            await inviteContext.homehubSetupRelease();
            delete inviteContext.homehubSetupRelease;
          }
          const claim = inviteContext?.homehubInviteClaim;
          if (!claim) return;
          // Consume when the account exists, even if a later session/cookie step fails.
          await db
            .update(invite)
            .set({
              usedBy: createdUser.id,
              usedAt: new Date(),
              reservationToken: null,
              reservedUntil: null,
            })
            .where(and(eq(invite.id, claim.id), eq(invite.reservationToken, claim.token)));
          delete inviteContext.homehubInviteClaim;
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
