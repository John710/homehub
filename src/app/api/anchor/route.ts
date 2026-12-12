import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { integrationConnection } from "@/db/schema";
import { apiErrorBody } from "@/i18n/server-messages";
import {
  createAnchorNote,
  fetchAnchorAttachment,
  fetchAnchorAttachments,
  fetchAnchorNote,
  fetchAnchorNotes,
  textToDelta,
  updateAnchorNoteContent,
  uploadAnchorImage,
} from "@/lib/anchor";
import { ANCHOR_ATTACHMENT_MAX_BYTES, ANCHOR_IMAGE_TYPES } from "@/lib/anchor-attachments";
import { auth } from "@/lib/auth";
import { rejectUntrustedMutation } from "@/lib/mutation-origin";

/**
 * /api/anchor — the Anchor note widgets' data source.
 *
 * GET  ?connectionId=<id>            — the note list (id/title/updatedAt, for pickers).
 * GET  ?connectionId=<id>&noteId=<id> — one note with its content.
 * POST {connectionId, title, text}   — creates a note from plain text.
 */

type ConnectionRow = typeof integrationConnection.$inferSelect;

async function loadConnection(connectionId: string, userId: string): Promise<ConnectionRow | null> {
  const [conn] = await db
    .select()
    .from(integrationConnection)
    .where(
      and(
        eq(integrationConnection.id, connectionId),
        eq(integrationConnection.userId, userId),
        eq(integrationConnection.providerId, "anchor"),
      ),
    )
    .limit(1);
  return conn ?? null;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const params = new URL(request.url).searchParams;
  const connectionId = params.get("connectionId") ?? "";
  if (!connectionId) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  const noteId = params.get("noteId") ?? "";
  try {
    if (noteId && params.get("attachments") === "1") {
      const attachmentId = params.get("attachmentId");
      if (attachmentId) {
        const upstream = await fetchAnchorAttachment(conn, noteId, attachmentId);
        return new Response(new Uint8Array(upstream.body), {
          headers: {
            "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
            "content-disposition": "attachment",
            "x-content-type-options": "nosniff",
            "content-security-policy": "sandbox; default-src 'none'",
            "cache-control": "private, no-store",
          },
        });
      }
      return NextResponse.json({ attachments: await fetchAnchorAttachments(conn, noteId) });
    }
    if (noteId) {
      const note = await fetchAnchorNote(conn, noteId);
      if (!note) return NextResponse.json(await apiErrorBody("NOT_FOUND"), { status: 404 });
      return NextResponse.json({ note });
    }
    const notes = await fetchAnchorNotes(conn);
    return NextResponse.json({
      notes: notes.map((n) => ({ id: n.id, title: n.title, updatedAt: n.updatedAt })),
    });
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "anchor api failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

const postSchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
  title: z.string().max(500).default(""),
  /** Plain text … */
  text: z.string().max(20_000).default(""),
  /** … or a ready Quill Delta JSON from the rich editor (wins over text). */
  content: z.string().max(500_000).optional(),
});

export async function POST(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    // Bound the incoming stream before parsing; Content-Length alone is untrusted.
    const reader = request.body?.getReader();
    if (!reader) return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > ANCHOR_ATTACHMENT_MAX_BYTES + 16_384) {
          await reader.cancel();
          return NextResponse.json(await apiErrorBody("TOO_LARGE"), { status: 413 });
        }
        chunks.push(value);
      }
      const form = await new Response(Buffer.concat(chunks), {
        headers: { "content-type": request.headers.get("content-type") ?? "" },
      }).formData();
      const file = form.get("file");
      const fields = z
        .object({ connectionId: z.string().min(1).max(64), noteId: z.string().min(1).max(64) })
        .safeParse({ connectionId: form.get("connectionId"), noteId: form.get("noteId") });
      if (
        !fields.success ||
        !(file instanceof File) ||
        !file.size ||
        file.size > ANCHOR_ATTACHMENT_MAX_BYTES ||
        !ANCHOR_IMAGE_TYPES.has(file.type)
      ) {
        return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
      }
      const conn = await loadConnection(fields.data.connectionId, session.user.id);
      if (!conn)
        return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
      await uploadAnchorImage(conn, fields.data.noteId, file);
      return NextResponse.json({ ok: true }, { status: 201 });
    } catch (reason) {
      console.warn(
        { err: reason instanceof Error ? reason.message : String(reason) },
        "anchor attachment failed",
      );
      return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
    } finally {
      reader.releaseLock();
    }
  }

  const parsed = postSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    const note = await createAnchorNote(conn, {
      title: parsed.data.title,
      content: parsed.data.content?.trim() ? parsed.data.content : textToDelta(parsed.data.text),
    });
    return NextResponse.json({ note: { id: note.id, title: note.title } }, { status: 201 });
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "anchor create failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}

const patchSchema = z.object({
  connectionId: z.string().trim().min(1).max(64),
  noteId: z.string().trim().min(1).max(64),
  content: z.string().max(500_000),
});

/** PATCH /api/anchor {connectionId, noteId, content} — the display widget's autosave. */
export async function PATCH(request: Request) {
  const originError = await rejectUntrustedMutation(request);
  if (originError) return originError;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json(await apiErrorBody("UNAUTHORIZED"), { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(await apiErrorBody("VALIDATION"), { status: 400 });
  }
  const conn = await loadConnection(parsed.data.connectionId, session.user.id);
  if (!conn) {
    return NextResponse.json(await apiErrorBody("CONNECTION_NOT_FOUND"), { status: 404 });
  }

  try {
    const note = await updateAnchorNoteContent(conn, parsed.data.noteId, parsed.data.content);
    return NextResponse.json({ note });
  } catch (err) {
    console.warn({ err: err instanceof Error ? err.message : String(err) }, "anchor update failed");
    return NextResponse.json(await apiErrorBody("UNAVAILABLE"), { status: 502 });
  }
}
