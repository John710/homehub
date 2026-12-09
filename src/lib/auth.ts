import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { oidcProvider } from "better-auth/plugins";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { invite, user as userTable } from "@/db/schema";
import { env } from "@/lib/env";

/**
 * Первый зарегистрированный пользователь становится администратором.
 * Роль приглашения (admin/user) передаётся из хука "signUp.email" в
 * databaseHooks через process-local Map по e-mail — single-процессная схема
 * SQLite. TODO: при усложнении перенести на better-auth events.
 */
type PendingInvite = { role: string; code: string; createdAt: number };
const pendingInvites = new Map<string, PendingInvite>();
const PENDING_TTL_MS = 10 * 60 * 1000;

function takePendingInvite(email: string): PendingInvite | undefined {
  const key = email.toLowerCase();
  const pending = pendingInvites.get(key);
  pendingInvites.delete(key);
  if (!pending) return undefined;
  if (Date.now() - pending.createdAt > PENDING_TTL_MS) return undefined;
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
          const pending = takePendingInvite(email);
          if (pending) role = pending.role;
          const [{ value: userCount }] = await db.select({ value: count() }).from(userTable);
          if (userCount === 0) role = "admin";
          return { data: { ...userRecord, role } };
        },
        after: async (createdUser) => {
          const email = "email" in createdUser ? String(createdUser.email) : "";
          const pending = takePendingInvite(email);
          if (pending) {
            await db
              .update(invite)
              .set({ usedBy: "id" in createdUser ? String(createdUser.id) : undefined, usedAt: new Date() })
              .where(eq(invite.code, pending.code));
          }
        },
      },
    },
  },
  hooks: {
    before: {
      // Гейт регистрации: open | invite | closed.
      "signUp.email": async (ctx) => {
        const mode = env.REGISTRATION_MODE;
        if (mode === "closed") {
          throw new APIError("FORBIDDEN", { message: "Регистрация закрыта" });
        }
        const body = ctx.body as { email?: string; inviteCode?: string };
        if (mode === "invite") {
          const pending = await validateInviteCode(body.inviteCode ?? "");
          if (!pending) {
            throw new APIError("BAD_REQUEST", { message: "Недействительный код приглашения" });
          }
          if (!body.email) {
            throw new APIError("BAD_REQUEST", { message: "Email обязателен" });
          }
          pendingInvites.set(body.email.toLowerCase(), pending);
        }
      },
    },
  },
  plugins: oidcEnabled
    ? [
        oidcProvider({
          issuer: env.OIDC_ISSUER!,
          clientId: env.OIDC_CLIENT_ID!,
          clientSecret: env.OIDC_CLIENT_SECRET!,
        }),
      ]
    : [],
});

export type Session = typeof auth.$Infer.Session;
