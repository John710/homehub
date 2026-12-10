import { randomUUID } from "node:crypto";
import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { genericOAuth } from "better-auth/plugins";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { invite, user as userTable, verification } from "@/db/schema";
import { getRegistrationMode } from "@/lib/config";
import { env } from "@/lib/env";

/**
 * The first registered user becomes an administrator
 * (databaseHooks user.create.before).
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
  const row = await db
    .select({ value: verification.value })
    .from(verification)
    .where(
      and(eq(verification.identifier, pendingKey(email)), gt(verification.expiresAt, new Date())),
    )
    .get();
  return row?.value;
}

async function clearPendingInvite(email: string): Promise<void> {
  await db.delete(verification).where(eq(verification.identifier, pendingKey(email)));
}

/** An invite that can still be used. */
async function findUsableInvite(code: string) {
  const trimmed = code.trim();
  if (!trimmed) return null;
  const inv = await db.select().from(invite).where(eq(invite.code, trimmed)).get();
  if (!inv || inv.usedAt) return null;
  if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) return null;
  return inv;
}

/** Registration gate: open | invite | closed + the used-invite mark. */
const registrationGate: BetterAuthPlugin = {
  id: "registration-gate",
  hooks: {
    before: [
      {
        matcher: (ctx) => ctx.path === "/sign-up/email",
        handler: createAuthMiddleware(async (ctx) => {
          const mode = await getRegistrationMode();
          if (mode === "closed") {
            throw APIError.from("FORBIDDEN", {
              code: "REGISTRATION_CLOSED",
              message: "Регистрация закрыта",
            });
          }
          const body = (ctx.body ?? {}) as { email?: string; inviteCode?: string };
          if (mode === "invite") {
            // The first user is created without an invite: otherwise the gate does not let
            // you bring up the panel "from scratch" (there is no admin to issue an invite yet).
            const [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
            if (userCount > 0) {
              const inv = await findUsableInvite(body.inviteCode ?? "");
              if (!inv) {
                throw APIError.from("BAD_REQUEST", {
                  code: "INVALID_INVITE_CODE",
                  message: "Недействительный код приглашения",
                });
              }
              if (!body.email) {
                throw APIError.from("BAD_REQUEST", {
                  code: "EMAIL_REQUIRED",
                  message: "Email обязателен",
                });
              }
              await putPendingInvite(body.email, inv.code);
            }
          }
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
            discoveryUrl: OIDC_ISSUER,
            clientId: OIDC_CLIENT_ID,
            clientSecret: OIDC_CLIENT_SECRET,
            scopes: ["openid", "profile", "email"],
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
  database: drizzleAdapter(db, { provider: "sqlite", usePlural: false }),
  emailAndPassword: {
    enabled: true,
  },
  session: {
    cookieCache: { enabled: true, maxAge: 5 * 60 },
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
          let role = "user";
          const pendingCode = await getPendingInvite(email);
          if (pendingCode) {
            const inv = await findUsableInvite(pendingCode);
            if (inv) role = inv.role;
          }
          const [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
          if (userCount === 0) role = "admin";
          return { data: { ...userRecord, role } };
        },
      },
    },
  },
  plugins: [registrationGate, ...(oidcPlugin ? [oidcPlugin] : [])],
});

export type Session = typeof auth.$Infer.Session;
