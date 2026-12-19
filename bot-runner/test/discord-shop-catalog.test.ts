import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { MessageFlags } from "discord.js";
import {
  changes,
  live,
  products,
  match,
} from "../src/features/discord-shop-catalog/catalog.js";
import { view } from "../src/features/discord-shop-catalog/view.js";
import { catalogFeature } from "../src/features/discord-shop-catalog/v1.0.0.js";
const p = {
  id: "one",
  name: "Sakura Dreams",
  collection: "Spring",
  price: "THB 49",
  type: "Frame",
  available: true,
  aliases: ["ซากุระ"],
  url: "https://discord.com/shop",
  animation: "https://example.org/a.gif",
};
test("availability, aliases and unsafe URLs", () => {
  assert(match(p, "SD") && match(p, "ซา") && match(p, "dream"));
  assert.deepEqual(
    live(
      products([
        p,
        { ...p, id: "old", expiresAt: "2000-01-01T00:00:00Z" },
        { ...p, id: "future", startsAt: "2099-01-01T00:00:00Z" },
        { ...p, id: "off", available: false },
      ]),
    ),
    [p],
  );
  assert.throws(() =>
    products([{ ...p, url: "https://discord.com.example.org" }]),
  );
  assert.throws(() => products([p, p]));
  assert.equal(live(products([p], [{ id: "one", hidden: true }])).length, 0);
});
test("silent first load, restart, price changes and return to sale", () => {
  const first = changes([p], undefined);
  assert.equal(first.groups.size, 0);
  const saved = [...first.next.values()].join("");
  assert.equal(changes([p], saved).groups.size, 0);
  assert.equal(changes([{ ...p, price: "USD 4" }], saved).groups.size, 1);
  assert.equal(changes([], saved).next.size, 0);
  assert.equal(changes([p], "").groups.size, 1);
});
test("select pages stay under 25 options and animated links are preserved", () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    ...p,
    id: String(i),
    collection: "Set " + i,
  }));
  const ctx = {
    config: {},
    presentations: {
      catalog_product: { embed: { title: "{{name}}", image_url: "{{image}}" } },
    },
  };
  const s = {
    token: "abc",
    picker: "collection",
    offset: 1,
    query: "",
    page: 0,
    links: true,
  };
  assert.equal(
    view(ctx, rows, s).components[0].toJSON().components[0].options.length,
    5,
  );
  const msg = view(ctx, rows, { ...s, picker: "", selected: "2" });
  assert.equal(msg.embeds[0].image.url, p.animation);
  assert.equal(msg.content, "<" + p.url + ">");
});
test("registration, private browse and owner isolation", async () => {
  const client = Object.assign(new EventEmitter(), {
    isReady: () => true,
    application: {
      commands: {
        fetch: async () => [],
        create: async (x) => ({ id: "cmd", ...x }),
      },
    },
  });
  const states = [],
    errors = [];
  const dispose = await catalogFeature.activate({
    guildId: "g",
    client,
    config: { CATALOG_LOCAL: true, CATALOG_PRODUCTS: [p] },
    runtimeState: {},
    saveRuntimeState: async (x) => states.push(x),
    reportFeatureError: async (_, e) => errors.push(e),
  });
  try {
    await new Promise((r) => setImmediate(r));
    const replies = [];
    const i = {
      user: { id: "u" },
      inGuild: () => true,
      guildId: "g",
      memberPermissions: { has: () => false },
      isAutocomplete: () => false,
      isChatInputCommand: () => false,
      isButton: () => true,
      customId: "dc:open",
      isStringSelectMenu: () => false,
      isModalSubmit: () => false,
      isRepliable: () => true,
      commandName: "catalog",
      options: { getSubcommand: () => "browse", getString: () => null },
      reply: async (x) => replies.push(x),
    };
    client.emit("interactionCreate", i);
    assert.equal(replies[0].flags, MessageFlags.Ephemeral);
    const customId = replies[0].components[0].toJSON().components[0].custom_id;
    client.emit("interactionCreate", {
      ...i,
      user: { id: "v" },
      isChatInputCommand: () => false,
      isButton: () => true,
      customId,
    });
    assert.match(replies[1].content, /หมดเวลา/);
    assert.equal(states.length, 2);
    assert.deepEqual(errors, []);
  } finally {
    await dispose();
  }
  assert.equal(client.listenerCount("interactionCreate"), 0);
});
test("full feed fits persistent runtime state and credits appear on detail and list", () => {
  const rows = products(
    Array.from({ length: 2000 }, (_, i) => ({
      ...p,
      id: String(i),
      credit: "https://itemshop.gg/discord",
    })),
  );
  const snapshot = [...changes(rows, undefined).next.values()].join("");
  assert(
    JSON.stringify({ catalog: snapshot, commandId: "123456789123456789" })
      .length < 16384,
  );
  const ctx = {
    config: {},
    presentations: { catalog_product: { embed: { title: "{{name}}" } } },
  };
  for (const selected of ["", "1"]) {
    const msg = view(ctx, rows, { selected, query: "", page: 0, links: true });
    assert.match(msg.content, /itemshop.gg/);
  }
});

