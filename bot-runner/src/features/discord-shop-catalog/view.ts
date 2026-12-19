import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
  type MessageCreateOptions,
} from "discord.js";
import type { FeatureContext } from "../../types.js";
import { renderTemplate } from "../presentation.js";
import { match, price, type Product } from "./catalog.js";

export const credit = "-# [itemshop.gg](https://itemshop.gg/discord)";
export type Session = {
  user: string;
  expires: number;
  token: string;
  links: boolean;
  publicRoom?: string;
  tier?: "regular" | "nitro";
  revision?: string;
  sending?: boolean;
  query: string;
  collection: string;
  type: string;
  page: number;
  selected: string;
  offset: number;
  picker: string;
  order: string;
};
export const button = (id: string, label: string, disabled = false) =>
  new ButtonBuilder()
    .setCustomId("dc:" + id)
    .setLabel(label)
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(disabled);
export const link = (href: string, label: string) =>
  new ButtonBuilder().setURL(href).setLabel(label).setStyle(ButtonStyle.Link);
export const buttons = (...b: ButtonBuilder[]) =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(b);
export function template(
  ctx: FeatureContext,
  key: string,
  values: Record<string, string>,
  controls: ActionRowBuilder<ButtonBuilder>[] = [],
): MessageCreateOptions {
  // Private navigation edits the same Embed message throughout the session.
  const definition = ctx.presentations.catalog_product as
    Record<string, unknown> | undefined;
  const context =
    key === "product" && definition?.mode === "COMPONENTS_V2"
      ? {
          ...ctx,
          presentations: {
            catalog_product: {
              mode: "EMBED",
              embed: definition.embed ?? {
                title: "{{name}}",
                description: "{{price}}",
                image_url: "{{image}}",
              },
            },
          },
        }
      : ctx;
  const msg = renderTemplate(
    context,
    "catalog_" + key,
    values,
  ) as MessageCreateOptions;
  if (key === "links" && msg.embeds?.length) {
    msg.embeds = msg.embeds.map((e) =>
      "description" in e && e.description === "เลือกสินค้าเพื่อรับลิงก์ส่วนตัว"
        ? { ...e, description: "ค้นหาและยืนยันสินค้าที่ต้องการให้ร้านเปิดดู" }
        : e,
    );
  }
  if (values.credit) {
    if (msg.flags)
      controls.push(
        buttons(link("https://itemshop.gg/discord", "itemshop.gg")),
      );
    else msg.content = [msg.content, credit].filter(Boolean).join("\n");
  }
  return { ...msg, components: [...(msg.components ?? []), ...controls] };
}
export function detail(
  ctx: FeatureContext,
  p: Product,
  links: boolean,
  controls: ButtonBuilder[] = [],
) {
  const image =
    (ctx.config.CATALOG_ANIMATION !== false && p.animation) ||
    p.image ||
    p.animation ||
    "";
  const full = p.full || image;
  const actions = [link(p.url, "เปิดใน Discord")];
  if (full) actions.push(link(full, "ภาพเต็ม"));
  if (ctx.config.CATALOG_ANIMATION !== false && p.video)
    actions.push(link(p.video, "ดูวิดีโอสินค้า"));
  if (ctx.config.CATALOG_ANIMATION !== false && p.bannerVideo)
    actions.push(link(p.bannerVideo, "ดูแบนเนอร์เคลื่อนไหว"));
  const msg = template(
    ctx,
    "product",
    {
      credit: p.credit ?? "",
      name: p.name,
      collection: p.collection,
      type: p.type,
      price: price(p, ctx.config.CATALOG_EXTRA !== false),
      url: p.url,
      image,
      banner: p.banner ?? "",
      description: p.description ?? "",
    },
    [buttons(...actions), ...(controls.length ? [buttons(...controls)] : [])],
  );
  if (links && !msg.flags)
    msg.content = "<" + p.url + ">" + (p.credit ? "\n" + credit : "");
  return msg;
}
export function view(
  ctx: FeatureContext,
  rows: Product[],
  s: Session,
): MessageCreateOptions {
  const b = (a: string, label: string, off = false) =>
    button(s.token + ":" + a, label, off);
  const menu = (
    action: string,
    label: string,
    options: { label: string; value: string }[],
  ) =>
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId("dc:" + s.token + ":" + action)
        .setPlaceholder(label)
        .addOptions(options),
    );
  const base = {
    allowedMentions: { parse: [] },
    content: rows.some((p) => p.credit) ? credit : "",
    embeds: [],
  };
  if (s.picker) {
    const choices = [
      ...new Set(
        rows.map((p) => (s.picker === "type" ? p.type : p.collection)),
      ),
    ];
    s.offset = Math.min(
      s.offset,
      Math.max(0, Math.ceil(choices.length / 25) - 1),
    );
    const options = choices
      .slice(s.offset * 25, s.offset * 25 + 25)
      .map((x) => ({ label: x, value: x }));
    if (options.length)
      return {
        ...base,
        content:
          (base.content ? base.content + "\n" : "") +
          "เลือก" +
          (s.picker === "type" ? "หมวดหมู่" : "เซ็ต") +
          " · " +
          (s.offset + 1) +
          "/" +
          Math.ceil(choices.length / 25),
        components: [
          menu("filter", "เลือกรายการ", options),
          buttons(
            b("less", "ก่อนหน้า", !s.offset),
            b("more", "ถัดไป", (s.offset + 1) * 25 >= choices.length),
            b("back", "กลับ"),
          ),
        ],
      };
  }
  const items = filtered(rows, s);
  const size = Math.min(10, Math.max(1, Number(ctx.config.CATALOG_SIZE) || 5)),
    pages = Math.max(1, Math.ceil(items.length / size));
  s.page = Math.max(0, Math.min(s.page, pages - 1));
  const i = items.findIndex((p) => p.id === s.selected);
  if (i >= 0) {
    s.page = Math.floor(i / size);
    const msg = detail(ctx, items[i]!, s.links && !s.publicRoom, [
      b("itemPrev", "◀", i === 0),
      b("back", "กลับ · " + (i + 1) + "/" + items.length),
      b("itemNext", "▶", i === items.length - 1),
      b("home", "หน้าหลัก"),
    ]);
    if (s.links && s.publicRoom) {
      const p = items[i]!;
      msg.components = [
        ...(msg.components ?? []),
        buttons(
          button(
            s.token + ":nitro",
            "มี Nitro",
            !p.nitro || s.tier === "nitro",
          ),
          b("regular", "ไม่มี Nitro", s.tier === "regular"),
          b("confirm", "ยืนยันส่งลงห้องนี้", !s.tier).setStyle(
            ButtonStyle.Success,
          ),
        ),
      ];
      msg.content = [
        s.tier
          ? "เลือก " +
            (s.tier === "nitro"
              ? "มี Nitro · " + p.nitro
              : "ไม่มี Nitro · " + (p.sale || p.price))
          : "เลือกสถานะ Nitro ก่อนยืนยัน",
        msg.content,
      ]
        .filter(Boolean)
        .join("\n");
    }
    return { ...base, ...msg };
  }
  s.selected = "";
  const page = items.slice(size * s.page, size * (s.page + 1));
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(
      [
        s.collection,
        s.type,
        s.query,
        s.order === "sale" ? "ลดราคา" : s.order === "new" ? "ล่าสุด" : "",
      ]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 256) || "Discord Shop",
    )
    .setDescription(
      page
        .map(
          (p, j) =>
            s.page * size +
            j +
            1 +
            ". **" +
            p.name +
            "** · " +
            price(p, ctx.config.CATALOG_EXTRA !== false).slice(0, 190),
        )
        .join("\n") || "ไม่พบสินค้าที่เปิดขาย",
    )
    .setFooter({
      text:
        "หน้า " + (s.page + 1) + "/" + pages + " · " + items.length + " รายการ",
    });
  const banner = s.collection && items.find((x) => x.banner)?.banner;
  if (banner) embed.setImage(banner);
  return {
    ...base,
    embeds: [embed],
    components: [
      ...(page.length
        ? [
            menu(
              "choose",
              s.links ? "เลือกสินค้าเพื่อรับลิงก์" : "ดูภาพและรายละเอียด",
              page.map((p) => ({ label: p.name, value: p.id })),
            ),
          ]
        : []),
      buttons(
        b("prev", "◀", !s.page),
        b("next", "▶", s.page >= pages - 1),
        b("collection", "เลือกเซ็ต"),
        b("type", "หมวดหมู่"),
      ),
      buttons(
        b("home", "หน้าหลัก"),
        b("search", "ค้นหา"),
        b("new", "ล่าสุด"),
        b("sale", "ลดราคา"),
      ),
    ],
  };
}

export function filtered(rows: Product[], s: Session) {
  const items = rows.filter(
    (p) =>
      (!s.collection || p.collection === s.collection) &&
      (!s.type || p.type === s.type) &&
      match(p, s.query) &&
      (s.order !== "sale" || Boolean(p.sale || p.discounted)),
  );
  if (s.order === "new")
    items.sort(
      (a, b) =>
        Date.parse(b.releasedAt ?? b.startsAt ?? "1970") -
        Date.parse(a.releasedAt ?? a.startsAt ?? "1970"),
    );
  return items;
}

export function attachFrame(
  msg: MessageCreateOptions,
  gif: Buffer | undefined,
  p: Product,
) {
  if (!gif || !msg.embeds?.length) return msg;
  const first = msg.embeds[0];
  if (!first || !("image" in first) || first.image?.url !== p.image) return msg;
  const name = "frame-" + p.id + ".gif";
  return {
    ...msg,
    content: [msg.content, "ภาพจำลองการเคลื่อนไหว"].filter(Boolean).join("\n"),
    embeds: [
      { ...first, image: { url: "attachment://" + name } },
      ...msg.embeds.slice(1),
    ],
    files: [{ attachment: gif, name }],
  };
}
