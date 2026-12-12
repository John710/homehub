/** Shared validation for API input, persisted widget configs and background Docker calls. */
export const DOCKER_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,190}$/;
export function dockerIdSegment(id: string): string {
  if (!DOCKER_ID_RE.test(id)) throw new Error("Invalid Docker identifier");
  return encodeURIComponent(id);
}