test("shows Nitro and Orbs with animation and keeps WebM in link buttons", () => {
  const item = {
    ...p,
    nitro: "4.99 USD",
    price: "5.99 USD",
    orbs: "4100",
    image: "https://example.org/still.png",
    video: "https://example.org/bundle.webm",
    bannerVideo: "https://example.org/banner.webm",
  };
  const ctx = {
    config: {},
    presentations: {
      catalog_product: {
        embed: { description: "{{price}}", image_url: "{{image}}" },
      },
    },
  };
  const state = {
    query: "",
    token: "session",
    selected: p.id,
    links: false,
    page: 0,
  };
  const message = view(ctx, products([item]), state);
  assert.equal(
    message.embeds[0].description,
    "5.99 USD · Nitro 4.99 USD · 4100 Orbs",
  );
  assert.equal(message.embeds[0].image.url, p.animation);
  assert.deepEqual(
    message.components[0]
      .toJSON()
      .components.slice(-2)
      .map((x) => x.url),
    [item.video, item.bannerVideo],
  );
  const still = view(
    { ...ctx, config: { CATALOG_ANIMATION: false, CATALOG_EXTRA: false } },
    [item],
    state,
  );
  assert.equal(still.embeds[0].image.url, item.image);
  assert.equal(still.embeds[0].description, "5.99 USD");
  assert.throws(() => products([{ ...item, video: "javascript:alert(0)" }]));
});
test("turning on enrichment never publishes a whole store as new", async () => {
  const client = Object.assign(new EventEmitter(), {
    isReady: () => true,
    application: {
      commands: {
        fetch: async () => [],
        create: async (x) => ({ id: "cmd", ...x }),
      },
    },
    channels: {
      fetch: async () => {
        throw Error("unexpected post");
      },
    },
  });
  const errors = [],
    states = [];
  const dispose = await catalogFeature.activate({
    guildId: "g",
    client,
    config: { CATALOG_CHANNEL: "channel" },
    runtimeState: { catalog: "old-data", commandId: "cmd" },
    catalog: async () => ({
      products: [{ ...p, enriched: true }],
      checkedAt: Date.now(),
      configured: true,
    }),
    saveRuntimeState: async (value) => states.push(value),
    reportFeatureError: async (_, e) => errors.push(e),
  });
  try {
    await new Promise((r) => setImmediate(r));
    assert.equal(states[0].enriched, true);
    assert.deepEqual(errors, []);
  } finally {
    await dispose();
  }
});

