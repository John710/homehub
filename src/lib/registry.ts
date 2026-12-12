/**
 * HomeHub — checking whether a new image version exists in the registry.
 *
 * We compare the local image digest (`RepoDigests` from Docker) with the current
 * manifest digest in the registry. Docker Hub and ghcr.io are supported; for other
 * registries the check is unavailable (we return `supported: false`).
 */

import { httpRequest } from "@/lib/http";

export interface ImageRef {
  registry: string;
  repository: string;
  tag: string;
  digest?: string;
}

export interface UpdateCheck {
  supported: boolean;
  updateAvailable: boolean;
  current: string | null;
  latest: string | null;
}

const DOCKER_HUB = "registry-1.docker.io";
const DOCKER_HUB_AUTH = "https://auth.docker.io/token";
const GHCR = "ghcr.io";

const ACCEPT = [
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
].join(", ");

/** Parses an image reference into `registry / repository : tag`. */
export function parseImageRef(image: string): ImageRef | null {
  let ref = image.trim();
  if (!ref) return null;
  const [name, digest] = ref.split("@");
  ref = name;

  let tag = "latest";
  const lastSlash = ref.lastIndexOf("/");
  const colon = ref.indexOf(":", lastSlash + 1);
  if (colon !== -1) {
    tag = ref.slice(colon + 1);
    ref = ref.slice(0, colon);
  }

  let registry = DOCKER_HUB;
  let repository = ref;
  const firstSlash = ref.indexOf("/");
  const head = firstSlash === -1 ? "" : ref.slice(0, firstSlash);
  if (head && (head.includes(".") || head.includes(":") || head === "localhost")) {
    registry = head;
    repository = ref.slice(firstSlash + 1);
  }
  if (!repository) return null;
  if (registry === DOCKER_HUB && !repository.includes("/")) repository = `library/${repository}`;
  return { registry, repository, tag, ...(digest ? { digest } : {}) };
}

/** The local digest from `RepoDigests` (matching by repository). */
export function localDigest(repoDigests: string[], ref: ImageRef): string | null {
  const bare = ref.repository.replace(/^library\//, "");
  const match =
    repoDigests.find((entry) => {
      const name = entry.split("@")[0];
      return name === ref.repository || name === bare || name.endsWith(`/${bare}`);
    }) ?? repoDigests[0];
  if (!match) return null;
  const at = match.indexOf("@");
  return at === -1 ? null : match.slice(at + 1);
}

async function registryToken(ref: ImageRef): Promise<string | null> {
  const scope = `repository:${ref.repository}:pull`;
  const url =
    ref.registry === GHCR
      ? `https://ghcr.io/token?scope=${scope}&service=ghcr.io`
      : `${DOCKER_HUB_AUTH}?service=registry.docker.io&scope=${scope}`;
  const res = await httpRequest(url, { timeoutMs: 8000 });
  if (res.status >= 400) return null;
  try {
    const data = JSON.parse(res.text) as { token?: string };
    return data.token ?? null;
  } catch {
    return null;
  }
}

/** The current tag's manifest digest in the registry, or null if unavailable. */
export async function remoteDigest(ref: ImageRef): Promise<string | null> {
  if (ref.registry !== DOCKER_HUB && ref.registry !== GHCR) return null;
  let token: string | null = null;
  try {
    token = await registryToken(ref);
  } catch {
    return null;
  }
  const headers: Record<string, string> = { Accept: ACCEPT };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await httpRequest(
      `https://${ref.registry}/v2/${ref.repository}/manifests/${ref.tag}`,
      { method: "HEAD", headers, timeoutMs: 8000 },
    );
    if (res.status >= 400) return null;
    return res.headers.get("docker-content-digest");
  } catch {
    return null;
  }
}

/** Whether there is an image update (digest comparison). */
export async function checkUpdate(image: string, repoDigests: string[]): Promise<UpdateCheck> {
  const ref = parseImageRef(image);
  if (!ref) return { supported: false, updateAvailable: false, current: null, latest: null };
  // An immutable reference has no moving tag to update to.
  if (ref.digest)
    return { supported: false, updateAvailable: false, current: ref.digest, latest: null };
  const current = localDigest(repoDigests, ref);
  const latest = await remoteDigest(ref);
  const supported = Boolean(current && latest);
  return {
    supported,
    updateAvailable: supported && current !== latest,
    current,
    latest,
  };
}
