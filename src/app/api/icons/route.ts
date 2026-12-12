import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorBody, localizedErrorMessage } from "@/i18n/server-messages";
import { auth } from "@/lib/auth";
import { HttpError, httpRequest } from "@/lib/http";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";
import {
  guessIconRef,
  type IconVariant,
  SELFHST_INDEX_URL,
  type SelfhstIcon,
  searchIcons,
  selfhstIconUrl,
} from "@/lib/selfhst";
import { SERVICE_ICONS } from "@/lib/service-icons";
import { SsrfError } from "@/lib/ssrf";
import { uploadsDir } from "@/lib/uploads";

/** The selfh.st index is cached in process memory (short-lived, rarely changes). */
let indexCache: { at: number; icons: SelfhstIcon[] } | null = null;
const INDEX_TTL_MS = 12 * 60 * 60 * 1000;

interface RawIcon {
  Name?: string;
  Reference?: string;
  SVG?: string;
  Light?: string;
  Dark?: string;
  Category?: string;
  Tags?: string;
}

async function loadIcons(): Promise<SelfhstIcon[]> {
  const now = Date.now();
  if (indexCache && now - indexCache.at < INDEX_TTL_MS) return indexCache.icons;
  const res = await httpRequest(SELFHST_INDEX_URL, {
    timeoutMs: 15_000,
    maxBytes: 4 * 1024 * 1024,
  });
  const raw = JSON.parse(res.text) as RawIcon[];
  const icons: SelfhstIcon[] = raw
    .filter((r) => typeof r.Reference === "string" && r.Reference.length > 0)
    .map((r) => ({
      name: r.Name ?? r.Reference ?? "",
      ref: String(r.Reference),
      svg: r.SVG === "Yes",
      light: r.Light === "Yes",
      dark: r.Dark === "Yes",
      category: r.Category ?? "",
      tags: r.Tags ?? "",
    }));
  indexCache = { at: now, icons };
  return icons;
}

/** GET /api/icons?q=… — search the selfh.st collection. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const q = new URL(request.url).searchParams.get("q") ?? "";
  try {
    const icons = await loadIcons();
    return NextResponse.json({ icons: searchIcons(icons, q) });
  } catch {
    return NextResponse.json(await apiErrorBody("INDEX_UNAVAILABLE"), { status: 502 });
  }
}

const installSchema = z
  .object({
    ref: z.string().trim().max(120).optional(),
    image: z.string().trim().max(300).optional(),
    variant: z.enum(["default", "light", "dark"]).optional(),
  })
  .refine((d) => Boolean(d.ref || d.image), { message: "ref or image is required" });

const REF_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * POST /api/icons — download a selfh.st icon into our storage (/api/uploads).
 * We request PNG: every icon has it and it is safe to serve directly (unlike SVG).
 */
export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = installSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION", { issues: parsed.error.issues }), {
      status: 400,
    });
  }

  const ref = (parsed.data.ref ?? guessIconRef(parsed.data.image ?? "") ?? "").toLowerCase();
  if (!REF_RE.test(ref)) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });

  // Icons of our services already exist locally — we serve them without touching the network.
  const builtin = SERVICE_ICONS[ref];
  if (builtin) return NextResponse.json({ url: builtin, ref });

  const variant: IconVariant = parsed.data.variant ?? "default";
  const url = selfhstIconUrl(ref, "png", variant);

  try {
    const res = await httpRequest(url, { timeoutMs: 10_000, maxBytes: 2 * 1024 * 1024 });
    if (res.status !== 200)
      return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
    const filename = `${randomUUID()}.png`;
    fs.writeFileSync(path.join(uploadsDir(), filename), res.body);
    return NextResponse.json({ url: `/api/uploads/${filename}`, ref });
  } catch (err) {
    if (err instanceof SsrfError) {
      return NextResponse.json(
        { error: "SSRF", message: await localizedErrorMessage(err) },
        { status: 400 },
      );
    }
    if (err instanceof HttpError) {
      return NextResponse.json(
        { error: "HTTP", message: await localizedErrorMessage(err) },
        { status: err.status },
      );
    }
    return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
  }
}
