/** Account-security watchers share persistent watermarks and receive their admin audience. */
import { asc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { account, session, user } from "@/db/schema";
import { type NewNotification, notifyUser } from "@/lib/notify";
import { describeUserAgent, loginFingerprint } from "@/lib/notify-rules";
import { getNotifyState, setNotifyState } from "@/lib/notify-state";

const ALL_CHANNELS: NewNotification["channels"] = ["bell", "push", "shoutrrr"];

export function createSecurityWatchers(notifyAdmins: (input: NewNotification) => Promise<void>) {
  /** New accounts since the watermark ring the administrators; the first tick only seeds it. */
  async function watchNewUsers(): Promise<void> {
    const key = "security:users";
    const prev = await getNotifyState<{ at?: number; idsAt?: string[] }>(key);
    const now = Math.floor(Date.now() / 1000) * 1000;
    if (!prev?.at) {
      const current = await db
        .select({ id: user.id })
        .from(user)
        .where(gte(user.createdAt, new Date(now)));
      await setNotifyState(key, { at: now, idsAt: current.map((row) => row.id) });
      return;
    }
    const fresh = await db
      .select({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt })
      .from(user)
      .where(gte(user.createdAt, new Date(Math.floor(prev.at / 1000) * 1000)))
      .orderBy(asc(user.createdAt), asc(user.id));
    for (const created of fresh) {
      if (created.createdAt.getTime() === prev.at && prev.idsAt?.includes(created.id)) continue;
      await notifyAdmins({
        type: "security_new_user",
        titleKey: "notifications.items.securityNewUser",
        bodyKey: "notifications.items.securityNewUserBody",
        params: { name: created.name, email: created.email },
        dedupeKey: `user:${created.id}`,
        channels: ALL_CHANNELS,
      });
    }
    if (fresh.length > 0) {
      const at = fresh[fresh.length - 1].createdAt.getTime();
      await setNotifyState(key, {
        at,
        idsAt: fresh.filter((row) => row.createdAt.getTime() === at).map((row) => row.id),
      });
    }
  }

  /** A sign-in from an ip/device the user has never signed in with. */
  async function watchNewLogins(): Promise<void> {
    const key = "security:logins";
    const prev = await getNotifyState<{
      at?: number;
      seen?: Record<string, string[]>;
    }>(key);
    const now = Math.floor(Date.now() / 1000) * 1000;
    if (!prev?.at) {
      // Seed with every fingerprint the existing sessions carry: they are history, not news.
      const existing = await db
        .select({
          userId: session.userId,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
        })
        .from(session);
      const seen: Record<string, string[]> = {};
      for (const row of existing) {
        let list = seen[row.userId];
        if (!list) {
          list = [];
          seen[row.userId] = list;
        }
        const fingerprint = loginFingerprint(row.ipAddress, row.userAgent);
        if (!list.includes(fingerprint)) list.push(fingerprint);
      }
      await setNotifyState(key, { at: now, seen });
      return;
    }

    const fresh = await db
      .select({
        userId: session.userId,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
      })
      .from(session)
      .where(gte(session.createdAt, new Date(Math.floor(prev.at / 1000) * 1000)))
      .orderBy(asc(session.createdAt), asc(session.id));
    const seen: Record<string, string[]> = prev.seen ?? {};
    let changed = false;
    for (const login of fresh) {
      const fingerprint = loginFingerprint(login.ipAddress, login.userAgent);
      let list = seen[login.userId];
      if (!list) {
        list = [];
        seen[login.userId] = list;
      }
      if (list.includes(fingerprint)) continue;
      list.push(fingerprint);
      changed = true;
      await notifyUser(login.userId, {
        type: "security_new_login",
        titleKey: "notifications.items.securityNewLogin",
        bodyKey: "notifications.items.securityNewLoginBody",
        params: {
          device: describeUserAgent(login.userAgent),
          ip: login.ipAddress || "—",
        },
        dedupeKey: `login:${login.userId}:${fingerprint}`,
        channels: ALL_CHANNELS,
      });
    }
    const watermark =
      fresh.length > 0
        ? Math.max(prev.at, ...fresh.map((row) => row.createdAt.getTime()))
        : prev.at;
    if (changed || watermark !== prev.at) await setNotifyState(key, { at: watermark, seen });
  }

  /** A credential account whose password was set again (its updatedAt moved). */
  async function watchPasswordChanges(): Promise<void> {
    const key = "security:passwords";
    const prev = await getNotifyState<{ stamps?: Record<string, number> }>(key);
    const rows = await db
      .select({ id: account.id, userId: account.userId, updatedAt: account.updatedAt })
      .from(account)
      .where(eq(account.providerId, "credential"));
    const stamps: Record<string, number> = {};
    for (const row of rows) stamps[row.id] = row.updatedAt.getTime();

    if (!prev?.stamps) {
      await setNotifyState(key, { stamps });
      return;
    }
    for (const row of rows) {
      const before = prev.stamps[row.id];
      if (before === undefined || before === stamps[row.id]) continue;
      await notifyUser(row.userId, {
        type: "security_password",
        titleKey: "notifications.items.securityPassword",
        bodyKey: "notifications.items.securityPasswordBody",
        params: {},
        dedupeKey: `password:${row.id}:${stamps[row.id]}`,
        channels: ALL_CHANNELS,
      });
    }
    await setNotifyState(key, { stamps });
  }

  /** Two-factor authentication switched off (the on→off edge; turning it on is the user's own doing). */
  async function watchTwoFactor(): Promise<void> {
    const key = "security:2fa";
    const prev = await getNotifyState<{ enabled?: Record<string, boolean> }>(key);
    const rows = await db
      .select({ id: user.id, twoFactorEnabled: user.twoFactorEnabled })
      .from(user);
    const enabled: Record<string, boolean> = {};
    for (const row of rows) enabled[row.id] = row.twoFactorEnabled ?? false;

    if (!prev?.enabled) {
      await setNotifyState(key, { enabled });
      return;
    }
    for (const row of rows) {
      if (prev.enabled[row.id] === true && enabled[row.id] === false) {
        await notifyUser(row.id, {
          type: "security_2fa",
          titleKey: "notifications.items.security2fa",
          bodyKey: "notifications.items.security2faBody",
          params: {},
          dedupeKey: `2fa-off:${row.id}:${Date.now()}`,
          channels: ALL_CHANNELS,
        });
      }
    }
    await setNotifyState(key, { enabled });
  }

  return { watchNewUsers, watchNewLogins, watchPasswordChanges, watchTwoFactor };
}
