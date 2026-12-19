// Pure pricing rules shared with the settings preview. Amounts in the table are whole baht.
export type Tier = { thb: number; shop: number; usd?: number };
export type Shop = {
  enabled: boolean;
  base: "regular" | "nitro" | "sale";
  fee: number;
  rate: number;
  tolerance: number;
  types: string[];
  tiers: Tier[];
  featured: string;
  delay: number;
  autoPost: boolean;
  collections: Record<
    string,
    { label?: string; hidden?: boolean; order?: number }
  >;
};
export const defaults = (): Shop => ({
  enabled: true,
  base: "regular",
  fee: 10,
  rate: 0,
  tolerance: 10,
  types: ["Avatar Decoration", "Profile Frame", "Profile Effect"],
  tiers: (
    [
      [209, 45],
      [250, 55],
      [295, 65],
      [339, 75],
      [359, 80],
      [380, 95],
      [425, 120],
      [440, 120],
      [459, 130],
      [475, 150],
      [490, 150],
      [510, 160],
      [539, 170],
      [560, 180],
      [589, 240],
      [660, 240],
      [689, 280],
      [739, 290],
      [860, 390],
    ] as [number, number][]
  ).map(([thb, shop]) => ({ thb, shop })),
  featured: "",
  delay: 8,
  autoPost: true,
  collections: {},
});
export function settings(input: unknown): Shop {
  if (
    input !== undefined &&
    (!input || typeof input !== "object" || Array.isArray(input))
  )
    throw Error("ตรวจสอบการตั้งค่าร้าน");
  const s = { ...defaults(), ...(input as Partial<Shop>) };
  const integer = (n: number, min: number, max = 999999) =>
    Number.isInteger(n) && n >= min && n <= max;
  if (
    !integer(s.fee, 0) ||
    !integer(s.delay, 5, 600) ||
    !integer(s.tolerance, 0, 25) ||
    !Number.isFinite(s.rate) ||
    s.rate < 0 ||
    s.rate > 1000 ||
    !["regular", "nitro", "sale"].includes(s.base) ||
    typeof s.enabled !== "boolean" ||
    typeof s.autoPost !== "boolean" ||
    !Array.isArray(s.types) ||
    !s.types.every((t) => typeof t === "string") ||
    typeof s.featured !== "string" ||
    !s.collections ||
    typeof s.collections !== "object" ||
    Array.isArray(s.collections) ||
    Object.values(s.collections).some(
      (v) =>
        !v ||
        typeof v !== "object" ||
        (v.label !== undefined &&
          (typeof v.label !== "string" || v.label.length > 90)) ||
        (v.order !== undefined && !integer(v.order, 0)) ||
        (v.hidden !== undefined && typeof v.hidden !== "boolean"),
    )
  )
    throw Error("ตรวจสอบเรท ค่าบวกเพิ่ม ระยะส่ง และข้อมูลเซ็ต");
  const amounts = new Set<number>(),
    usd = new Set<number>();
  if (!Array.isArray(s.tiers) || !s.tiers.length || s.tiers.length > 200)
    throw Error("กำหนดขั้นราคา 1–200 รายการ");
  for (const t of s.tiers) {
    if (!t || !integer(t.thb, 1) || !integer(t.shop, 1) || amounts.has(t.thb))
      throw Error("ราคาบาทต้องเป็นจำนวนเต็มบวกและขั้นราคาต้องไม่ซ้ำ");
    amounts.add(t.thb);
    if (t.usd !== undefined && t.usd !== 0) {
      if (
        !Number.isFinite(t.usd) ||
        t.usd <= 0 ||
        t.usd > 99999 ||
        Number(t.usd.toFixed(2)) !== t.usd ||
        usd.has(t.usd)
      )
        throw Error("กรอก USD ไม่ซ้ำ ทศนิยมไม่เกิน 2 ตำแหน่ง");
      usd.add(t.usd);
    }
  }
  return s;
}
type Source = {
  price: string;
  nitro?: string;
  sale?: string;
  type: string;
  usdThb?: number;
};
export function quote(p: Source, s: Shop) {
  if (!s.enabled || !s.types.includes(p.type)) return;
  const raw =
    s.base === "nitro"
      ? p.nitro
      : s.base === "sale"
        ? p.sale || p.price
        : p.price;
  const match = raw
    ?.trim()
    .toUpperCase()
    .replace(/^(USD|THB)\s+([\d.]+)$/, "$2 $1")
    .match(/^(\d+(?:\.\d{1,2})?)\s+(USD|THB)$/);
  const missing = {
    price: "สอบถามราคา",
    nitro: "",
    basis: 0,
    estimated: false,
    tier: 0,
  };
  if (!match || !(Number(match[1]) > 0)) return missing;
  const n = Number(match[1]),
    isUsd = match[2] === "USD";
  let tier = s.tiers.find((t) => (isUsd ? t.usd === n : t.thb === n));
  const estimated = isUsd && !tier;
  let basis = tier?.thb ?? n;
  if (estimated) {
    const rate = s.rate || p.usdThb;
    if (!rate || !Number.isFinite(rate) || rate <= 0) return missing;
    basis = Math.round(n * rate * 100) / 100;
    let best = Infinity;
    for (const t of s.tiers) {
      const diff = Math.abs(Math.round(basis * 100) - t.thb * 100);
      if (
        diff <= t.thb * s.tolerance &&
        (diff < best || (diff === best && t.thb > (tier?.thb ?? 0)))
      ) {
        tier = t;
        best = diff;
      }
    }
  }
  return tier
    ? {
        price: tier.shop + s.fee + " THB",
        nitro: tier.shop + " THB",
        basis,
        estimated,
        tier: tier.thb,
      }
    : { ...missing, basis, estimated };
}
