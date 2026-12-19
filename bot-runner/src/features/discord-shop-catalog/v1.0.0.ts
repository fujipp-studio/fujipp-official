import { settings } from "./pricing.js";
import {
  announcementText,
  nextPage,
  position,
  contactSheet,
  type Batch,
} from "./announcements.js";
import { FrameCache } from "./frames.js";
import { randomBytes } from "node:crypto";
import {
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  type Interaction,
  type MessageEditOptions,
  type InteractionReplyOptions,
} from "discord.js";
import type { FeatureModule } from "../../types.js";
import {
  changes,
  digest,
  fingerprint,
  live,
  products,
  price,
  url,
  type Product,
} from "./catalog.js";
import {
  attachFrame,
  button,
  buttons,
  link,
  detail,
  credit,
  filtered,
  template,
  view,
  type Session,
} from "./view.js";

export const catalogFeature: FeatureModule = {
  runtimeKey: "discord-shop-catalog",
  version: "1.0.0",
  intents: ["Guilds"],
  async activate(ctx) {
    const { client, config: cfg, guildId } = ctx;
    if (!guildId) throw Error("Catalog requires a guild");
    const command = String(cfg.CATALOG_COMMAND || "catalog");
    const shop = settings(cfg.CATALOG_SHOP);
    const rules = digest(
      JSON.stringify([shop, cfg.CATALOG_OVERRIDES, cfg.CATALOG_BANNERS]),
    );
    let queue = ctx.runtimeState.queue as Batch | undefined;
    let batching = false,
      posting = false;
    let job: Promise<void> | undefined;
    let lastPanel = "";
    const sessions = new Map<string, Session>();
    let state = { ...ctx.runtimeState },
      rows: Product[] = [],
      checked = 0,
      stopped = false;
    let running: Promise<void> | undefined;
    const report = (e: unknown) =>
      ctx
        .reportFeatureError("CATALOG_ERROR", e, { recoverable: true })
        .catch(() => {});
    const frames = new FrameCache(report);
    const current = () => (Date.now() - checked > 3600000 ? [] : live(rows));
    let writing = Promise.resolve();
    const save = (patch: Record<string, unknown>) => {
      const work = writing.then(async () => {
        const next = { ...state, ...patch };
        await ctx.saveRuntimeState(next);
        state = next;
      });
      writing = work.catch(() => {});
      return work;
    };
    async function channel(id: string) {
      const c = await client.channels.fetch(id);
      if (!c || c.isDMBased() || c.guildId !== guildId || !c.isSendable())
        throw Error("ตรวจสอบห้อง Discord และสิทธิ์ส่งข้อความ");
      return c;
    }
    async function post(group: Product[], event: string, batch?: Batch) {
      const target = await channel(String(cfg.CATALOG_CHANNEL));
      group = live(group);
      if (!group.length) return;
      const first = group[0]!;
      const actions = [button("open:" + digest(first.collection), "เปิดเซ็ต")];
      if (cfg.CATALOG_ANIMATION !== false && first.bannerVideo)
        actions.push(link(first.bannerVideo, "ดูแบนเนอร์เคลื่อนไหว"));
      const msg = template(
        ctx,
        "update",
        {
          credit: first.credit ?? "",
          collection: first.collection,
          count: String(group.length),
          banner: group.find((x) => x.banner)?.banner ?? first.image ?? "",
          event,
          description: announcementText(group, cfg.CATALOG_EXTRA !== false),
        },
        [buttons(...actions)],
      );
      // Position the banner above the price list for a standard single-embed announcement.
      const announcement = msg.embeds?.[0];
      if (
        msg.embeds?.length === 1 &&
        announcement &&
        "image" in announcement &&
        announcement.image?.url &&
        announcement.description
      ) {
        const { image, ...body } = announcement;
        msg.embeds = [{ image }, body];
      }
      if (batch) {
        msg.nonce = digest(batch.id + batch.after);
        msg.enforceNonce = true;
      }
      if (
        client.user &&
        target
          .permissionsFor(client.user)
          ?.has(PermissionFlagsBits.AttachFiles) &&
        !msg.flags
      ) {
        const sheet = await contactSheet(group).catch(() => undefined);
        if (sheet && (msg.embeds?.length ?? 0) < 10) {
          msg.files = [{ attachment: sheet, name: "products.jpg" }];
          msg.embeds = [
            ...(msg.embeds ?? []),
            { image: { url: "attachment://products.jpg" } },
          ];
        }
      }
      if (stopped || (batch && batch !== queue)) return;
      const available = new Map(current().map((p) => [p.id, p]));
      if (
        live(group).length !== group.length ||
        group.some(
          (p) =>
            !available.has(p.id) ||
            fingerprint(available.get(p.id)!) !== fingerprint(p),
        )
      )
        throw Error("รายการเปลี่ยนระหว่างจัดภาพ กรุณาลองใหม่");
      const sent = await target.send(msg);
      if (cfg.CATALOG_THREAD && !batch) {
        const thread = await sent.startThread({ name: first.collection });
        for (const p of group) {
          if (stopped) return;
          if (live([p]).length)
            await thread.send(
              attachFrame(
                detail(ctx, p, false),
                client.user &&
                  thread
                    .permissionsFor(client.user)
                    ?.has(PermissionFlagsBits.AttachFiles)
                  ? await frames.preview(p)
                  : undefined,
                p,
              ),
            );
        }
      }
    }
    async function step() {
      const batch = queue;
      if (
        !batch ||
        batch.paused ||
        batch.channel !== cfg.CATALOG_CHANNEL ||
        Date.now() < batch.due ||
        !checked ||
        Date.now() - checked > 3600000 ||
        stopped ||
        posting
      )
        return;
      const page = nextPage(current(), batch.after);
      if (page.length) await post(page, "รวมสินค้าที่เปิดขาย", batch);
      if (stopped || queue !== batch) return;
      const next = page.length
        ? {
            ...batch,
            after: position(page.at(-1)!),
            sent: batch.sent + page.length,
            due: Date.now() + shop.delay * 1000,
          }
        : undefined;
      await save({ queue: next ?? null });
      queue = next;
    }
    function tick() {
      if (!queue || job || batching || !client.isReady()) return;
      job = step()
        .catch(async (e) => {
          if (queue) {
            queue = { ...queue, paused: true };
            await save({ queue }).catch(report);
          }
          await report(e);
        })
        .finally(() => {
          job = undefined;
        });
    }
    async function panel(links: boolean, id: string, update = false) {
      const items = current();
      const key = links ? "linkPanel" : "bookPanel";
      const previous = state[key] as
        { id: string; channel: string } | undefined;
      const pick =
        items.find((p) => p.id === shop.featured) ??
        filtered(items, { query: "", order: "new" } as Session)[0];
      const preview =
        !links && pick?.frame ? await frames.preview(pick) : undefined;
      const sig = digest(
        JSON.stringify([
          pick && fingerprint(pick),
          Boolean(preview),
          items.length,
          ctx.presentations.catalog_panel,
          cfg.CATALOG_LABEL,
        ]),
      );
      if (update && (!previous || lastPanel === sig)) return;
      const target = await channel(id);
      const label = String(
        (links ? cfg.CATALOG_LINK_LABEL : cfg.CATALOG_LABEL) ||
          (links ? "เลือกสินค้า" : "เปิดสมุดสินค้า"),
      );
      const msg = template(
        ctx,
        links ? "links" : "panel",
        {
          count: String(items.length),
          credit: items.some((p) => p.credit) ? "yes" : "",
        },
        [
          buttons(
            button(links ? "links" : "open", label),
            button(links ? "findLink" : "find", "ค้นหา"),
            ...(!links
              ? [
                  button("new", "มาใหม่"),
                  button("sale", "ลดราคา"),
                  button("collection", "เลือกเซ็ต"),
                ]
              : []),
          ),
        ],
      );
      if (!msg.flags) {
        if (links)
          msg.content = [
            "เลือกสินค้าและยืนยันเพื่อส่งรูป ราคา และลิงก์ในห้องนี้",
            msg.content,
          ]
            .filter(Boolean)
            .join("\n");
        if (!links && pick) {
          const image =
            (cfg.CATALOG_ANIMATION !== false && pick.animation) || pick.image;
          const showGif =
            preview &&
            client.user &&
            target
              .permissionsFor(client.user)
              ?.has(PermissionFlagsBits.AttachFiles);
          if (showGif) {
            msg.files = [{ attachment: preview, name: "preview.gif" }];
            msg.content = ["ภาพจำลองการเคลื่อนไหว", msg.content]
              .filter(Boolean)
              .join("\n");
          }
          msg.embeds = [
            ...(msg.embeds ?? []),
            {
              title: "สินค้าแนะนำ · " + pick.name,
              description: pick.collection + " · " + price(pick),
              ...(showGif
                ? { image: { url: "attachment://preview.gif" } }
                : image
                  ? { image: { url: image } }
                  : {}),
              color: 0x5865f2,
            },
          ];
        }
      }
      if (previous?.channel === id) {
        try {
          await target.messages.edit(previous.id, {
            ...(!msg.flags ? { content: "" } : {}),
            ...msg,
            attachments: [],
          } as MessageEditOptions);
          if (!links) lastPanel = sig;
          return;
        } catch (e) {
          if ((e as { code?: number }).code !== 10008) throw e;
          if (update) {
            await save({ [key]: null });
            return;
          }
        }
      }
      const sent = await target.send(msg);
      await save({ [key]: { id: sent.id, channel: id } });
      if (!links) lastPanel = sig;
    }
    async function poll(force = false) {
      const data = cfg.CATALOG_LOCAL
        ? { products: cfg.CATALOG_PRODUCTS, checkedAt: Date.now() }
        : await ctx.catalog(force);
      if (stopped || !data.products || Date.now() - data.checkedAt > 3600000)
        return;
      rows = products(data.products, cfg.CATALOG_OVERRIDES, shop);
      const banners = cfg.CATALOG_BANNERS as Record<string, string> | undefined;
      rows = rows.map((p, index) => {
        const original = (data.products as Product[])[index]!.collection;
        const banner = banners?.[original];
        if (!banner || !url(banner)) return p;
        const custom = { ...p, banner };
        delete custom.bannerVideo;
        return custom;
      });
      const rank = new Map(
        Object.entries(shop.collections).map(([k, v]) => [
          v.label || k,
          v.order ?? 999999,
        ]),
      );
      rows.sort(
        (a, b) =>
          (rank.get(a.collection) ?? 999999) -
          (rank.get(b.collection) ?? 999999),
      );
      checked = data.checkedAt;
      const saved = state.bookPanel as { channel: string } | undefined;
      if (
        saved &&
        (!cfg.CATALOG_PANEL_CHANNEL ||
          cfg.CATALOG_PANEL_CHANNEL === saved.channel)
      )
        await panel(false, saved.channel, true).catch(report);
      if (!cfg.CATALOG_LOCAL && cfg.CATALOG_ANIMATION !== false)
        frames.update(current());
      // Enabling a second source changes almost every fingerprint at once.
      const enriched = rows.length
        ? rows.some((p) => p.enriched === true)
        : state.enriched === true;
      const previous =
        typeof state.catalog === "string" &&
        state.rules === rules &&
        enriched === (state.enriched === true)
          ? state.catalog
          : undefined;
      const { groups, seen, next } = changes(current(), previous);
      if (cfg.CATALOG_CHANNEL && shop.autoPost && groups.size) {
        // The unposted part of a running batch will use the latest catalog.
        if (queue && !queue.paused && queue.channel === cfg.CATALOG_CHANNEL) {
          for (const [key, items] of groups) {
            const past = items.filter((p) => position(p) <= queue!.after);
            if (past.length) groups.set(key, past);
            else groups.delete(key);
          }
        }
        posting = true;
        try {
          for (const group of groups.values()) {
            if (stopped) return;
            for (let i = 0; i < group.length; i += 12) {
              const page = group.slice(i, i + 12);
              await post(page, "สินค้าใหม่ / อัปเดต");

              if (stopped) return;
              for (const p of page) seen.add(fingerprint(p));
              await save({
                catalog: [...seen.values()].join(""),
                enriched,
                rules,
              });
            }
          }
        } finally {
          posting = false;
        }
      }
      const snapshot = [...next.values()].join("");
      if (
        !stopped &&
        (rules !== state.rules ||
          snapshot !== state.catalog ||
          enriched !== (state.enriched === true))
      )
        await save({ catalog: snapshot, enriched, rules });
    }
    function refresh(force = false) {
      return (running ??= poll(force).finally(() => {
        running = undefined;
      }));
    }
    const actions = {
      panel: "ส่งแผงสมุดสินค้า",
      "link-panel": "ส่งแผงรับลิงก์",
      sync: "ตรวจสอบข้อมูล",
      "announce-all": "ทยอยประกาศสินค้าทุกเซ็ต",
    };
    async function register() {
      const manager = client.application!.commands;
      const existing = (await manager.fetch()).find((c) => c.name === command);
      if (existing && existing.id !== state.commandId)
        throw Error("ชื่อคำสั่งซ้ำ /" + command);
      const slash = new SlashCommandBuilder()
        .setName(command)
        .setDescription("Discord Shop")
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .setDMPermission(false);
      for (const [key, label] of Object.entries(actions))
        slash.addSubcommand((sub) => {
          sub.setName(key).setDescription(label);
          if (key === "announce-all")
            sub.addStringOption((o) =>
              o
                .setName("action")
                .setDescription("เริ่ม ตรวจสอบ หรือล้างคิว")
                .addChoices(
                  { name: "เริ่มหรือทำต่อ", value: "start" },
                  { name: "ดูสถานะ", value: "status" },
                  { name: "หยุดและล้างคิว", value: "stop" },
                ),
            );
          return sub;
        });
      if (stopped) return;
      const created = await manager.create(slash.toJSON());
      const old = state.commandId;
      if (created.id !== old) {
        await save({ commandId: created.id });
        if (typeof old === "string") await manager.delete(old).catch(report);
      }
    }
    function start(user: string, links: boolean) {
      const s: Session = {
        user,
        token: randomBytes(9).toString("hex"),
        links,
        expires: Date.now() + 900000,
        query: "",
        collection: "",
        type: "",
        page: 0,
        selected: "",
        offset: 0,
        picker: "",
        order: "",
      };
      if (sessions.size >= 2000) sessions.delete(sessions.keys().next().value!);
      sessions.set(s.token, s);
      return s;
    }
    async function handle(i: Interaction) {
      if (!i.inGuild() || i.guildId !== guildId) return;
      if (i.isChatInputCommand() || i.isAutocomplete()) {
        if (i.commandName !== command) return;
      } else if (
        !(i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) ||
        !i.customId.startsWith("dc:")
      )
        return;
      const items = current();
      const admin = i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
      const role = String(cfg.CATALOG_ROLE ?? "");
      const roles = i.member?.roles;
      const allowed =
        admin ||
        !role ||
        (Array.isArray(roles) ? roles.includes(role) : roles?.cache.has(role));
      const slash = i.isChatInputCommand() && i.commandName === command;
      const component =
        (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) &&
        i.customId.startsWith("dc:");
      if (!slash && !component) return;
      const privateMsg = (content: string) =>
        i.reply({
          content,
          flags: MessageFlags.Ephemeral,
          allowedMentions: { parse: [] },
        });
      if (!allowed) {
        await privateMsg("คุณไม่มีสิทธิ์ดูสินค้านี้");
        return;
      }
      const sub = slash ? i.options.getSubcommand() : "";
      if (slash) {
        if (!admin) {
          await privateMsg("ต้องมีสิทธิ์จัดการเซิร์ฟเวอร์");
          return;
        }
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        if (sub === "sync") {
          if (sub === "sync") await refresh(true);
          await i.editReply(
            checked
              ? "เปิดขาย " +
                  current().length +
                  " รายการ · ตรวจสอบล่าสุด <t:" +
                  Math.floor(checked / 1000) +
                  ":R>" +
                  (rows.some((p) => p.credit) ? "\n" + credit : "")
              : "ยังไม่มีข้อมูล กรุณาตั้งค่าฟีดหรือนำเข้าสินค้า",
          );
          return;
        }
        if (sub === "announce-all") {
          const action = i.options.getString("action") || "start";
          if (batching || posting) {
            await i.editReply("กำลังจัดการประกาศ กรุณารอสักครู่");
            return;
          }
          batching = true;
          try {
            await job;
            if (action === "stop") {
              await save({ queue: null });
              queue = undefined;
              await i.editReply("หยุดและล้างคิวแล้ว");
            } else if (action === "status" || (queue && !queue.paused)) {
              await i.editReply(
                queue
                  ? "ส่งแล้ว " +
                      queue.sent +
                      " รายการ · " +
                      (queue.channel !== cfg.CATALOG_CHANNEL
                        ? "เปลี่ยนห้องแล้ว โปรดล้างคิว"
                        : queue.paused
                          ? "พักคิว ตรวจสอบสิทธิ์แล้วเลือกทำต่อ"
                          : "กำลังทยอยส่ง")
                  : "ไม่มีคิวค้าง",
              );
            } else if (
              !cfg.CATALOG_CHANNEL ||
              !items.length ||
              (queue && queue.channel !== cfg.CATALOG_CHANNEL)
            ) {
              await i.editReply(
                "ตรวจห้องประกาศและสินค้า หากเปลี่ยนห้องให้ล้างคิวเดิมก่อน",
              );
            } else {
              const target = await channel(String(cfg.CATALOG_CHANNEL));
              if (
                client.user &&
                !target
                  .permissionsFor(client.user)
                  ?.has([
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.EmbedLinks,
                  ])
              )
                throw Error("ต้องมีสิทธิ์ส่งข้อความและ Embed");
              const next: Batch = queue
                ? { ...queue, paused: false }
                : {
                    channel: String(cfg.CATALOG_CHANNEL),
                    after: "",
                    sent: 0,
                    id: randomBytes(8).toString("hex"),
                    due: 0,
                  };
              await save({ queue: next });
              queue = next;
              await i.editReply(
                "ทยอยส่งไปที่ <#" +
                  next.channel +
                  "> ทีละเซ็ต สูงสุด 12 ชิ้นต่อโพสต์ ห่างกัน " +
                  shop.delay +
                  " วินาที",
              );
            }
          } finally {
            batching = false;
            tick();
          }
          return;
        }
        if (sub !== "panel" && sub !== "link-panel") {
          await i.editReply("ใช้แผงสินค้าเพื่อเลือกดูรายการ");
          return;
        }
        const links = sub === "link-panel";
        await panel(
          links,
          String(
            (links ? cfg.CATALOG_LINK_CHANNEL : cfg.CATALOG_PANEL_CHANNEL) ||
              i.channelId,
          ),
        );
        await i.editReply("ส่งเรียบร้อย");
        return;
      }
      const [, key, arg] = component ? i.customId.split(":") : [];
      const opening = [
        "open",
        "links",
        "find",
        "findLink",
        "new",
        "sale",
        "collection",
      ].includes(key!);
      const s = opening
        ? start(i.user.id, key === "links" || key === "findLink")
        : sessions.get(key!);
      if (s && opening && s.links) s.publicRoom = i.channelId ?? "";
      if (!s || s.user !== i.user.id || s.expires < Date.now()) {
        await privateMsg("หมดเวลา กรุณาเปิดสมุดใหม่");
        return;
      }
      if (!checked || Date.now() - checked > 3600000) {
        await privateMsg("กำลังรอตรวจสอบข้อมูลสินค้า กรุณาลองใหม่ภายหลัง");
        return;
      }
      if ((s.links && s.publicRoom !== i.channelId) || s.sending) {
        await privateMsg("รายการนี้ถูกส่งแล้วหรืออยู่คนละห้อง");
        return;
      }
      if (key === "new" || key === "sale") s.order = key;
      if (key === "collection") s.picker = key;
      if (arg === "confirm" && s.links && i.isButton()) {
        if (!s.tier || !s.selected) {
          await privateMsg("เลือกสินค้าและสถานะ Nitro ก่อน");
          return;
        }
        s.sending = true;
        try {
          await i.deferUpdate();
          await refresh();
          const p = current().find((p) => p.id === s.selected);
          if (
            !p ||
            s.revision !== fingerprint(p) ||
            (s.tier === "nitro" && !p.nitro)
          ) {
            sessions.delete(s.token);
            await i.editReply({
              content: "ราคาเปลี่ยนหรือสินค้าหมด กรุณาเลือกใหม่",
              components: [],
              embeds: [],
              attachments: [],
            });
            return;
          }
          const target = await channel(i.channelId);
          const msg = detail(ctx, p, false);
          const label =
            s.tier === "nitro"
              ? "มี Nitro · " + p.nitro
              : "ไม่มี Nitro · " + (p.sale || p.price);
          msg.content = [
            "🛒 <@" + i.user.id + "> · **" + p.name + "** · " + label,
            "SKU " + p.id + " · <" + p.url + ">",
            p.credit ? credit : "",
          ]
            .filter(Boolean)
            .join("\n");
          msg.allowedMentions = { parse: [] };
          msg.nonce = s.token;
          msg.enforceNonce = true;
          await target.send(
            attachFrame(
              msg,
              i.appPermissions?.has(PermissionFlagsBits.AttachFiles)
                ? await frames.preview(p)
                : undefined,
              p,
            ),
          );
          sessions.delete(s.token);
          await i.editReply({
            content: "ยืนยันและส่งสินค้าแล้ว",
            components: [],
            embeds: [],
            attachments: [],
          });
        } finally {
          s.sending = false;
        }
        return;
      }
      if (key === "open" && arg) {
        const found = items.find((x) => digest(x.collection) === arg);
        if (!found) {
          await privateMsg("เซ็ตนี้สิ้นสุดการขายแล้ว");
          return;
        }
        s.collection = found.collection;
      }
      if (
        component &&
        !i.isModalSubmit() &&
        (key === "find" || key === "findLink" || arg === "search")
      ) {
        const field = new TextInputBuilder()
          .setCustomId("query")
          .setStyle(TextInputStyle.Short)
          .setLabel("ชื่อ ชื่อย่อ หรือรหัสสินค้า")
          .setMaxLength(90);
        await i.showModal(
          new ModalBuilder()
            .setTitle("ค้นหาสินค้า")
            .setCustomId("dc:" + s.token + ":query")
            .addComponents(
              new ActionRowBuilder<TextInputBuilder>().addComponents(field),
            ),
        );
        return;
      }
      if (!opening && component) {
        if (arg !== "nitro" && arg !== "regular") delete s.tier;
        switch (arg) {
          case "regular":
          case "nitro":
            if (s.links) s.tier = arg;
            break;
          case "prev":
            s.page--;
            break;
          case "next":
            s.page++;
            break;
          case "more":
            s.offset++;
            break;
          case "less":
            s.offset--;
            break;
          case "collection":
          case "type":
            s.picker = arg;
            s.offset = 0;
            break;
          case "filter":
            if (
              i.isStringSelectMenu() &&
              (s.picker === "collection" || s.picker === "type")
            )
              s[s.picker] = i.values[0]!;
            s.picker = "";
            s.page = 0;
            break;
          case "choose":
            if (i.isStringSelectMenu()) s.selected = i.values[0]!;
            break;
          case "itemPrev":
          case "itemNext": {
            const candidates = filtered(items, s);
            const index = candidates.findIndex((p) => p.id === s.selected);
            s.selected =
              index < 0
                ? ""
                : (candidates[index + (arg === "itemPrev" ? -1 : 1)]?.id ?? "");
            break;
          }
          case "back":
            s.selected = "";
            s.picker = "";
            break;
          case "home":
          case "new":
          case "sale":
          case "query":
            Object.assign(s, {
              selected: "",
              picker: "",
              page: 0,
              collection: "",
              type: "",
              order: arg,
              query: i.isModalSubmit()
                ? i.fields.getTextInputValue("query")
                : "",
            });
            break;
        }
      }
      const revision = items.find((p) => p.id === s.selected);
      if (revision) {
        if (s.revision !== fingerprint(revision)) delete s.tier;
        s.revision = fingerprint(revision);
      }
      let msg = view(ctx, items, s);
      const selected = items.find((p) => p.id === s.selected);
      if (
        selected?.frame &&
        i.appPermissions?.has(PermissionFlagsBits.AttachFiles)
      )
        msg = attachFrame(msg, await frames.preview(selected), selected);
      if (opening || i.isModalSubmit())
        await i.reply({
          ...msg,
          ...(s.links ? {} : { flags: MessageFlags.Ephemeral }),
        } as InteractionReplyOptions);
      else if (i.isMessageComponent())
        await i.update({ ...msg, attachments: [] } as MessageEditOptions);
    }
    const listener = (i: Interaction) => {
      void handle(i).catch(async (e) => {
        if (i.isRepliable() && !i.replied) {
          const content = "ดำเนินการไม่สำเร็จ ตรวจสอบการตั้งค่าและสิทธิ์บอท";
          await (
            i.deferred
              ? i.editReply(content)
              : i.reply({ content, flags: MessageFlags.Ephemeral })
          ).catch(() => {});
        }
        await report(e);
      });
    };
    let initialized = false;
    const ready = () => {
      if (!initialized) {
        initialized = true;
        void register()
          .then(() => refresh())
          .catch(report);
      }
    };
    client.on("interactionCreate", listener);
    client.once("clientReady", ready);
    if (client.isReady()) ready();
    const batchTimer = setInterval(tick, 1000);
    const timer = setInterval(() => {
      for (const [key, s] of sessions)
        if (s.expires < Date.now()) sessions.delete(key);
      if (client.isReady()) void refresh().catch(report);
    }, 60000);
    return async () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(batchTimer);
      await job;
      client.off("interactionCreate", listener);
      client.off("clientReady", ready);
      await frames.stop();
      await running?.catch(() => {});
    };
  },
};
