import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { InviteForm } from "@/components/auth/invite-form";
import { db } from "@/db";
import { invite } from "@/db/schema";

// The invite is read at runtime: the static prerender would not know any code.
export const dynamic = "force-dynamic";

type Params = { locale: string; code: string };

/**
 * The page an invitation link opens. A link that is unknown, used or expired gets a notice and
 * nothing else; a valid one offers to create the account and sign in.
 */
export default async function InvitePage({ params }: { params: Promise<Params> }) {
  const { code } = await params;
  const t = await getTranslations();

  const [row] = await db.select().from(invite).where(eq(invite.code, code)).limit(1);

  if (!row) return <Notice title={t("invite.title")} message={t("invite.invalid")} />;
  if (row.usedAt) return <Notice title={t("invite.title")} message={t("invite.used")} />;
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
    return <Notice title={t("invite.title")} message={t("invite.expired")} />;
  }

  return <InviteForm code={code} email={row.email} />;
}

function Notice({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-semibold font-serif text-xl">{title}</h1>
      <p className="text-base-content/60 text-sm">{message}</p>
    </div>
  );
}
