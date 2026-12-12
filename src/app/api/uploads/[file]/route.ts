import fs from "node:fs";
import path from "node:path";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorBody } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import { UPLOAD_NAME, uploadsDir } from "@/lib/uploads";
import { uploadUsage } from "@/lib/uploads-usage";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/** GET /api/uploads/:file — serves an uploaded image. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!UPLOAD_NAME.test(file)) return new NextResponse("Not found", { status: 404 });

  const full = path.join(uploadsDir(), file);
  if (!fs.existsSync(full)) return new NextResponse("Not found", { status: 404 });

  const ext = file.split(".").pop() ?? "";
  const bytes = fs.readFileSync(full);
  return new NextResponse(bytes, {
    headers: {
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "cache-control": "public, max-age=86400",
    },
  });
}

/**
 * DELETE /api/uploads/:file — removes an uploaded image.
 * An image still used by a widget, a page or a connection is refused (409): the settings page marks
 * those, so a used icon cannot disappear under a live widget.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const { file } = await params;
  if (!UPLOAD_NAME.test(file)) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }

  const usedBy = (await uploadUsage(session.user.id)).get(file) ?? [];
  if (usedBy.length > 0) {
    return NextResponse.json(await apiErrorBody("IN_USE", { usedBy }), { status: 409 });
  }

  const full = path.join(uploadsDir(), file);
  if (!fs.existsSync(full)) {
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }
  fs.rmSync(full);

  return NextResponse.json({ ok: true });
}
