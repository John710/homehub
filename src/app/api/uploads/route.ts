import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { listUploads, uploadsDir } from "@/lib/uploads";
import { uploadUsage } from "@/lib/uploads-usage";

const MAX_BYTES = 2 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/**
 * GET /api/uploads — the uploaded images, newest first, each marked with the places that use it.
 * Feeds the picker (reuse an icon instead of uploading a duplicate) and the settings list.
 */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const usage = await uploadUsage(session.user.id);
  const files = listUploads().map((file) => ({
    ...file,
    usedBy: usage.get(file.name) ?? [],
  }));
  return NextResponse.json({ files });
}

/** POST /api/uploads — image upload (multipart, field file). */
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

  const filename = `${randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(uploadsDir(), filename), Buffer.from(await file.arrayBuffer()));

  return NextResponse.json({ url: `/api/uploads/${filename}` });
}
