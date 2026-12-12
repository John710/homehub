import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { user } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { avatarsDir } from "@/lib/uploads";

const MAX_BYTES = 1024 * 1024;
const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** POST /api/profile/avatar — avatar upload (multipart, field file). */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const ext = EXT[file.type];
  if (!ext) return NextResponse.json(await apiErrorBody("UNSUPPORTED_TYPE"), { status: 400 });
  if (file.size > MAX_BYTES)
    return NextResponse.json(await apiErrorBody("TOO_LARGE"), { status: 400 });

  const dir = avatarsDir();
  const prefix = `${session.user.id}.`;
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(prefix)) fs.rmSync(path.join(dir, name), { force: true });
  }

  const filename = `${session.user.id}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));

  const image = `/api/profile/avatar/${filename}?v=${Date.now()}`;
  await db.update(user).set({ image, updatedAt: new Date() }).where(eq(user.id, session.user.id));

  return NextResponse.json({ image });
}
