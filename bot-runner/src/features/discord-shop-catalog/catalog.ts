import { quote, type Shop } from "./pricing.js";
import { createHash } from "node:crypto";

export interface Product {
  usdThb?: number;
  converted?: boolean;
  discounted?: boolean;
  credit?: string;
  enriched?: boolean;
  frame?: import("./frames.js").Frame;
  video?: string;
  bannerVideo?: string;
  id: string;
  name: string;
  collection: string;
  type: string;
  price: string;
  url: string;
  available: boolean;
  image?: string;
  animation?: string;
  full?: string;
  banner?: string;
  description?: string;
  aliases?: string[];
  nitro?: string;
  orbs?: string;
  sale?: string;
  hidden?: boolean;
  startsAt?: string;
  expiresAt?: string;
  releasedAt?: string;
}
export function url(value: unknown, product = false) {
  if (typeof value !== "string" || value.length > 1500 || !URL.canParse(value))
    return false;
  const u = new URL(value);
  return (
    u.protocol === "https:" &&
    !u.username &&
    !u.password &&
    (!product || ["discord.com", "www.discord.com"].includes(u.hostname))
  );
}
export function products(
  input: unknown,
  overrides: unknown = [],
  shop?: Shop,
): Product[] {
  if (!Array.isArray(input) || input.length > 2000 || !Array.isArray(overrides))
    throw Error("ข้อมูลสินค้าไม่ถูกต้อง");
  const ids = new Set<string>();
  const edits = new Map(overrides.map((x) => [x.id, x]));
  return input.map((row) => {
    const { id, available, startsAt, expiresAt } = row;
    const p = edits.has(id)
      ? {
          ...row,
          ...edits.get(id),
          id,
          available,
          startsAt,
          expiresAt,
          credit: row.credit,
          enriched: row.enriched,
          frame: row.frame,
        }
      : row;
    // Manual THB pairs replace any foreign promotion until the override is removed.
    if (
      edits.get(id)?.price?.toString().endsWith(" THB") &&
      !edits.get(id)?.sale
    )
      delete p.sale;
    if (
      typeof id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
      ids.has(id) ||
      typeof available !== "boolean" ||
      ![p.name, p.collection, p.type, p.price].every(
        (x) => typeof x === "string" && x.trim() && x.length <= 90,
      ) ||
      !url(p.url, true) ||
      ![p.image, p.animation, p.full, p.banner, p.video, p.bannerVideo].every(
        (x) => x === undefined || url(x),
      ) ||
      ![startsAt, expiresAt, p.releasedAt].every(
        (x) =>
          x === undefined ||
          (typeof x === "string" && Number.isFinite(Date.parse(x))),
      ) ||
      ![p.nitro, p.orbs, p.sale, p.description].every(
        (x) => x === undefined || (typeof x === "string" && x.length <= 1000),
      ) ||
      (p.aliases !== undefined &&
        (!Array.isArray(p.aliases) ||
          !p.aliases.every((x: unknown) => typeof x === "string")))
    )
      throw Error("กรุณาตรวจสอบรายการสินค้า " + String(id).slice(0, 64));
    ids.add(id);
    if (shop) {
      const collection = shop.collections[p.collection];
      const rule = Object.hasOwn(shop.collections, p.collection)
        ? collection
        : undefined;
      const edit = edits.get(id);
      if (edit?.image && !edit.animation) {
        delete p.animation;
        delete p.frame;
        if (!edit.full) delete p.full;
      }
      const q = edit?.price || edit?.nitro ? undefined : quote(p, shop);
      return {
        ...p,
        collection: rule?.label || p.collection,
        hidden: rule?.hidden || p.hidden,
        ...(q
          ? {
              price: q.price,
              nitro: q.nitro,
              sale: undefined,
              discounted: !!p.sale,
              converted: true,
            }
          : {}),
      };
    }
    return p;
  });
}
export function live(rows: Product[], now = Date.now()) {
  return rows.filter(
    (p) =>
      p.available &&
      !p.hidden &&
      (!p.startsAt || Date.parse(p.startsAt) <= now) &&
      (!p.expiresAt || Date.parse(p.expiresAt) > now),
  );
}
export function match(p: Product, query: string) {
  const q = query.normalize().trim().toLowerCase();
  return [
    p.id,
    p.name,
    p.collection,
    p.type,
    p.name
      .split(/\s+/)
      .map((w) => w[0])
      .join(""),
    ...(p.aliases ?? []),
  ].some((x) => x.normalize().toLowerCase().includes(q));
}
export function price(p: Product, extra = true) {
  if (p.converted)
    return p.nitro
      ? "มี Nitro " + p.nitro + " · ไม่มี Nitro " + p.price
      : p.price;
  return [
    p.sale ? "~~" + p.price + "~~ " + p.sale : p.price,
    extra && p.nitro && "Nitro " + p.nitro,
    extra && p.orbs && p.orbs + " Orbs",
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 300);
}
// Fixed width keys keep 2000 fingerprints below the runtime state limit (16 KiB).
export function digest(value: string) {
  return createHash("sha256").update(value).digest("base64url").slice(0, 8);
}
export function fingerprint(p: Product) {
  return digest(
    JSON.stringify([
      p.id,
      p.name,
      p.collection,
      p.type,
      p.price,
      p.nitro,
      p.sale,
      p.orbs,
      p.url,
      p.image,
      p.animation,
      p.video,
      p.bannerVideo,
      p.banner,
      p.expiresAt,
    ]),
  ).slice(0, 7);
}
export function changes(rows: Product[], previous: string | undefined) {
  const seen = new Set(previous?.match(/.{7}/g) ?? []);
  const groups = new Map<string, Product[]>();
  const next = new Set<string>();
  for (const p of rows) {
    const key = fingerprint(p);
    next.add(key);
    if (previous === undefined || seen.has(key)) continue;
    const group = groups.get(p.collection) ?? [];
    group.push(p);
    groups.set(p.collection, group);
  }
  for (const key of seen) if (!next.has(key)) seen.delete(key);
  return { seen, groups, next };
}
