/** Persist arbitrarily large boards in bounded, idempotent API batches. */
export interface LayoutSaveItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export async function saveLayoutBatches(pageId: string, items: LayoutSaveItem[]): Promise<void> {
  for (let offset = 0; offset < items.length; offset += 200) {
    const response = await fetch(`/api/pages/${encodeURIComponent(pageId)}/layout`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: items.slice(offset, offset + 200) }),
      keepalive: true,
    });
    if (!response.ok) throw new Error("Layout save failed");
  }
}
