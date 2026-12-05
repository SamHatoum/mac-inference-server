// Local extension: turn the raw frames (+ PCM audio) that mlx-serve returns
// into an MP4 in the browser with WebCodecs, so the server needs no ffmpeg.
import { Muxer, ArrayBufferTarget } from "mp4-muxer";

export interface RawVideoResponse {
  width: number;
  height: number;
  fps: number;
  frames: number;
  format: string;
  data: string;
  audio_data?: string;
  audio_sample_rate?: number;
  audio_channels?: number;
  audio_format?: string;
}

export interface EncodedVideo {
  blob: Blob;
  hasAudio: boolean;
  videoCodec: string;
  audioCodec: string | null;
  seconds: number;
}

async function base64ToBytes(b64: string): Promise<Uint8Array> {
  const response = await fetch(`data:application/octet-stream;base64,${b64}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function pickVideoCodec(width: number, height: number, fps: number, bitrate: number): Promise<string> {
  for (const codec of ["avc1.640033", "avc1.4d0033", "avc1.42003e", "avc1.640028", "avc1.42001f"]) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate: fps });
      if (supported) return codec;
    } catch {
      /* try the next one */
    }
  }
  throw new Error("This browser cannot encode H.264 video");
}

async function pickAudioCodec(sampleRate: number, numberOfChannels: number): Promise<{ codec: string; mux: "aac" | "opus" } | null> {
  if (typeof AudioEncoder === "undefined") return null;
  const options: { codec: string; mux: "aac" | "opus" }[] = [
    { codec: "mp4a.40.2", mux: "aac" },
    { codec: "opus", mux: "opus" },
  ];
  for (const o of options) {
    try {
      const { supported } = await AudioEncoder.isConfigSupported({ codec: o.codec, sampleRate, numberOfChannels, bitrate: 128_000 });
      if (supported) return o;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

export async function encodeMp4(raw: RawVideoResponse, onProgress?: (fraction: number) => void): Promise<EncodedVideo> {
  if (typeof VideoEncoder === "undefined") {
    throw new Error("This browser has no WebCodecs video encoder; use a current Chrome, Edge or Safari");
  }
  if (raw.format !== "rgb8") throw new Error(`Unsupported frame format ${raw.format}`);
  const { width, height, fps, frames } = raw;
  const pixels = await base64ToBytes(raw.data);
  const frameBytes = width * height * 3;
  if (pixels.length < frameBytes * frames) throw new Error("The server sent fewer frame bytes than expected");

  const bitrate = Math.round(Math.min(40_000_000, Math.max(2_000_000, width * height * fps * 0.2)));
  const videoCodec = await pickVideoCodec(width, height, fps, bitrate);

  let audio: { codec: string; mux: "aac" | "opus" } | null = null;
  let pcm: Int16Array | null = null;
  const sampleRate = raw.audio_sample_rate ?? 0;
  const channels = raw.audio_channels ?? 0;
  if (raw.audio_data && raw.audio_format === "pcm_s16le" && sampleRate > 0 && channels > 0) {
    audio = await pickAudioCodec(sampleRate, channels);
    if (audio) {
      const bytes = await base64ToBytes(raw.audio_data);
      pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: "avc", width, height, frameRate: fps },
    ...(audio ? { audio: { codec: audio.mux, sampleRate, numberOfChannels: channels } } : {}),
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let failure: unknown = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });
  videoEncoder.configure({ codec: videoCodec, width, height, bitrate, framerate: fps, avc: { format: "avc" } });

  const rgba = new Uint8Array(width * height * 4);
  const frameDuration = 1_000_000 / fps;
  for (let i = 0; i < frames; i++) {
    if (failure) break;
    const base = i * frameBytes;
    for (let p = 0, q = 0; p < frameBytes; p += 3, q += 4) {
      rgba[q] = pixels[base + p];
      rgba[q + 1] = pixels[base + p + 1];
      rgba[q + 2] = pixels[base + p + 2];
      rgba[q + 3] = 255;
    }
    const frame = new VideoFrame(rgba, {
      format: "RGBA",
      codedWidth: width,
      codedHeight: height,
      timestamp: Math.round(i * frameDuration),
      duration: Math.round(frameDuration),
    });
    videoEncoder.encode(frame, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 });
    frame.close();
    while (videoEncoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
    onProgress?.((i + 1) / frames);
  }
  await videoEncoder.flush();
  videoEncoder.close();
  if (failure) throw failure instanceof Error ? failure : new Error(String(failure));

  let hasAudio = false;
  if (audio && pcm) {
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => {
        failure = e;
      },
    });
    audioEncoder.configure({ codec: audio.codec, sampleRate, numberOfChannels: channels, bitrate: 128_000 });
    const totalFrames = Math.floor(pcm.length / channels);
    const block = 4096;
    for (let start = 0; start < totalFrames; start += block) {
      const n = Math.min(block, totalFrames - start);
      const planar = new Float32Array(n * channels);
      for (let c = 0; c < channels; c++) {
        for (let f = 0; f < n; f++) planar[c * n + f] = pcm[(start + f) * channels + c] / 32768;
      }
      const data = new AudioData({
        format: "f32-planar",
        sampleRate,
        numberOfFrames: n,
        numberOfChannels: channels,
        timestamp: Math.round((start / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(data);
      data.close();
    }
    await audioEncoder.flush();
    audioEncoder.close();
    hasAudio = !failure;
    failure = null;
  }

  muxer.finalize();
  return {
    blob: new Blob([target.buffer], { type: "video/mp4" }),
    hasAudio,
    videoCodec,
    audioCodec: hasAudio && audio ? audio.mux : null,
    seconds: frames / fps,
  };
}
