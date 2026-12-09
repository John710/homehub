import { randomUUID } from "node:crypto";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { genericOAuth } from "better-auth/plugins";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { invite, user as userTable, verification } from "@/db/schema";
import { env } from "@/lib/env";

/**
 * Первый зарегистрированный пользователь становится администратором
 * (databaseHooks user.create.before).
 *
 * Роль приглашения передаётся из before-хука регистрации (где известен код)
 * в databaseHooks через таблицу `verification`
 * (identifier = `homehub:invite:<email>`). Раньше это был process-local Map:
 * он терялся при перезапуске процесса и накапливал просроченные записи.
 * Отметка «использовано» делается в after-хуке плагина на /sign-up/email —
 * databaseHooks user.create.after в better-auth 1.7.30 в production-сборке
 * Next.js не вызывается (очередь after-commit-хуков не сбрасывается).
 */
const PENDING_PREFIX = "homehub:invite:";
const PENDING_TTL_MS = 10 * 60 * 1000;

function pendingKey(email: string): string {
  return `${PENDING_PREFIX}${email.toLowerCase()}`;
}

/** Запоминает подтверждённый инвайт до создания пользователя. */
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
    .where(and(eq(verification.identifier, pendingKey(email)), gt(verification.expiresAt, new Date())))
    .get();
  return row?.value;
}

async function clearPendingInvite(email: string): Promise<void> {
  await db.delete(verification).where(eq(verification.identifier, pendingKey(email)));
}

/** Инвайт, который ещё можно использовать. */
async function findUsableInvite(code: string) {
  const trimmed = code.trim();
  if (!trimmed) return null;
  const inv = await db.select().from(invite).where(eq(invite.code, trimmed)).get();
  if (!inv || inv.usedAt) return null;
  if (inv.expiresAt && inv.expiresAt.getTime() < Date.now()) return null;
  return inv;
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
          // Атомарно: код помечается использованным, только если он ещё свободен.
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

const oidcEnabled = Boolean(env.OIDC_ISSUER && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET);

export const auth = betterAuth({
  baseURL: env.BASE_URL,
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
