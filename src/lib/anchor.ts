/**
 * HomeHub — the Anchor client for the note widgets (https://github.com/ZhFahim/anchor).
 *
 * Auth is a personal API token from Anchor's Settings → API token (Bearer), or an
 * email:password pair in the secret, which is exchanged for a JWT access token cached
 * in memory (re-login on 401). Note content is a Quill Delta JSON string; creating a
 * note from plain text builds the minimal one-paragraph delta.
 */

import type { integrationConnection } from "@/db/schema";
import type { AnchorAttachment } from "@/lib/anchor-attachments";
import { type AnchorNoteBackground, isAnchorNoteBackground } from "@/lib/anchor-formats";
import { connectionCacheKey } from "@/lib/connection-cache-key";
import { decryptSecret } from "@/lib/crypto";
import { httpRequest } from "@/lib/http";

type ConnectionRow = typeof integrationConnection.$inferSelect;

export interface AnchorNote {
  id: string;
  title: string;
  /** Quill Delta JSON string (or plain text in older/imported notes), "" when empty. */
  content: string;
  updatedAt: string;
  createdAt: string;
  background?: AnchorNoteBackground;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function strOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

/** Pure: one Anchor note payload → the widget shape (null without an id). */
export function normalizeAnchorNote(raw: unknown): AnchorNote | null {
  const row = recordOf(raw);
  const id = strOf(row, "id");
  if (!id) return null;
  return {
    id,
    title: strOf(row, "title"),
    content: typeof row.content === "string" ? row.content : "",
    updatedAt: strOf(row, "updatedAt"),
    createdAt: strOf(row, "createdAt"),
    ...(isAnchorNoteBackground(row.background) ? { background: row.background } : {}),
  };
}

/** Pure: a notes list payload (bare array or wrapped) → normalized notes. */
export function normalizeAnchorNotes(raw: unknown): AnchorNote[] {
  const root = recordOf(raw);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(root.notes)
      ? (root.notes as unknown[])
      : Array.isArray(root.data)
        ? (root.data as unknown[])
        : [];
  const out: AnchorNote[] = [];
  for (const entry of list) {
    const note = normalizeAnchorNote(entry);
    if (note) out.push(note);
  }
  return out;
}

/** Pure: plain text → the minimal Quill Delta JSON Anchor stores as note content. */
export function textToDelta(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\n+$/, "");
  return JSON.stringify({ ops: [{ insert: normalized ? `${normalized}\n` : "\n" }] });
}

function extraOf(conn: ConnectionRow): Record<string, unknown> {
  try {
    return recordOf(JSON.parse(conn.extraJson || "{}") as unknown);
  } catch {
    return {};
  }
}

function targetUrl(conn: ConnectionRow, path: string): string {
  const url = new URL(conn.baseUrl);
  const basePath = url.pathname.replace(/\/$/, "");
  url.pathname = `${basePath}${path}`;
  url.search = "";
  return url.toString();
}

function secretOf(conn: ConnectionRow): string {
  return conn.secretBlob ? decryptSecret(conn.secretBlob) : "";
}

const tokenCache = new Map<string, { token: string; at: number }>();
const TOKEN_TTL_MS = 25 * 60_000;

/** The Bearer token: the pasted API token as-is, or a JWT minted from email:password. */
async function bearerToken(conn: ConnectionRow): Promise<string> {
  const secret = secretOf(conn);
  if (!secret.includes(":")) return secret.trim();
  const cacheKey = connectionCacheKey(conn);
  const cached = tokenCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TOKEN_TTL_MS) return cached.token;
  const separator = secret.indexOf(":");
  const res = await httpRequest(targetUrl(conn, "/api/auth/login"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: secret.slice(0, separator).trim(),
      password: secret.slice(separator + 1),
    }),
    timeoutMs: 10000,
    maxBytes: 1024 * 1024,
    insecureTls: extraOf(conn).allowInsecureTls === true,
  });
  const token = strOf(recordOf(JSON.parse(res.text || "{}") as unknown), "access_token", "token");
  if (res.status >= 400 || !token) {
    throw new Error(`Anchor login HTTP ${res.status}`);
  }
  for (const [key, value] of tokenCache) {
    if (Date.now() - value.at >= TOKEN_TTL_MS || key.startsWith(`${conn.id}:`))
      tokenCache.delete(key);
  }
  tokenCache.set(cacheKey, { token, at: Date.now() });
  return token;
}

