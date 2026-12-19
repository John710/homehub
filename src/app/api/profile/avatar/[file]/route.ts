import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { profileApi } from "@/lib/profile";
import { avatarsDir } from "@/lib/uploads";

const NAME = /^[A-Za-z0-9_-]+\.[a-z0-9]+$/;
const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/** GET /api/profile/avatar/:file — serves the stored avatar. */
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  // Current owner-prefixed filenames use the shared authenticated reader.
  if (/^[a-f0-9]{32}-[a-f0-9-]{36}\.(png|jpg|webp|gif)$/.test(file)) {
    return profileApi.GET_AVATAR(request, file);
  }
  if (!NAME.test(file)) return new NextResponse("Not found", { status: 404 });

  const full = path.join(avatarsDir(), file);
  if (!fs.existsSync(full)) return new NextResponse("Not found", { status: 404 });

  const ext = file.split(".").pop() ?? "";
  const bytes = fs.readFileSync(full);
  return new NextResponse(bytes, {
    headers: {
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "cache-control": "public, max-age=3600",
    },
  });
}
