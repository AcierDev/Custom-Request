import type { PreparedFloorARModel } from "@/lib/ar/webxrSession";

type LoadModel = (url: string, signal: AbortSignal) => Promise<PreparedFloorARModel>;
export type FloorLoad = { url: string; ready: boolean };

type Preparation = {
  url: string;
  request: AbortController;
  requested: boolean;
  model?: PreparedFloorARModel;
};

/**
 * Keep one divider ready for a direct camera tap. A tap during decoding can
 * reuse the work, but only a new tap may start WebXR once decoding finishes.
 */
export function createFloorPreparation(
  onLoad: (state: FloorLoad | null) => void,
  onError: () => void,
) {
  let pending: Preparation | undefined;

  function cancel() {
    const previous = pending;
    pending = undefined;
    previous?.request.abort();
    previous?.model?.dispose();
    if (previous?.requested) onLoad(null);
  }

  function prepare(url: string, load: LoadModel, requested: boolean) {
    if (pending && pending.url !== url) cancel();
    if (pending) {
      if (!requested) return;
      if (pending.model) {
        const model = pending.model;
        pending = undefined;
        onLoad(null);
        return model;
      }
      pending.requested = true;
      onLoad({ url, ready: false });
      return;
    }

    const next: Preparation = { url, request: new AbortController(), requested };
    pending = next;
    if (requested) onLoad({ url, ready: false });
    void load(url, next.request.signal).then((model) => {
      if (pending !== next) {
        model.dispose();
        return;
      }
      next.model = model;
      if (next.requested) onLoad({ url, ready: true });
    }, () => {
      if (pending !== next) return;
      pending = undefined;
      if (next.requested) {
        onLoad(null);
        onError();
      }
    });
  }

  return {
    cancel,
    warm: (url: string, load: LoadModel) => prepare(url, load, false),
    takeOrLoad: (url: string, load: LoadModel) => prepare(url, load, true),
  };
}
