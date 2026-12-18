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
      isChatInputCommand: () => true,
      isButton: () => false,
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
    assert.match(msg.content, /Data from itemshop.gg/);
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