import sharp from "sharp";
import {
  canRender,
  renderFrame,
  FrameCache,
} from "../src/features/discord-shop-catalog/frames.js";
import {
  attachFrame,
  detail,
} from "../src/features/discord-shop-catalog/view.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const sample = {
  ...p,
  animation: undefined,
  id: "123456789123456789",
  image: "https://example.org/original.png",
  enriched: true,
  type: "Profile Frame",
  frame: {
    inner_width: 1200,
    overflow_horizontal: 56,
    overflow_top: 304,
    overflow_bottom: 140,
    layers: [
      {
        id: "123456789123456788",
        order: "front",
        type: "staple",
        anchor: "top",
      },
    ],
  },
} as const;
test("frame previews use validated layers, loop and preserve the original on cache miss", async () => {
  assert(!canRender({ ...sample, animation: p.animation }));
  assert(
    !canRender({
      ...sample,
      frame: {
        ...sample.frame,
        layers: [{ ...sample.frame.layers[0], id: "../other" }],
      },
    }),
  );
  assert(canRender(sample));
  const gif = await renderFrame(
    sample,
    new AbortController().signal,
    async () =>
      sharp({
        create: { width: 100, height: 30, channels: 4, background: "#147af2" },
      })
        .png()
        .toBuffer(),
  );
  const meta = await sharp(gif, { animated: true }).metadata();
  assert.equal(meta.format, "gif");
  assert(meta.pages > 1);
  assert.equal(meta.loop, 0);
  assert.equal(
    meta.delay.reduce((a, b) => a + b, 0),
    3200,
  );
  const ctx = {
    config: {},
    presentations: {
      catalog_product: { embed: { title: "{{name}}", image_url: "{{image}}" } },
    },
  };
  const msg = detail(ctx, sample, false);
  assert.equal(attachFrame(msg, undefined, sample), msg);
  const preview = attachFrame(msg, gif, sample);
  assert.equal(
    preview.embeds[0].image.url,
    "attachment://frame-" + sample.id + ".gif",
  );
  assert.equal(preview.files[0].attachment, gif);
  assert.match(preview.content, /ภาพจำลอง/);
});
test("cache excludes expired and removed frames", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "test-frames-"));
  const calls = [];
  const cache = new FrameCache(
    async (e) => {
      throw e;
    },
    dir,
    async (p) => {
      calls.push(p.id);
      return Buffer.from("preview");
    },
  );
  t.after(async () => {
    await cache.stop();
    await rm(dir, { recursive: true, force: true });
  });
  cache.update([
    { ...sample, id: "123456789123456780", expiresAt: "2000-01-01T00:00:00Z" },
    sample,
  ]);
  for (let i = 0; i < 100 && !(await cache.preview(sample)); i++)
    await delay(10);
  assert.equal((await cache.preview(sample))?.toString(), "preview");
  assert.deepEqual(calls, [sample.id]);
  cache.update([]);
  assert.equal(await cache.preview(sample), undefined);
});
test("setting a Thai pair clears foreign sale pricing", () => {
  const [row] = products(
    [{ ...p, price: "10 USD", nitro: "9 USD", sale: "8 USD" }],
    [{ id: p.id, price: "299 THB", nitro: "249 THB" }],
  );
  assert.equal(row.price, "299 THB");
  assert.equal(row.nitro, "249 THB");
  assert.equal(row.sale, undefined);
});

