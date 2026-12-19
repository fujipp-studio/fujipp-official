import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
import { live, type Product } from "./catalog.js";

type Layer = {
  id: string;
  order: "front" | "back";
  anchor: "top" | "bottom" | "center";
  type: "rail" | "staple" | "border";
};
export type Frame = {
  inner_width: number;
  overflow_horizontal: number;
  overflow_top: number;
  overflow_bottom: number;
  layers: Layer[];
};
type Framed = Product & { frame: Frame };
const numeric = (id: unknown) =>
  typeof id === "string" && /^\d{15,22}$/.test(id);
export function canRender(p: Product): p is Framed {
  const f = p.frame;
  return (
    p.enriched === true &&
    p.type === "Profile Frame" &&
    !p.animation &&
    numeric(p.id) &&
    !!f &&
    [
      f.inner_width,
      f.overflow_horizontal,
      f.overflow_top,
      f.overflow_bottom,
    ].every((n) => Number.isInteger(n) && n >= 0 && n <= 4096) &&
    f.inner_width >= 400 &&
    Array.isArray(f.layers) &&
    f.layers.length > 0 &&
    f.layers.length <= 10 &&
    f.layers.every(
      (l) =>
        l &&
        numeric(l.id) &&
        ["front", "back"].includes(l.order) &&
        ["top", "bottom", "center"].includes(l.anchor) &&
        ["rail", "staple", "border"].includes(l.type),
    )
  );
}
export async function download(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get("content-type")?.startsWith("image/")
  ) {
    await response.body?.cancel();
    throw Error("Discord frame asset unavailable: " + response.status);
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 8_000_000) throw Error("Frame layer exceeds limit");
    parts.push(Buffer.from(chunk));
  }
  return Buffer.concat(parts);
}
const width = 360,
  height = 480,
  count = 40;
const svg = (body: string) =>
  Buffer.from(
    '<svg width="360" height="480" xmlns="http://www.w3.org/2000/svg">' +
      body +
      "</svg>",
  );
const base = svg(
  '<defs><radialGradient id="g"><stop stop-color="#464261"/><stop offset="1" stop-color="#12121f"/></radialGradient></defs><rect width="360" height="480" fill="url(#g)"/>',
);
export async function renderFrame(
  p: Framed,
  signal: AbortSignal,
  load = download,
) {
  if (!canRender(p)) throw Error("Invalid frame");
  const f = p.frame;
  const scale = Math.min(
    324 / (f.inner_width + 2 * f.overflow_horizontal),
    448 / (f.overflow_top + f.overflow_bottom + f.inner_width * 1.2),
  );
  const imageWidth = Math.round(
    (f.inner_width + 2 * f.overflow_horizontal) * scale,
  );
  const cardWidth = Math.round(f.inner_width * scale);
  const y = 16 + Math.round(f.overflow_top * scale),
    bottom = 464 - Math.round(f.overflow_bottom * scale);
  const middle = (y + bottom) / 2;
  const card =
    svg(`<defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="#555177"/><stop offset="1" stop-color="#292637"/></linearGradient></defs>
 <rect x="${(width - cardWidth) / 2}" y="${y}" width="${cardWidth}" height="${bottom - y}" rx="18" fill="url(#b)"/>
 <g transform="translate(180 ${middle})"><circle cy="-34" r="43" fill="#242336"/><circle cy="-34" r="37" fill="#cdc7fb"/><circle cy="-44" r="12" fill="#62558f"/><path d="M-21 -16 C-20 -37 20 -37 21 -16 Q0 4 -21 -16" fill="#62558f"/><circle cx="27" cy="-9" r="9" fill="#71e5b4" stroke="#242336" stroke-width="4"/>
 <rect x="-57" y="27" width="114" height="10" rx="5" fill="#e3dffb"/><rect x="-35" y="50" width="70" height="6" rx="3" fill="#a39abb"/></g>`);
  const layers: {
    input: Buffer;
    raw: { width: number; height: number; channels: 4 };
    left: number;
    top: number;
    front: boolean;
    direction: number;
  }[] = [];
  for (const l of f.layers) {
    signal.throwIfAborted();
    const bytes = await load(
      "https://cdn.discordapp.com/media/v1/collectibles-shop/" +
        p.id +
        "/" +
        l.id +
        "/static",
      signal,
    );
    const resize =
      l.anchor === "center" || l.type !== "staple"
        ? { width: imageWidth, height: 448, fit: "fill" as const }
        : { width: imageWidth };
    const { data, info } = await sharp(bytes, { limitInputPixels: 16000000 })
      .resize(resize)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.height > 448) throw Error("Unexpected layer height");
    layers.push({
      input: data,
      raw: { width: info.width, height: info.height, channels: 4 as const },
      left: Math.round((width - info.width) / 2),
      top: l.anchor === "bottom" ? 464 - info.height : 16,
      front: l.order === "front",
      direction: l.anchor === "bottom" ? -1 : 1,
    });
  }
  const frames = Buffer.alloc(width * height * 3 * count);
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted();
    const phase = (i * 2 * Math.PI) / count;
    const parts = layers.map(({ front, direction, left, top, ...image }) => {
      const depth = front ? 1 : -0.7;
      return {
        ...image,
        left: left + Math.round(depth * 4 * Math.sin(phase + direction * 0.35)),
        top:
          top +
          Math.round(
            depth * direction * 3 * Math.sin(2 * phase + direction * 0.7),
          ),
      };
    });
    const frame = await sharp(base)
      .composite([
        ...parts.filter((_, j) => !layers[j]!.front),
        { input: card },
        ...parts.filter((_, j) => layers[j]!.front),
      ])
      .removeAlpha()
      .raw()
      .toBuffer();
    frame.copy(frames, i * width * height * 3);
  }
  return sharp(frames, {
    raw: { width, height: height * count, channels: 3, pageHeight: height },
  })
    .gif({
      loop: 0,
      delay: Array(count).fill(80),
      effort: 4,
      dither: 0,
      interFrameMaxError: 2,
    })
    .toBuffer();
}

