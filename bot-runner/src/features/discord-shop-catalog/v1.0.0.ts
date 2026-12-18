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
  match,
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
    const save = async (patch: Record<string, unknown>) => {
      const next = { ...state, ...patch };
      await ctx.saveRuntimeState(next);
      state = next;
    };
    async function channel(id: string) {
      const c = await client.channels.fetch(id);
      if (!c || c.isDMBased() || c.guildId !== guildId || !c.isSendable())
        throw Error("ตรวจสอบห้อง Discord และสิทธิ์ส่งข้อความ");
      return c;
    }
    async function post(group: Product[], event: string) {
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
          description: group
            .slice(0, 10)
            .map(
              (p) =>
                p.name +
                " · " +
                price(p, cfg.CATALOG_EXTRA !== false).slice(0, 190),
            )
            .join("\n"),
        },
        [buttons(...actions)],
      );
      const sent = await target.send(msg);
      if (cfg.CATALOG_THREAD) {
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
    async function poll(force = false) {
      const data = cfg.CATALOG_LOCAL
        ? { products: cfg.CATALOG_PRODUCTS, checkedAt: Date.now() }
        : await ctx.catalog(force);
      if (stopped || !data.products || Date.now() - data.checkedAt > 3600000)
        return;
      rows = products(data.products, cfg.CATALOG_OVERRIDES);
      const banners = cfg.CATALOG_BANNERS as Record<string, string> | undefined;
      rows = rows.map((p) => {
        const banner = banners?.[p.collection];
        if (!banner || !url(banner)) return p;
        const custom = { ...p, banner };
        delete custom.bannerVideo;
        return custom;
      });
      checked = data.checkedAt;
      if (!cfg.CATALOG_LOCAL && cfg.CATALOG_ANIMATION !== false)
        frames.update(current());
      // Enabling a second source changes almost every fingerprint at once.
      const enriched = rows.length
        ? rows.some((p) => p.enriched === true)
        : state.enriched === true;
      const previous =
        typeof state.catalog === "string" &&
        enriched === (state.enriched === true)
          ? state.catalog
          : undefined;
      const { groups, seen, next } = changes(current(), previous);
      if (cfg.CATALOG_CHANNEL) {
        for (const group of groups.values()) {
          if (stopped) return;
          await post(group, "สินค้าใหม่ / อัปเดต");
          if (stopped) return;
          for (const p of group) seen.add(fingerprint(p));
          await save({ catalog: [...seen.values()].join(""), enriched });
        }
      }
      const snapshot = [...next.values()].join("");
      if (
        !stopped &&
        (snapshot !== state.catalog || enriched !== (state.enriched === true))
      )
        await save({ catalog: snapshot, enriched });
    }
    function refresh(force = false) {
      return (running ??= poll(force).finally(() => {
        running = undefined;
      }));
    }
    const actions = {
      browse: "เปิดสมุดสินค้า",
      search: "ค้นหาสินค้า",
      link: "รับลิงก์",
      new: "มาใหม่",
      sale: "ลดราคา",
      collection: "เลือกเซ็ต",
      panel: "ส่งแผงสมุดสินค้า",
      "link-panel": "ส่งแผงรับลิงก์",
      sync: "ตรวจสอบข้อมูล",
      status: "ดูสถานะ",
      publish: "ประกาศเซ็ต",
      announce: "ประกาศสินค้า",
    };
    async function register() {
      const manager = client.application!.commands;
      const existing = (await manager.fetch()).find((c) => c.name === command);
      if (existing && existing.id !== state.commandId)
        throw Error("ชื่อคำสั่งซ้ำ /" + command);
      const slash = new SlashCommandBuilder()
        .setName(command)
        .setDescription("Discord Shop")
        .setDMPermission(false);
      for (const [key, label] of Object.entries(actions))
        slash.addSubcommand((sub) => {
          sub.setName(key).setDescription(label);
          if (["search", "link", "publish", "announce"].includes(key))
            sub.addStringOption((o) =>
              o
                .setName("query")
                .setDescription("ชื่อ ชื่อย่อ รหัส หรือเซ็ต")
                .setMaxLength(90)
                .setAutocomplete(true)
                .setRequired(key !== "link"),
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
      if (i.isAutocomplete() && i.commandName === command) {
        const q = i.options.getFocused();
        const results = allowed ? items.filter((p) => match(p, q)) : [];
        const values =
          i.options.getSubcommand() === "publish"
            ? [...new Set(results.map((p) => p.collection))].map((name) => ({
                name,
                value: name,
              }))
            : results.map((p) => ({ name: p.name, value: p.id }));
        await i.respond(values.slice(0, 25));
        return;
      }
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
      if (
        slash &&
        [
          "panel",
          "link-panel",
          "sync",
          "status",
          "publish",
          "announce",
        ].includes(sub)
      ) {
        if (!admin) {
          await privateMsg("ต้องมีสิทธิ์จัดการเซิร์ฟเวอร์");
          return;
        }
        await i.deferReply({ flags: MessageFlags.Ephemeral });
        if (sub === "sync" || sub === "status") {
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
        if (sub === "publish" || sub === "announce") {
          const q = i.options.getString("query", true);
          const group = items.filter((p) =>
            sub === "publish" ? p.collection === q : p.id === q,
          );
          if (!group.length || !cfg.CATALOG_CHANNEL) {
            await i.editReply("เลือกสินค้าจากคำแนะนำและตั้งห้องประกาศก่อน");
            return;
          }
          await post(group, "สินค้าแนะนำ");
        } else {
          const links = sub === "link-panel";
          const target = await channel(
            String(
              (links ? cfg.CATALOG_LINK_CHANNEL : cfg.CATALOG_PANEL_CHANNEL) ||
                i.channelId,
            ),
          );
          const label = String(
            (links ? cfg.CATALOG_LINK_LABEL : cfg.CATALOG_LABEL) ||
              (links ? "รับลิงก์" : "เปิดสมุดสินค้า"),
          );
          await target.send(
            template(
              ctx,
              links ? "links" : "panel",
              { count: String(items.length) },
              [
                buttons(
                  button(links ? "links" : "open", label),
                  button(links ? "findLink" : "find", "ค้นหา"),
                ),
              ],
            ),
          );
        }
        await i.editReply("ส่งเรียบร้อย");
        return;
      }
      const [, key, arg] = component ? i.customId.split(":") : [];
      const opening =
        slash || ["open", "links", "find", "findLink"].includes(key!);
      const s = opening
        ? start(
            i.user.id,
            sub === "link" || key === "links" || key === "findLink",
          )
        : sessions.get(key!);
      if (!s || s.user !== i.user.id || s.expires < Date.now()) {
        await privateMsg("หมดเวลา กรุณาเปิดสมุดใหม่");
        return;
      }
      if (!checked || Date.now() - checked > 3600000) {
        await privateMsg("กำลังรอตรวจสอบข้อมูลสินค้า กรุณาลองใหม่ภายหลัง");
        return;
      }
      if (slash) {
        const query = i.options.getString("query") ?? "";
        if (items.some((p) => p.id === query)) s.selected = query;
        else s.query = query;
        if (sub === "new" || sub === "sale") s.order = sub;
        if (sub === "collection") s.picker = sub;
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
        switch (arg) {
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
          flags: MessageFlags.Ephemeral,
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
    const timer = setInterval(() => {
      for (const [key, s] of sessions)
        if (s.expires < Date.now()) sessions.delete(key);
      if (client.isReady()) void refresh().catch(report);
    }, 60000);
    return async () => {
      stopped = true;
      clearInterval(timer);
      client.off("interactionCreate", listener);
      client.off("clientReady", ready);
      await frames.stop();
      await running?.catch(() => {});
    };
  },
};
