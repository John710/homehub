import { ProxyAgent, fetch } from "undici";
import { env } from "@/lib/env";

/** Тип ответа undici-fetch (совместим с ProxyAgent). */
type FetchResponse = Awaited<ReturnType<typeof fetch>>;

/**
 * Обёртка над fetch: таймаут, лимит размера ответа,
 * опциональный исходящий прокси (OUTBOUND_PROXY_URL).
 */

let dispatcher: ProxyAgent | undefined;

function getDispatcher(): ProxyAgent | undefined {
  if (!env.OUTBOUND_PROXY_URL) return undefined;
  dispatcher ??= new ProxyAgent(env.OUTBOUND_PROXY_URL);
  return dispatcher;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 512 * 1024;

export interface HttpRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
}

export interface HttpResponse {
  status: number;
  headers: FetchResponse["headers"];
  body: Buffer;
  text: string;
}

export async function httpRequest(url: string, options: HttpRequestOptions = {}): Promise<HttpResponse> {
  const { method = "GET", headers, body, timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = DEFAULT_MAX_BYTES } =
    options;

  const signal = AbortSignal.timeout(timeoutMs);

  let response: FetchResponse;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      signal,
      dispatcher: getDispatcher(),
      redirect: "follow",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new HttpError(504, `Таймаут запроса (${timeoutMs} мс)`);
    }
    throw new HttpError(502, `Ошибка запроса: ${err instanceof Error ? err.message : String(err)}`);
  }

  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > maxBytes) {
    throw new HttpError(502, `Ответ превышает лимит (${maxBytes} байт)`);
  }

  if (!response.body) {
    return { status: response.status, headers: response.headers, body: Buffer.alloc(0), text: "" };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new HttpError(502, `Ответ превышает лимит (${maxBytes} байт)`);
    }
    chunks.push(value);
  }

  const bodyBuffer = Buffer.concat(chunks);
  return {
    status: response.status,
    headers: response.headers,
    body: bodyBuffer,
    text: bodyBuffer.toString("utf8"),
  };
}

/** GET + JSON-парсинг c нормализацией ошибок для прокси. */
export async function httpGetJson(url: string, options: HttpRequestOptions = {}): Promise<unknown> {
  const res = await httpRequest(url, options);
  if (res.status >= 400) {
    throw new HttpError(res.status, `HTTP ${res.status}: ${res.text.slice(0, 200)}`);
  }
  try {
    return JSON.parse(res.text);
  } catch {
    throw new HttpError(502, "Ответ не является валидным JSON");
  }
}
