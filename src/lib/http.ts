import dns from "node:dns";
import { Agent, fetch, ProxyAgent } from "undici";
import { env } from "@/lib/env";
import { assertAddressAllowed, assertUrlAllowed, SsrfError } from "@/lib/ssrf";

/** The undici-fetch response type (compatible with ProxyAgent). */
type FetchResponse = Awaited<ReturnType<typeof fetch>>;

/**
 * A wrapper over fetch: timeout, response size limit,
 * an optional outbound proxy (OUTBOUND_PROXY_URL).
 *
 * Security (section 9 of the plan):
 *  - the address is checked before every request and on every redirect
 *    (redirect: "manual" + a repeated assertUrlAllowed);
 *  - the resolver checks the address at connect time, so the check applies to
 *    exactly the address the TCP connection will use (the DNS-rebinding window
 *    between a separate dns.lookup and the request is closed).
 */

let directDispatcher: Agent | undefined;
let insecureDispatcher: Agent | undefined;
let proxyDispatcher: ProxyAgent | undefined;
let insecureProxyDispatcher: ProxyAgent | undefined;

function getDispatcher(insecureTls = false): Agent | ProxyAgent {
  if (env.OUTBOUND_PROXY_URL) {
    // The proxy is set by the administrator, its address may be private —
    // we do not impose address checks on the proxy, but the target URL is always checked.
    if (insecureTls) {
      insecureProxyDispatcher ??= new ProxyAgent({
        uri: env.OUTBOUND_PROXY_URL,
        requestTls: { rejectUnauthorized: false },
      });
      return insecureProxyDispatcher;
    }
    proxyDispatcher ??= new ProxyAgent(env.OUTBOUND_PROXY_URL);
    return proxyDispatcher;
  }
  // The insecure variant exists for connections whose owner opted in (a self-signed
  // certificate on their own router/panel); the address guards above still apply.
  if (insecureTls) {
    insecureDispatcher ??= new Agent({
      connect: { lookup: guardedLookup, rejectUnauthorized: false },
    });
    return insecureDispatcher;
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

/** Resolver that checks the address at connect time. */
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
      callback(new Error(`Host ${hostname} does not resolve to an address`), []);
      return;
    }
    callback(null, first.address, first.family);
  });
};

export class HttpError extends Error {
  status: number;
  /** Message key under `errors.*`, translated by the route handler for the response. */
  code?: string;
  params?: Record<string, string | number>;
  constructor(
    status: number,
    message: string,
    code?: string,
    params?: Record<string, string | number>,
  ) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.params = params;
  }
}

/** Protected streaming fetch: bound header wait, checked connect-time DNS, cancellation and TLS opt-in. */
export async function httpStream(
  url: string,
  options: {
    headers?: Record<string, string>;
    insecureTls?: boolean;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {},
) {
  await assertUrlAllowed(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);
  const signal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal;
  try {
    const response = await fetch(url, {
      headers: options.headers,
      dispatcher: getDispatcher(options.insecureTls),
      signal,
      redirect: "manual",
    });
    return { response, close: () => controller.abort() };
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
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
  body?: string | Uint8Array;
  timeoutMs?: number;
  maxBytes?: number;
  /** How many redirects are allowed (0 — do not follow). Default is 5. */
  maxRedirects?: number;
  /** Do not read the response body (only the status is needed — for example an availability check). */
  discardBody?: boolean;
  /** Skip TLS certificate verification for this request only (owner opted in per connection). */
  insecureTls?: boolean;
}

export interface HttpResponse {
  status: number;
  headers: FetchResponse["headers"];
  body: Buffer;
  text: string;
  /** The final URL after redirects. */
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
    throw new HttpError(502, `Response exceeds the limit (${maxBytes} bytes)`, "responseTooLarge", {
      maxBytes,
    });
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
      throw new HttpError(
        502,
        `Response exceeds the limit (${maxBytes} bytes)`,
        "responseTooLarge",
        { maxBytes },
      );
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
    insecureTls = false,
  } = options;

  const signal = AbortSignal.timeout(timeoutMs);
  let currentUrl = url;
  let currentMethod = method;
  let currentBody = body;
  let currentHeaders = headers;
  let currentInsecureTls = insecureTls;

  for (let hop = 0; ; hop++) {
    // Check before every request: both on the first address and on every redirect.
    await assertUrlAllowed(currentUrl);

    let response: FetchResponse;
    try {
      response = await fetch(currentUrl, {
        method: currentMethod,
        headers: currentHeaders,
        body: currentBody,
        signal,
        dispatcher: getDispatcher(currentInsecureTls),
        redirect: "manual",
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new HttpError(504, `Request timed out (${timeoutMs} ms)`, "requestTimeout", {
          timeoutMs,
        });
      }
      if (err instanceof SsrfError) throw err;
      const cause = err instanceof Error ? (err as { cause?: unknown }).cause : undefined;
      if (cause instanceof SsrfError) throw cause;
      const failure = err instanceof Error ? err.message : String(err);
      throw new HttpError(502, `Request failed: ${failure}`, "requestFailed", {
        message: failure,
      });
    }

    const location = response.headers.get("location");
    if (!isRedirect(response.status) || !location) {
      // The body is not needed (for example an availability check) — we do not download it.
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
      try {
        return await readBody(response, maxBytes, currentUrl);
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (signal.aborted) {
          throw new HttpError(504, "Response body timed out", "requestTimeout", { timeoutMs });
        }
        throw new HttpError(502, "Response body could not be read", "requestFailed", {
          message: "Response body could not be read",
        });
      }
    }

    await response.body?.cancel();
    if (hop >= maxRedirects) {
      throw new HttpError(502, `Too many redirects (${maxRedirects})`, "tooManyRedirects", {
        maxRedirects,
      });
    }

    let next: URL;
    try {
      next = new URL(location, currentUrl);
    } catch {
      throw new HttpError(502, `Invalid redirect address: ${location}`, "invalidRedirect", {
        location,
      });
    }

    // 303 and POST redirects 301/302 become a GET without a body (as in a browser).
    if (
      response.status === 303 ||
      ((response.status === 301 || response.status === 302) && currentMethod === "POST")
    ) {
      currentMethod = "GET";
      currentBody = undefined;
      currentHeaders = stripBodyHeaders(currentHeaders);
    }

    // Header names are user-configurable (API keys need not use Authorization).
    // Never carry any caller headers to another origin, even on a later hop.
    if (next.origin !== new URL(currentUrl).origin) {
      currentInsecureTls = false;
      if (currentBody !== undefined) {
        throw new HttpError(
          502,
          "Cannot redirect a request body to another origin",
          "invalidRedirect",
          {
            location: next.origin,
          },
        );
      }
      currentHeaders = undefined;
    }

    currentUrl = next.toString();
  }
}

/** GET + JSON parsing with error normalization for the proxy. */
export async function httpGetJson(url: string, options: HttpRequestOptions = {}): Promise<unknown> {
  const res = await httpRequest(url, options);
  if (res.status >= 400) {
    throw new HttpError(res.status, `HTTP ${res.status}: ${res.text.slice(0, 200)}`);
  }
  try {
    return JSON.parse(res.text);
  } catch {
    throw new HttpError(502, "Response is not valid JSON", "invalidJson");
  }
}