async function anchorRequest(
  conn: ConnectionRow,
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: string | Buffer,
  contentType?: string,
) {
  const attempt = async (token: string) =>
    httpRequest(targetUrl(conn, path), {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(contentType ? { "content-type": contentType } : {}),
      },
      body,
      timeoutMs: 30_000,
      maxBytes: 12 * 1024 * 1024,
      insecureTls: extraOf(conn).allowInsecureTls === true,
    });
  let res = await attempt(await bearerToken(conn));
  if (res.status === 401 && secretOf(conn).includes(":")) {
    tokenCache.delete(connectionCacheKey(conn));
    res = await attempt(await bearerToken(conn));
  }
  if (res.status >= 400) throw new Error(`Anchor HTTP ${res.status} ${path}`);
  return res;
}

async function apiRequest(
  conn: ConnectionRow,
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown,
): Promise<unknown> {
  const res = await anchorRequest(
    conn,
    method,
    path,
    body === undefined ? undefined : JSON.stringify(body),
    body === undefined ? undefined : "application/json",
  );
  return JSON.parse(res.text || "null") as unknown;
}

function attachmentPath(noteId: string) {
  return `/api/notes/${encodeURIComponent(noteId)}/attachments`;
}

export async function fetchAnchorAttachments(
  conn: ConnectionRow,
  noteId: string,
): Promise<AnchorAttachment[]> {
  const raw = await apiRequest(conn, "GET", attachmentPath(noteId));
  if (!Array.isArray(raw)) throw new Error("Anchor returned an invalid attachment list");
  return raw.flatMap((entry) => {
    const row = recordOf(entry);
    const id = strOf(row, "id");
    return id
      ? [{ id, originalFilename: strOf(row, "originalFilename"), mimeType: strOf(row, "mimeType") }]
      : [];
  });
}

export async function fetchAnchorAttachment(
  conn: ConnectionRow,
  noteId: string,
  attachmentId: string,
) {
  return anchorRequest(
    conn,
    "GET",
    `${attachmentPath(noteId)}/${encodeURIComponent(attachmentId)}`,
  );
}

export async function uploadAnchorImage(
  conn: ConnectionRow,
  noteId: string,
  file: File,
): Promise<void> {
  const form = new FormData();
  form.set("file", file);
  const encoded = new Response(form);
  const body = Buffer.from(await encoded.arrayBuffer());
  await anchorRequest(
    conn,
    "POST",
    attachmentPath(noteId),
    body,
    encoded.headers.get("content-type") ?? undefined,
  );
}

/** All notes of the connection's user (newest edit first comes from the API order). */
export async function fetchAnchorNotes(conn: ConnectionRow): Promise<AnchorNote[]> {
  return normalizeAnchorNotes(await apiRequest(conn, "GET", "/api/notes"));
}

/** One note by id. */
export async function fetchAnchorNote(conn: ConnectionRow, id: string): Promise<AnchorNote | null> {
  return normalizeAnchorNote(await apiRequest(conn, "GET", `/api/notes/${encodeURIComponent(id)}`));
}

/** Replaces a note's content (the display widget's autosave). */
export async function updateAnchorNoteContent(
  conn: ConnectionRow,
  id: string,
  content: string,
): Promise<AnchorNote> {
  const updated = normalizeAnchorNote(
    await apiRequest(conn, "PATCH", `/api/notes/${encodeURIComponent(id)}`, { content }),
  );
  if (!updated) throw new Error("Anchor did not return the updated note");
  return updated;
}

/** Creates a note from a title and a Quill Delta JSON content string. */
export async function createAnchorNote(
  conn: ConnectionRow,
  input: { title: string; content: string },
): Promise<AnchorNote> {
  const created = normalizeAnchorNote(
    await apiRequest(conn, "POST", "/api/notes", {
      title: input.title,
      content: input.content,
    }),
  );
  if (!created) throw new Error("Anchor did not return the created note");
  return created;
}