const root = join(tmpdir(), "fujipp-frames-v1");
const key = (p: Framed) =>
  createHash("sha256")
    .update(JSON.stringify([p.id, p.frame]))
    .digest("hex");
const exists = (file: string) =>
  stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
export class FrameCache {
  private targets = new Map<string, Framed>();
  private abort = new AbortController();
  private job?: Promise<void>;
  private retry = new Map<string, number>();
  constructor(
    private report: (e: unknown) => Promise<void>,
    private directory = root,
    private render = renderFrame,
  ) {}
  update(items: Product[]) {
    this.targets = new Map(
      live(items)
        .filter(canRender)
        .map((p) => [key(p), p]),
    );
    if (!this.job && this.targets.size)
      this.job = this.run()
        .catch(this.report)
        .finally(() => {
          delete this.job;
        });
  }
  async stop() {
    this.abort.abort();
    await this.job;
  }
  async preview(p: Product) {
    if (!canRender(p) || !this.targets.has(key(p)) || !live([p]).length) return;
    return readFile(join(this.directory, key(p) + ".gif")).catch(
      () => undefined,
    );
  }
  private async run() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const signal = this.abort.signal;
    // Workers in one Runner container share a single render slot and immutable cache files.
    const lock = join(this.directory, "render.lock");
    if (
      await stat(lock).then(
        (s) => Date.now() - s.mtimeMs > 600000,
        () => false,
      )
    )
      await unlink(lock).catch(() => {});
    const handle = await open(lock, "wx").catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "EEXIST") throw e;
    });
    if (!handle) return;
    try {
      for (const file of await readdir(this.directory)) {
        if (
          !/^[a-f0-9]{64}\.gif$/.test(file) ||
          this.targets.has(file.slice(0, -4))
        )
          continue;
        const path = join(this.directory, file);
        if (
          await stat(path).then(
            (s) => Date.now() - s.mtimeMs > 86400000,
            () => false,
          )
        )
          await unlink(path).catch(() => {});
      }
      for (const [hash, p] of this.targets) {
        if (signal.aborted) return;
        const file = join(this.directory, hash + ".gif");
        if (
          !this.targets.has(hash) ||
          !live([p]).length ||
          (this.retry.get(hash) ?? 0) > Date.now() ||
          (await exists(file))
        )
          continue;
        const temp = file + "." + randomUUID();
        try {
          const now = new Date();
          await handle.utimes(now, now);
          const gif = await this.render(p, signal);
          if (!signal.aborted && this.targets.has(hash) && live([p]).length) {
            await writeFile(temp, gif, { flag: "wx" });
            await rename(temp, file);
            this.retry.delete(hash);
          }
        } catch (e) {
          await unlink(temp).catch(() => {});
          if (signal.aborted) return;
          this.retry.set(hash, Date.now() + 900000);
          await this.report(e);
        }
        await wait(400, undefined, { signal }).catch(() => {});
      }
    } finally {
      await handle.close();
      await unlink(lock).catch(() => {});
    }
  }
}
