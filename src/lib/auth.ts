import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { genericOAuth, twoFactor, username } from "better-auth/plugins";
import { and, count, eq } from "drizzle-orm";
import { db, dialect, schema } from "@/db";
import { invite, user as userTable } from "@/db/schema";
import {
  ACCOUNT_LOGIN_MAX,
  ACCOUNT_LOGIN_MIN,
  hasAccountLoginCharacters,
  isAccountLogin,
  matchesInvitationEmail,
  normalizeAccountEmail,
} from "@/lib/account-login";
import {
  accountEmailOptions,
  accountMailEnabled,
  accountVerification,
  sendAccountMail,
} from "@/lib/account-mail";
import { acquireDbLock } from "@/lib/db-lock";
import { env } from "@/lib/env";
import type { InviteCreation } from "@/lib/invite-lease";
import { inviteCreationGuard, inviteLease } from "@/lib/invite-store";
import { canCreateAccount } from "@/lib/oidc";
import { oidcDiscoveryUrl, oidcProfileName } from "@/lib/oidc-profile";
import { hasPasswordCredential } from "@/lib/password-credential";
import { NEW_PASSWORD_MAX, NEW_PASSWORD_MIN } from "@/lib/profile-contract";
import { proxyIpOptions } from "@/lib/proxy-ip";

/** Invite leases reserve a code atomically across concurrent requests and database dialects. */
type InviteContext = {
  homehubInviteCode?: string;
  homehubInviteCreation?: InviteCreation<string, string>;
  homehubSetupRelease?: () => Promise<void>;
};

async function fenceInviteUser(userId: string, context: unknown) {
  const state = (context as InviteContext | undefined)?.homehubInviteCreation;
  if (state && !(await inviteCreationGuard.fence(state, userId))) {
    throw APIError.from("FORBIDDEN", {
      code: "INVALID_INVITE_CODE",
      message: "Invitation is already being used",
    });
  }
}

/** An invite that can still be used. */
async function findUsableInvite(code: string) {
  const trimmed = code.trim();
  if (!trimmed) return null;
  const [inv] = await db.select().from(invite).where(eq(invite.code, trimmed)).limit(1);
  if (!inv || inv.usedAt) return null;
  if (inv.expiresAt && inv.expiresAt.getTime() <= Date.now()) return null;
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
          const body = (ctx.body ?? {}) as {
            email?: unknown;
            inviteCode?: unknown;
            name?: unknown;
            username?: unknown;
          };
          if (typeof body.name !== "string" || !body.name.trim()) {
            throw APIError.from("BAD_REQUEST", {
              code: "NAME_REQUIRED",
              message: "Name is required",
            });
          }
          if (typeof body.username !== "string" || !isAccountLogin(body.username)) {
            throw APIError.from("BAD_REQUEST", {
              code: "INVALID_USERNAME",
              message: "Invalid username",
            });
          }
          if (typeof body.email !== "string" || !normalizeAccountEmail(body.email)) {
            throw APIError.from("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Invalid email" });
          }
          const [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
          // The first user is created without an invite: this is the first-run setup
          // (there is no admin to issue an invite yet).
          if (userCount === 0) return;
          const inv = await findUsableInvite(
            typeof body.inviteCode === "string" ? body.inviteCode : "",
          );
          if (!inv) {
            throw APIError.from("BAD_REQUEST", {
              code: "INVALID_INVITE_CODE",
              message: "Invalid invitation code",
            });
          }
          if (!matchesInvitationEmail(inv.email, body.email)) {
            throw APIError.from("FORBIDDEN", {
              code: "INVITATION_EMAIL_MISMATCH",
              message: "This invitation was issued to a different email address",
            });
          }
          (ctx.context as InviteContext).homehubInviteCode = inv.code;
        }),
      },
    ],
    after: [
      {
        matcher: () => true,
        handler: createAuthMiddleware(async (ctx) => {
          const release = (ctx.context as InviteContext).homehubSetupRelease;
          if (release) {
            await release();
            delete (ctx.context as InviteContext).homehubSetupRelease;
          }
          const state = (ctx.context as InviteContext).homehubInviteCreation;
          if (state) {
            await inviteCreationGuard.settle(state);
            delete (ctx.context as InviteContext).homehubInviteCreation;
          }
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
  ...(accountMailEnabled ? { emailVerification: accountVerification } : {}),
  emailAndPassword: {
    ...(accountMailEnabled
      ? {
          revokeSessionsOnPasswordReset: true,
          sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) =>
            sendAccountMail(user.email, url, "reset"),
        }
      : {}),
    minPasswordLength: NEW_PASSWORD_MIN,
    maxPasswordLength: NEW_PASSWORD_MAX,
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
    changeEmail: accountEmailOptions,
    additionalFields: {
      locale: { type: "string", required: false, input: false },
      bootstrapKey: { type: "string", required: false, input: false, returned: false },
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (
        ctx.path === "/change-email" &&
        (typeof ctx.body?.newEmail !== "string" || !normalizeAccountEmail(ctx.body.newEmail))
      ) {
        throw APIError.from("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Invalid email" });
      }
      if (ctx.path === "/unlink-account" && typeof ctx.body?.accountId === "string") {
        const session = await getSessionFromCtx(ctx);
        if (session) {
          const userId = session.user.id;
          const accounts = schema.account;
          const [target] = await db
            .select({ provider: accounts.providerId })
            .from(accounts)
            .where(and(eq(accounts.id, ctx.body.accountId), eq(accounts.userId, userId)))
            .limit(1);
          if (target?.provider === "oidc" && !(await hasPasswordCredential(userId))) {
            throw APIError.from("FORBIDDEN", {
              code: "PASSWORD_CREDENTIAL_REQUIRED",
              message: "A password credential is required before unlinking OIDC",
            });
          }
        }
      }
    }),
  },
  databaseHooks: {
    account: {
      create: {
        before: async (account, ctx) => {
          await fenceInviteUser(account.userId, ctx?.context);
          return { data: account };
        },
      },
    },
    session: {
      create: {
        before: async (session, ctx) => {
          await fenceInviteUser(session.userId, ctx?.context);
          return { data: session };
        },
      },
    },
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
            if (!matchesInvitationEmail(inv.email, userRecord.email)) {
              throw APIError.from("FORBIDDEN", {
                code: "INVITATION_EMAIL_MISMATCH",
                message: "This invitation was issued to a different email address",
              });
            }
            const claim = await inviteLease.reserve(inv.id);
            if (!claim)
              throw APIError.from("FORBIDDEN", {
                code: "INVALID_INVITE_CODE",
                message: "Invitation is already being used",
              });
            (context.context as InviteContext).homehubInviteCreation = {
              claim,
              identity: userRecord.email,
            };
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
          const state = inviteContext?.homehubInviteCreation;
          if (!state) return;
          if (!state.rejected) await fenceInviteUser(createdUser.id, inviteContext);
          await inviteCreationGuard.settle(state);
          delete inviteContext.homehubInviteCreation;
        },
      },
    },
  },
  plugins: [
    username({
      minUsernameLength: ACCOUNT_LOGIN_MIN,
      maxUsernameLength: ACCOUNT_LOGIN_MAX,
      usernameValidator: hasAccountLoginCharacters,
    }),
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
