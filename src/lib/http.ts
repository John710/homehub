import dns from "node:dns";
import { Agent, fetch, ProxyAgent } from "undici";
import { env } from "@/lib/env";
import { assertAddressAllowed, assertUrlAllowed, SsrfError } from "@/lib/ssrf";

/** Тип ответа undici-fetch (совместим с ProxyAgent). */
type FetchResponse = Awaited<ReturnType<typeof fetch>>;

/**
 * Обёртка над fetch: таймаут, лимит размера ответа,
 * опциональный исходящий прокси (OUTBOUND_PROXY_URL).
 *
 * Безопасность (раздел 9 плана):
 *  - адрес проверяется перед каждым запросом и на каждом редиректе
 *    (redirect: "manual" + повторный assertUrlAllowed);
 *  - резолвер проверяет адрес в момент подключения, поэтому проверяется
 *    именно тот адрес, к которому пойдёт TCP-соединение (окно DNS-rebinding
 *    между отдельным dns.lookup и запросом закрыто).
 */

let directDispatcher: Agent | undefined;
let proxyDispatcher: ProxyAgent | undefined;

function getDispatcher(): Agent | ProxyAgent {
  if (env.OUTBOUND_PROXY_URL) {
    // Прокси задаёт администратор, его адрес может быть приватным —
    // проверку адреса прокси не навязываем, но URL цели проверяется всегда.
    proxyDispatcher ??= new ProxyAgent(env.OUTBOUND_PROXY_URL);
    return proxyDispatcher;
  }
  directDispatcher ??= new Agent({ connect: { lookup: guardedLookup } });
  return directDispatcher;
}

type GuardedLookup = (
  hostname: string,
  options: dns.LookupOptions,
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | dns.LookupAddress[],
    family?: number,
  ) => void,
) => void;

/** Резолвер с проверкой адреса в момент подключения. */
const guardedLookup: GuardedLookup = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true } as dns.LookupAllOptions, (err, addresses) => {
    if (err) {
      callback(err, []);
      return;
    }
    try {
      for (const entry of addresses) assertAddressAllowed(entry.address, hostname);
    } catch (checkErr) {
      callback(checkErr as NodeJS.ErrnoException, []);
      return;
    }
    if (options.all) {
      callback(null, addresses);
      return;
    }
    const first = addresses[0];
    if (!first) {
      callback(new Error(`Хост ${hostname} не разрешается в адрес`), []);
      return;
    }
    callback(null, first.address, first.family);
  });
};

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
const DEFAULT_MAX_REDIRECTS = 5;

const BODY_HEADERS = ["content-type", "content-length", "content-encoding"];

function stripBodyHeaders(headers?: Record<string, string>): Record<string, string> | undefined {
  if (!headers) return undefined;
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!BODY_HEADERS.includes(key.toLowerCase())) result[key] = value;
  }
  return result;
}

function isRedirect(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

export interface HttpRequestOptions {
  method?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  /** Сколько редиректов разрешено пройти (0 — не следовать). По умолчанию 5. */
  maxRedirects?: number;
  /** Не читать тело ответа (нужен только статус — например, проверка доступности). */
  discardBody?: boolean;
}

export interface HttpResponse {
  status: number;
  headers: FetchResponse["headers"];
  body: Buffer;
  text: string;
  /** Итоговый URL после редиректов. */
  url: string;
}

async function readBody(
  response: FetchResponse,
  maxBytes: number,
  url: string,
): Promise<HttpResponse> {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > maxBytes) {
    await response.body?.cancel();
    throw new HttpError(502, `Ответ превышает лимит (${maxBytes} байт)`);
  }

  if (!response.body) {
    return {
      status: response.status,
      headers: response.headers,
      body: Buffer.alloc(0),
      text: "",
      url,
    };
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
    url,
  };
}

export async function httpRequest(
  url: string,
  options: HttpRequestOptions = {},
): Promise<HttpResponse> {
  const {
    method = "GET",
    headers,
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    discardBody = false,
  } = options;

  const signal = AbortSignal.timeout(timeoutMs);
  let currentUrl = url;
  let currentMethod = method;
  let currentBody = body;
  let currentHeaders = headers;

  for (let hop = 0; ; hop++) {
    // Проверка перед каждым запросом: и на первом адресе, и на каждом редиректе.
    await assertUrlAllowed(currentUrl);

    let response: FetchResponse;
    try {
      response = await fetch(currentUrl, {
        method: currentMethod,
        headers: currentHeaders,
        body: currentBody,
        signal,
        dispatcher: getDispatcher(),
        redirect: "manual",
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new HttpError(504, `Таймаут запроса (${timeoutMs} мс)`);
      }
      if (err instanceof SsrfError) throw err;
      const cause = err instanceof Error ? (err as { cause?: unknown }).cause : undefined;
      if (cause instanceof SsrfError) throw cause;
      throw new HttpError(
        502,
        `Ошибка запроса: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const location = response.headers.get("location");
    if (!isRedirect(response.status) || !location) {
      // Тело не нужно (например, проверка доступности) — не качаем его.
      if (discardBody) {
        await response.body?.cancel();
        return {
          status: response.status,
          headers: response.headers,
          body: Buffer.alloc(0),
          text: "",
          url: currentUrl,
        };
      }
      return await readBody(response, maxBytes, currentUrl);
    }

    await response.body?.cancel();
    if (hop >= maxRedirects) {
      throw new HttpError(502, `Превышено число редиректов (${maxRedirects})`);
    }

    let next: URL;
    try {
      next = new URL(location, currentUrl);
    } catch {
      throw new HttpError(502, `Некорректный адрес редиректа: ${location}`);
    }

    // 303 и POST-редиректы 301/302 превращаются в GET без тела (как в браузере).
    if (
      response.status === 303 ||
      ((response.status === 301 || response.status === 302) && currentMethod === "POST")
    ) {
      currentMethod = "GET";
      currentBody = undefined;
      currentHeaders = stripBodyHeaders(headers);
    }

    currentUrl = next.toString();
  }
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
