import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { avatarsDir } from "@/lib/uploads";

const NAME = /^[A-Za-z0-9_-]+\.[a-z0-9]+$/;
const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/** GET /api/profile/avatar/:file — отдаёт сохранённый аватар. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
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