import {
  settings,
  quote,
} from "../src/features/discord-shop-catalog/pricing.js";
import {
  contactSheet,
  nextPage,
  position,
} from "../src/features/discord-shop-catalog/announcements.js";
test("all 19 THB tiers, surcharge, sale, manual override and unmapped prices", () => {
  const shop = settings({});
  const row = {
    ...p,
    type: "Profile Frame",
    price: "209 THB",
    nitro: "99 THB",
    sale: "339 THB",
  };
  assert.equal(shop.tiers.length, 19);
  for (const t of shop.tiers) {
    const q = quote({ ...row, price: t.thb + ".00 THB" }, shop);
    assert.equal(q.nitro, t.shop + " THB");
    assert.equal(q.price, t.shop + 10 + " THB");
  }
  assert.equal(quote(row, { ...shop, base: "sale" }).price, "85 THB");
  assert.equal(quote(row, { ...shop, base: "nitro" }).price, "สอบถามราคา");
  assert.equal(
    quote({ ...row, price: "99 USD", usdThb: 34 }, shop).price,
    "สอบถามราคา",
  );
  assert.equal(
    products([row], [{ id: p.id, price: "70 THB", nitro: "60 THB" }], shop)[0]
      .price,
    "70 THB",
  );
  assert.equal(products([row], [], shop)[0].price, "55 THB");
  assert.equal(
    live(
      products([row], [], {
        ...shop,
        collections: { Spring: { hidden: true } },
      }),
    ).length,
    0,
  );
});
test("all active SKUs are sent exactly once across set and page boundaries", async () => {
  const rows = Array.from({ length: 2000 }, (_, i) => ({
    ...p,
    id: String(i),
    collection: "Set " + (i % 103),
    hidden: i === 27,
    available: i !== 3,
  }));
  const ids = new Set();
  let after = "";
  while (true) {
    const page = nextPage(rows, after);
    if (!page.length) break;
    assert(page.length <= 12);
    assert.equal(new Set(page.map((p) => p.collection)).size, 1);
    for (const item of page) {
      assert(!ids.has(item.id));
      ids.add(item.id);
    }
    after = position(page.at(-1));
  }
  assert.equal(ids.size, 1998);
  assert(!ids.has("3") && !ids.has("27"));
  let loads = 0;
  const img = await contactSheet(
    [
      { ...p, image: "https://cdn.discordapp.com/a.png" },
      { ...p, image: "https://cdn.discordapp.com.example.org/unsafe" },
    ],
    async () => {
      loads++;
      return sharp({
        create: { width: 10, height: 10, channels: 3, background: "red" },
      })
        .png()
        .toBuffer();
    },
  );
  assert.equal(loads, 1);
  assert.equal((await sharp(img).metadata()).width, 480);
});
async function harness(rows, runtimeState = {}) {
  const sent = [],
    replies = [],
    errors = [],
    states = [],
    registered = [];
  const edited = [];
  const channel = {
    messages: { edit: async (id, msg) => edited.push({ id, msg }) },
    isDMBased: () => false,
    isSendable: () => true,
    guildId: "g",
    send: async (msg) => {
      sent.push(msg);
      return { id: "sent" };
    },
  };
  const client = Object.assign(new EventEmitter(), {
    isReady: () => true,
    channels: { fetch: async () => channel },
    application: {
      commands: {
        fetch: async () => [],
        create: async (c) => {
          registered.push(c);
          return { id: "cmd" };
        },
      },
    },
  });
  const dispose = await catalogFeature.activate({
    guildId: "g",
    client,
    runtimeState,
    config: {
      CATALOG_CHANNEL: "room",
      CATALOG_LOCAL: true,
      CATALOG_PRODUCTS: rows,
    },
    presentations: {
      catalog_product: {
        embed: {
          title: "{{name}}",
          description: "{{price}}",
          image_url: "{{image}}",
        },
      },
      catalog_panel: { embed: { title: "Shop" } },
      catalog_update: {
        embed: { title: "{{collection}}", description: "{{description}}" },
      },
    },
    saveRuntimeState: async (x) => states.push(x),
    reportFeatureError: async (_, e) => errors.push(e),
  });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  await flush();
  function click(
    id,
    user = "customer",
    choice = "",
    admin = false,
    action = null,
  ) {
    const reply = async (m) => replies.push(m);
    client.emit("interactionCreate", {
      guildId: "g",
      channelId: "room",
      user: { id: user },
      inGuild: () => true,
      memberPermissions: { has: () => admin },
      isAutocomplete: () => false,
      isChatInputCommand: () => !id,
      isButton: () => !!id && !choice,
      isStringSelectMenu: () => !!id && !!choice,
      isModalSubmit: () => false,
      isMessageComponent: () => !!id,
      isRepliable: () => true,
      commandName: "catalog",
      options: { getSubcommand: () => choice, getString: () => action },
      values: [choice],
      customId: id,
      reply,
      editReply: reply,
      update: reply,
      deferReply: async () => {},
      deferUpdate: async () => {},
    });
    return flush();
  }
  return { dispose, sent, edited, replies, errors, states, registered, click };
}
test("public link confirmation belongs to the requester and cannot be replayed", async (t) => {
  const h = await harness([{ ...p, nitro: "39 THB" }]);
  t.after(h.dispose);
  assert.deepEqual(
    h.registered[0].options.map((x) => x.name),
    ["panel", "link-panel", "sync", "announce-all"],
  );
  await h.click("dc:links");
  assert.equal(h.replies[0].flags, undefined);
  const choose = h.replies[0].components[0].toJSON().components[0].custom_id;
  await h.click(choose, "customer", p.id);
  await h.click(choose.replace(":choose", ":nitro"));
  const confirm = choose.replace(":choose", ":confirm");
  await h.click(confirm, "intruder");
  assert.equal(h.sent.length, 0);
  await Promise.all([h.click(confirm), h.click(confirm)]);
  await h.click(confirm);
  assert.deepEqual(h.errors, []);
  assert.equal(h.sent.length, 1);
  assert.match(h.sent[0].content, /customer.*39 THB/);
  assert.equal(h.sent[0].embeds[0].image.url, p.animation);
  assert(h.sent[0].content.includes(p.url));
});
test("bulk sends require Manage Guild, persist checkpoints, resume and stop", async (t) => {
  const rows = Array.from({ length: 15 }, (_, i) => ({
    ...p,
    id: String(100 + i),
    name: "Item" + i,
  }));
  const h = await harness(rows);
  await h.click("", "viewer", "announce-all");
  assert.equal(h.sent.length, 0);
  await h.click("", "manager", "announce-all", true);
  await h.click("", "manager", "announce-all", true);
  assert.equal(h.sent.length, 1);
  assert.equal(h.states.at(-1).queue.sent, 12);
  assert.deepEqual(h.errors, []);
  const state = structuredClone(h.states.at(-1));
  await h.click("", "manager", "announce-all", true, "status");
  assert.match(h.replies.at(-1), /12/);
  await h.click("", "manager", "announce-all", true, "stop");
  assert.equal(h.states.at(-1).queue, null);
  await h.dispose();
  state.queue.due = 0;
  const restarted = await harness(rows, state);
  t.after(restarted.dispose);
  await delay(1150);
  assert.equal(restarted.sent.length, 1);
  assert.match(restarted.sent[0].embeds[0].description, /Item14/);
  assert.doesNotMatch(restarted.sent[0].embeds[0].description, /Item11/);
  assert.deepEqual(restarted.errors, []);
});

test("cover shows live recommendation and refuses to confirm an expired item", async (t) => {
  const rows = [{ ...p, nitro: "39 THB" }];
  const h = await harness(rows);
  t.after(h.dispose);
  await h.click("", "manager", "panel", true);
  assert.equal(h.sent[0].embeds[1].image.url, p.animation);
  assert.equal(h.states.at(-1).bookPanel.id, "sent");
  await h.click("dc:links");
  const choose = h.replies.at(-1).components[0].toJSON()
    .components[0].custom_id;
  await h.click(choose, "customer", p.id);
  await h.click(choose.replace(":choose", ":regular"));
  rows[0].available = false;
  await h.click(choose.replace(":choose", ":confirm"));
  assert.equal(h.sent.length, 1);
  assert.match(h.replies.at(-1).content, /สินค้าหมด/);
  assert.equal(h.edited[0].id, "sent");
  assert.equal(h.edited[0].msg.embeds.length, 1);
  assert.deepEqual(h.errors, []);
});
