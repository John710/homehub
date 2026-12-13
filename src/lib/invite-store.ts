/** HomeHub adapter: UUID accounts and Date-mode invitation fields, without SQL RETURNING. */
import { and, eq } from "drizzle-orm";
import { db, dialect } from "@/db";
import { account, invite, schema, session, user as users } from "@/db/schema";
import { affectedRows } from "@/lib/db-result";
import {
  createInviteCreationGuard,
  createInviteLease,
  unreferencedUserWhere,
} from "@/lib/invite-lease";

export const inviteLease = createInviteLease<string, string>({
  columns: {
    id: invite.id,
    consumedAt: invite.usedAt,
    consumedBy: invite.usedBy,
    expiresAt: invite.expiresAt,
    reservationToken: invite.reservationToken,
    reservedUntil: invite.reservedUntil,
  },
  time: (value) => new Date(value),
  update: (patch, where) =>
    db
      .update(invite)
      .set({
        reservationToken: patch.reservationToken,
        reservedUntil: patch.reservedUntil === null ? null : new Date(patch.reservedUntil),
        ...(patch.consumedAt === undefined
          ? {}
          : { usedAt: patch.consumedAt === null ? null : new Date(patch.consumedAt) }),
        ...(patch.consumedBy === undefined ? {} : { usedBy: patch.consumedBy }),
      })
      .where(where),
});

export const inviteCreationGuard = createInviteCreationGuard(inviteLease, {
  async matchesIdentity(userId, email) {
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.email, email)))
      .limit(1);
    return !!row;
  },
  async hasAuthority(userId) {
    const [credentials, sessions] = await Promise.all([
      db.select({ id: account.id }).from(account).where(eq(account.userId, userId)).limit(1),
      db.select({ id: session.id }).from(session).where(eq(session.userId, userId)).limit(1),
    ]);
    return credentials.length > 0 || sessions.length > 0;
  },
  async discard(userId, email) {
    return (
      affectedRows(
        await db
          .delete(users)
          .where(
            and(eq(users.email, email), unreferencedUserWhere(users.id, userId, schema, dialect)),
          ),
      ) > 0
    );
  },
});
