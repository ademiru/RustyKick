import { Channel, invoke } from "@tauri-apps/api/core";
import type {
  HlsConfig,
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from "hls.js";
import { toApiError } from "../api/commands";
import { rewriteLivePlaylist, type LivePlaylist } from "./playlist";

export type FragmentReport = { level: number; duration: number; bytes: number; ms: number };

export type LoaderHooks = {
  onPlaylist?(p: LivePlaylist): void;
  onFragment?(r: FragmentReport): void;
};

let nextId = Math.floor(Math.random() * 0x7fffffff);

const emptyStats = (): LoaderStats => ({
  aborted: false,
  loaded: 0,
  retry: 0,
  total: 0,
  chunkCount: 0,
  bwEstimate: 0,
  loading: { start: 0, first: 0, end: 0 },
  parsing: { start: 0, end: 0 },
  buffering: { start: 0, first: 0, end: 0 },
});

/** hls.js loader that streams every live request through the backend, piece by piece. */
export function createIpcLoader(hooks: LoaderHooks): HlsConfig["loader"] {
  return class IpcLoader implements Loader<LoaderContext> {
    context: LoaderContext | null = null;
    stats = emptyStats();
    private id = 0;
    private open = false;
    private callbacks: LoaderCallbacks<LoaderContext> | null = null;

    load(context: LoaderContext, config: LoaderConfiguration, callbacks: LoaderCallbacks<LoaderContext>) {
      this.context = context;
      this.callbacks = callbacks;
      const id = (this.id = nextId = (nextId + 1) >>> 0);
      this.open = true;
      const { stats } = this;
      stats.loading.start = performance.now();
      const live = () => this.open && this.id === id;
      const type = (context as { type?: string }).type;
      const frag = (context as { frag?: { level: number; duration: number } }).frag;
      const pieces: Uint8Array[] = [];
      let end: { status: number; bytes: number } | null = null;

      // Pieces and the command's answer travel separately; done means the answer and every byte.
      const finish = () => {
        if (!live() || !end || stats.loaded < end.bytes) return;
        this.open = false;
        stats.loading.end = performance.now();
        stats.total = stats.loaded;
        if (end.status < 200 || end.status >= 300) {
          callbacks.onError({ code: end.status, text: "" }, context, null, stats);
          return;
        }
        let data: string | ArrayBuffer;
        if (context.responseType === "arraybuffer") {
          data = callbacks.onProgress ? new ArrayBuffer(0) : join(pieces, stats.loaded);
          if (frag) {
            hooks.onFragment?.({
              level: frag.level,
              duration: frag.duration,
              bytes: stats.loaded,
              ms: stats.loading.end - stats.loading.start,
            });
          }
        } else {
          data = new TextDecoder().decode(join(pieces, stats.loaded));
          if (type === "level") {
            const playlist = rewriteLivePlaylist(data);
            hooks.onPlaylist?.(playlist);
            data = playlist.text;
          }
        }
        callbacks.onSuccess({ url: context.url, data, code: end.status }, stats, context, null);
      };

      const channel = new Channel<ArrayBuffer | number[]>();
      channel.onmessage = (message) => {
        if (!live()) return;
        // Small pieces arrive as a plain number array.
        const piece = message instanceof ArrayBuffer ? new Uint8Array(message) : Uint8Array.from(message);
        if (!stats.loading.first) stats.loading.first = performance.now();
        stats.loaded += piece.byteLength;
        stats.chunkCount++;
        if (callbacks.onProgress && context.responseType === "arraybuffer") {
          callbacks.onProgress(stats, context, piece.buffer as ArrayBuffer, null);
        } else pieces.push(piece);
        finish();
      };

      invoke<{ status: number; bytes: number }>("media_stream", { id, url: context.url, onPiece: channel }).then(
        (answer) => {
          end = answer;
          finish();
        },
        (e: unknown) => {
          if (!live()) return;
          this.open = false;
          const err = toApiError(e);
          if (err.kind === "network") callbacks.onTimeout(stats, context, null);
          else callbacks.onError({ code: err.kind === "blocked" ? 403 : 0, text: err.kind }, context, null, stats);
        },
      );
      void config;
    }

    abort() {
      if (!this.open) return;
      this.open = false;
      this.stats.aborted = true;
      invoke("media_abort", { id: this.id }).catch(() => {});
      const { callbacks, context, stats } = this;
      if (callbacks?.onAbort && context) callbacks.onAbort(stats, context, null);
    }

    destroy() {
      this.callbacks = null;
      this.abort();
      this.context = null;
    }
  };
}

function join(pieces: Uint8Array[], size: number): ArrayBuffer {
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of pieces) {
    all.set(p, at);
    at += p.byteLength;
  }
  return all.buffer;
}
