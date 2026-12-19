import sharp from "sharp";
import { download } from "./frames.js";
import { digest, live, price, type Product } from "./catalog.js";

export type Batch = {
  channel: string;
  after: string;
  sent: number;
  id: string;
  due: number;
  paused?: boolean;
};
export const position = (p: Product) => digest(p.collection) + "." + p.id;
export function nextPage(rows: Product[], after = "") {
  const ordered = live(rows)
    .filter((p) => position(p) > after)
    .map((p) => ({ p, key: position(p) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const first = ordered[0]?.p;
  return ordered
    .slice(0, 12)
    .filter((x) => x.p.collection === first?.collection)
    .map((x) => x.p);
}

// The minimal Runner image has no system fonts. Use strokes for the numbered tiles.
function numberBadge(n: number) {
  const glyphs = [
    "M0 0H8V14H0Z",
    "M1 3L5 0V14M1 14H8",
    "M0 0H8V7H0V14H8",
    "M0 0H8V14H0M1 7H8",
    "M0 0V8H8M6 0V14",
    "M8 0H0V7H8V14H0",
    "M8 0H0V14H8V7H0",
    "M0 0H8L2 14",
    "M0 0H8V14H0ZM0 7H8",
    "M8 7H0V0H8V14H0",
  ];
  const digits = String(n)
    .split("")
    .map(
      (d, i) =>
        '<path transform="translate(' +
        ((n < 10 ? 15 : 9) + i * 12) +
        ' 8)" d="' +
        glyphs[Number(d)] +
        '"/>',
    )
    .join("");
  return Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="38" height="30"><rect width="38" height="30" rx="7" fill="#5865f2"/><g fill="none" stroke="white" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">' +
      digits +
      "</g></svg>",
  );
}

// Only fetch raster previews from Discord. Keep text and the banner if previews are unavailable.
export async function contactSheet(group: Product[], load = download) {
  const layers: { input: Buffer; left: number; top: number }[] = [];
  const cols = Math.min(4, group.length);
  const signal = AbortSignal.timeout(10000);
  for (let start = 0; start < group.length; start += 3) {
    await Promise.all(
      group.slice(start, start + 3).map(async (p, j) => {
        const i = start + j;
        if (!p.image || signal.aborted) return;
        try {
          const url = new URL(p.image);
          if (
            ![
              "https://cdn.discordapp.com",
              "https://media.discordapp.net",
            ].includes(url.origin) ||
            url.username ||
            url.password
          )
            return;
          const bytes = await load(url.href, signal);
          const raster = sharp(bytes, { limitInputPixels: 16000000 });
          if (
            !["png", "webp", "gif", "jpeg", "avif"].includes(
              (await raster.metadata()).format ?? "",
            )
          )
            return;
          const input = await raster
            .resize(228, 216, { fit: "contain", background: "#232638" })
            .png()
            .toBuffer();
          const left = (i % cols) * 240 + 6,
            top = Math.floor(i / cols) * 240 + 12;
          layers.push(
            { input, left, top },
            {
              input: numberBadge(i + 1),
              left,
              top,
            },
          );
        } catch {
          /* Missing artwork should never block an announcement. */
        }
      }),
    );
  }
  if (!layers.length) return;
  return sharp({
    create: {
      width: cols * 240,
      height: Math.ceil(group.length / cols) * 240,
      channels: 3,
      background: "#151725",
    },
  })
    .composite(layers)
    .jpeg({ quality: 89 })
    .toBuffer();
}

export function announcementText(group: Product[], extra: boolean) {
  const kinds: Record<string, string> = {
    "Profile Frame": "กรอบโปรไฟล์",
    "Avatar Decoration": "กรอบอวาตาร์",
    "Profile Effect": "เอฟเฟกต์โปรไฟล์",
    Bundle: "ชุดบันเดิล",
    Nameplate: "ป้ายชื่อ",
  };
  const sections = new Map<string, string[]>();
  group.forEach((p, i) => {
    const label = Object.hasOwn(kinds, p.type)
      ? kinds[p.type]!
      : p.type.slice(0, 30);
    const key = "**" + label + "** · " + price(p, extra).slice(0, 120);
    const names = sections.get(key) ?? [];
    names.push(i + 1 + ". " + p.name);
    sections.set(key, names);
  });
  return (
    [...sections]
      .map(([label, names]) => label + "\n" + names.join("  ·  "))
      .join("\n\n") + "\n\n⚠️ ตรวจสอบราคาก่อนสั่งซื้อ"
  );
}
