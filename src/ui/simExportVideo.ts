// Exportar o ensaio (M17), o arquivo de vídeo: o navegador codifica (WebCodecs) e a biblioteca mp4-muxer monta o MP4,
// tudo no computador da pessoa, também sem internet. H.264 quando há; senão, VP9 dentro do mesmo MP4.
import { ArrayBufferTarget, Muxer } from "mp4-muxer";

const CODECS: [string, "avc" | "vp9"][] = [["avc1.64002a", "avc"], ["avc1.4d002a", "avc"], ["avc1.42002a", "avc"], ["vp09.00.41.08", "vp9"]];

export const canVideo = () => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";

export interface VideoOut { kind: "avc" | "vp9"; add: (canvas: HTMLCanvasElement) => Promise<void>; finish: () => Promise<Blob>; close: () => void }

export async function openVideo(width: number, height: number, fps: number): Promise<VideoOut> {
  const base = { width, height, framerate: fps, bitrate: Math.round(width * height * fps * 0.12) };
  let pick: { config: VideoEncoderConfig; kind: "avc" | "vp9" } | null = null;
  for (const [codec, kind] of CODECS) {
    const config: VideoEncoderConfig = { ...base, codec, ...(kind === "avc" ? { avc: { format: "avc" as const } } : {}) };
    const ok = await VideoEncoder.isConfigSupported(config).then((r) => !!r.supported, () => false);
    if (ok) {
      pick = { config, kind };
      break;
    }
  }
  if (!pick) throw new Error("Este navegador não grava vídeo: use o Chrome ou o Edge, ou exporte só o PDF.");
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: pick.kind, width, height, frameRate: fps }, fastStart: "in-memory" });
  let failed: Error | null = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failed = e as Error) });
  enc.configure(pick.config);
  let n = 0;
  return {
    kind: pick.kind,
    add: async (canvas) => {
      if (failed) throw failed;
      const f = new VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(f, { keyFrame: n % (2 * fps) === 0 });
      f.close();
      n++;
      // o codificador atrasou: espera, em vez de encher a memória
      while (enc.encodeQueueSize > 6 && !failed) await new Promise((ok) => setTimeout(ok, 4));
    },
    finish: async () => {
      await enc.flush();
      if (failed) throw failed;
      enc.close();
      muxer.finalize();
      return new Blob([target.buffer], { type: "video/mp4" });
    },
    close: () => enc.state !== "closed" && enc.close(),
  };
}
