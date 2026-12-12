/** Shared upload limit; attachment content is stored by Anchor, never in widget config. */
export const ANCHOR_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ANCHOR_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
export interface AnchorAttachment {
  id: string;
  originalFilename: string;
  mimeType: string;
}
