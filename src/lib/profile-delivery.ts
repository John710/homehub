/** HomeHub SQL, authorization and translated test payloads for delivery settings. */
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, writeBatch } from "@/db";
import { pushSubscription, user } from "@/db/schema";
import { translateServerMessage } from "@/i18n/server-messages";
import { encryptSecret } from "@/lib/crypto";
import { withDbLock } from "@/lib/db-lock";
import { notifyUser } from "@/lib/notify";
import { profileApi } from "@/lib/profile";
import { ProfileError } from "@/lib/profile-contract";
import { createProfileDeliveryApi } from "@/lib/profile-delivery-api";
import { createDeliveryStore } from "@/lib/profile-delivery-store";
import { sendPushToAll } from "@/lib/push";
import { sendShoutrrr } from "@/lib/shoutrrr";
import { assertUrlAllowed } from "@/lib/ssrf";

const owned = (id: string, endpoint: string) =>
  and(eq(pushSubscription.userId, id), eq(pushSubscription.endpoint, endpoint));

export const deliveryStore = createDeliveryStore<string>({
  async settings(id) {
    const [row] = await db
      .select({
        publicKey: user.vapidPublicKey,
        privateKey: user.vapidPrivateKey,
        subject: user.vapidSubject,
        targets: user.shoutrrrUrl,
      })
      .from(user)
      .where(eq(user.id, id))
      .limit(1);
    return row;
  },
  async subscribed(id, endpoint) {
    const [row] = await db
      .select({ id: pushSubscription.id })
      .from(pushSubscription)
      .where(owned(id, endpoint))
      .limit(1);
    return Boolean(row);
  },
  rotate: (id, keys) =>
    writeBatch([
      db
        .update(user)
        .set({
          vapidPublicKey: keys.publicKey,
          vapidPrivateKey: keys.privateKey,
          vapidSubject: keys.subject,
          updatedAt: new Date(),
        })
        .where(eq(user.id, id)),
      db.delete(pushSubscription).where(eq(pushSubscription.userId, id)),
    ]),
  async putSubscription(owner, { endpoint, keys }) {
    const values = { p256Dh: keys.p256dh, auth: keys.auth };
    const [row] = await db
      .select({ userId: pushSubscription.userId })
      .from(pushSubscription)
      .where(eq(pushSubscription.endpoint, endpoint))
      .limit(1);
    if (row && row.userId !== owner) throw new ProfileError(409);
    if (row) {
      await db.update(pushSubscription).set(values).where(owned(owner, endpoint));
    } else {
      await db.insert(pushSubscription).values({
        ...values,
        endpoint,
        userId: owner,
        id: randomUUID(),
        createdAt: new Date(),
      });
    }
  },
  async dropSubscription(id, endpoint) {
    await db.delete(pushSubscription).where(owned(id, endpoint));
  },
  async setTargets(id, encrypted) {
    await db
      .update(user)
      .set({ shoutrrrUrl: encrypted, updatedAt: new Date() })
      .where(eq(user.id, id));
  },
  encrypt: encryptSecret,
  checkEndpoint: assertUrlAllowed,
  locked: (id, operation) => withDbLock("delivery:" + id, operation),
  async testBell(id) {
    await notifyUser(id, {
      type: "test",
      titleKey: "suiteDeliveryTest.title",
      bodyKey: "suiteDeliveryTest.bell",
      href: "/",
      channels: ["bell"],
    });
  },
  async testPush(id) {
    return sendPushToAll(
      id,
      JSON.stringify({
        title: await translateServerMessage("suiteDeliveryTest.title"),
        body: await translateServerMessage("suiteDeliveryTest.push"),
        tag: "test",
        data: { url: "/" },
      }),
    );
  },
  async testTargets(value) {
    await sendShoutrrr(value, {
      title: await translateServerMessage("suiteDeliveryTest.title"),
      message: await translateServerMessage("suiteDeliveryTest.shoutrrr"),
    });
  },
});

export const profileDeliveryApi = createProfileDeliveryApi<string>({
  profile: profileApi,
  owner: String,
  ...deliveryStore,
});
