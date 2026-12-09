import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { genericOAuth } from "better-auth/plugins";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { invite, user as userTable } from "@/db/schema";
import { env } from "@/lib/env";

/**
 * Первый зарегистрированный пользователь становится администратором
 * (databaseHooks user.create.before).
 *
 * Роль приглашения передаётся из before-хука регистрации (где известен код)
 * в databaseHooks через process-local Map по e-mail; отметка "использовано"
 * делается в after-хуке плагина на /sign-up/email — databaseHooks
 * user.create.after в better-auth 1.7.30 в production-сборке Next.js не
 * вызывается (очередь after-commit-хуков не сбрасывается).
 * Контекст: single-процессная схема SQLite. TODO: перенести на события.
 */
type PendingInvite = { role: string; code: string; createdAt: number };
const pendingInvites = new Map<string, PendingInvite>();
const PENDING_TTL_MS = 10 * 60 * 1000;

/** Чтение без удаления — используется в user.create.before (назначение роли). */
function getPendingInvite(email: string): PendingInvite | undefined {
  const key = email.toLowerCase();
  const pending = pendingInvites.get(key);
  if (!pending) return undefined;
  if (Date.now() - pending.createdAt > PENDING_TTL_MS) return undefined;
  return pending;
}

/** Чтение + удаление — используется в after-хуке (отметка used). */
function consumePendingInvite(email: string): PendingInvite | undefined {
  const pending = getPendingInvite(email);
  pendingInvites.delete(email.toLowerCase());
  return pending;
}

async function validateInviteCode(code: string): Promise<PendingInvite | null> {
  const trimmed = code.trim();
  if (!trimmed) return null;
  const inv = await db.select().from(invite).where(eq(invite.code, trimmed)).get();
  if (!inv) return null;
  if (inv.usedAt) return null;
  if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) return null;
  return { role: inv.role, code: inv.code, createdAt: Date.now() };
}

/** Гейт регистрации: open | invite | closed + отметка использованного инвайта. */
const registrationGate: BetterAuthPlugin = {
  id: "registration-gate",
  hooks: {
    before: [
      {
        matcher: (ctx) => ctx.path === "/sign-up/email",
        handler: createAuthMiddleware(async (ctx) => {
          const mode = env.REGISTRATION_MODE;
          if (mode === "closed") {
            throw APIError.from("FORBIDDEN", {
              code: "REGISTRATION_CLOSED",
              message: "Регистрация закрыта",
            });
          }
          const body = (ctx.body ?? {}) as { email?: string; inviteCode?: string };
          if (mode === "invite") {
            const pending = await validateInviteCode(body.inviteCode ?? "");
            if (!pending) {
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
            pendingInvites.set(body.email.toLowerCase(), pending);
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
          const pending = consumePendingInvite(email);
          if (pending) {
            await db
              .update(invite)
              .set({ usedBy: newUser.id, usedAt: new Date() })
              .where(eq(invite.code, pending.code));
          }
        }),
      },
    ],
  },
};

const oidcEnabled = Boolean(env.OIDC_ISSUER && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET);

export const auth = betterAuth({
  baseURL: env.BASE_URL,
  secret: env.AUTH_SECRET,
  trustFutureOrigins: true,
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
          const pending = getPendingInvite(email);
          if (pending) role = pending.role;
          const [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
          if (userCount === 0) role = "admin";
          return { data: { ...userRecord, role } };
        },
      },
    },
  },
  plugins: [
    registrationGate,
    ...(oidcEnabled
      ? [
          genericOAuth({
            config: [
              {
                providerId: "oidc",
                name: "OIDC",
                discoveryUrl: env.OIDC_ISSUER!,
                clientId: env.OIDC_CLIENT_ID!,
                clientSecret: env.OIDC_CLIENT_SECRET!,
                scopes: ["openid", "profile", "email"],
              },
            ],
          }),
        ]
      : []),
  ],
});

export type Session = typeof auth.$Infer.Session;
