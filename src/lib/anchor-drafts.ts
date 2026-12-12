/** Serialize Anchor writes; keep failed drafts across widget remounts in this tab. */
export function createSaveQueue(initial: string, save: (content: string) => Promise<void>) {
  let saved = initial;
  let draft = initial;
  let pending: Promise<boolean> | null = null;
  let error: Error | null = null;
  return {
    get content() {
      return draft;
    },
    get dirty() {
      return draft !== saved;
    },
    get error() {
      return error;
    },
    update(content: string) {
      draft = content;
    },
    flush(): Promise<boolean> {
      if (pending) return pending;
      if (draft === saved) return Promise.resolve(true);
      pending = (async () => {
        try {
          while (draft !== saved) {
            const snapshot = draft;
            await save(snapshot);
            saved = snapshot;
          }
          error = null;
          return true;
        } catch (reason) {
          error = reason instanceof Error ? reason : new Error(String(reason));
          return false;
        }
      })();
      const current = pending;
      void current.then(() => {
        if (pending === current) pending = null;
      });
      return pending;
    },
  };
}

export const anchorDrafts = new Map<string, ReturnType<typeof createSaveQueue>>();
