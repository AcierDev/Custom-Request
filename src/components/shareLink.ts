/** One snapshot per dialog. Reopening it or replaying an effect must not POST twice. */
export type ShareSource = string | readonly unknown[];

export function createLinkRequest() {
  let previous: {
    source: ShareSource;
    revision: number;
    promise: Promise<string>;
  } | undefined;

  return (source: ShareSource, revision: number, create: () => Promise<string>) => {
    if (previous?.source === source && previous.revision === revision) {
      return previous.promise;
    }

    const promise = (async () => {
      const url = new URL(await create());
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new Error("Invalid share link");
      }
      return url.href;
    })();
    previous = { source, revision, promise };
    // Reopening a failed share should try again. A late failure from a
    // different snapshot must never evict a newer link.
    void promise.catch(() => {
      if (previous?.promise === promise) previous = undefined;
    });
    return promise;
  };
}

export async function copyShareLink(
  link: string,
  clipboard?: Pick<Clipboard, "writeText"> | null,
): Promise<boolean> {
  if (!link) return false;
  try {
    const target = clipboard === undefined ? globalThis.navigator?.clipboard : clipboard;
    if (!target?.writeText) return false;
    await target.writeText(link);
    return true;
  } catch {
    return false;
  }
}
