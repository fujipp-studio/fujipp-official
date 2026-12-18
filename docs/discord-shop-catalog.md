# Discord Shop Catalog 1.0.0

Deploy both catalog migrations in order, then release Backend, Runner and the settings UI together. Publish the draft through the existing feature workflow. The default command is /catalog to avoid Shop Status. Admin actions require Manage Guild. Give the bot View Channel, Send Messages and Embed Links in each destination. Thread delivery also needs Create Public Threads and Send Messages in Threads.

## Automatic itemshop.gg and DiscordQuest sync

Set these values in the Backend runtime env file for an authorized installation. Turn off CATALOG_LOCAL in the bot settings. The two public endpoints require no Discord account or API token.

```dotenv
DISCORD_CATALOG_URL=https://itemshop.gg/api/v1/shop/discord
DISCORD_CATALOG_QUEST_ENABLED=true
DISCORD_CATALOG_INTERVAL_MS=900000
```

Keep the [Data from itemshop.gg](https://itemshop.gg/discord) link visible and follow the [API terms](https://itemshop.gg/developers). Do not resell the feed. DiscordQuest enrichment defaults to off. Its [API documentation](https://discordquest.com/document/) describes a public read-only feed. Review [the terms](https://discordquest.com/terms/) and [the www version](https://www.discordquest.com/terms/) before commercial use. The latter lists personal, non-commercial use. Confirm permission for the planned deployment. The optional Backend bearer token only goes to DISCORD_CATALOG_URL.

The Backend checks both feeds in parallel on each cycle. Each has a separate ETag. The itemshop.gg endpoint controls membership. The adapter rejects stale or truncated snapshots, checks upcoming, soldOut and sale dates before deduplication, and keeps the earliest known end across both sources. When the same SKU appears under multiple active sections, the first wins. The archive never adds a product. Primary and supplementary data are limited to 4 MB and 8 MB respectively. DiscordQuest failures can reuse up to an hour of previously validated metadata to process new shop removals. Failed syncs retain the prior snapshot without advancing its timestamp. Changing enrichment mode establishes a silent baseline to avoid reposting the whole store.

The join uses exact SKU IDs for prices and media. A collection can supply its own banner by name even for an unmatched product. CATALOG_BANNERS overrides the source banner using a JSON map of collection names to HTTPS URLs. Avatar decorations use transparent PNG with passthrough. Nameplates use the CDN animated variant. Profile effects show a looping layer. WebM product and banner previews open through separate buttons. Eligible Profile Frames use the generated previews described below. Set animation or full by SKU in CATALOG_OVERRIDES to supply an authorized alternative.

Prices use the feed's amount and exponent. A Thai price requires TH and THB, and the member price must match the regular price region and currency. US data remains USD. The regular and member tiers are 0 and 4 respectively. Orbs-only products retain their source prices. Discounts already listed by itemshop.gg are preserved. Confirm actual eligibility and localized amounts at checkout. Product links are built with itemSkuId and should be tested in Discord.

## Thai prices in the settings page

Open ราคาสินค้าของร้าน in the catalog configuration for the chosen license. Search by product, alias, collection or SKU. Enter both THB amounts including up to two decimal places. Click ใช้ราคาคู่นี้ for each SKU, then บันทึกทั้งหมด to persist the draft. คืนราคาต้นทาง removes the pair while keeping aliases and unrelated edits. Export the pairs as JSON for backup or import them through the overrides editor. Overrides survive feed refreshes and suppress the original foreign sale price. These are manual display prices. They do not change Discord checkout or perform currency conversion.

The owner and admin endpoints return active listings from the shared snapshot after license checks. Local mode reads the local product list. Migration 20261218000002 raises the limit to 2000 overrides within the existing total configuration size limit.

## Animated Profile Frame previews

Enable DiscordQuest enrichment for the shared shop and turn on CATALOG_ANIMATION. Grant Attach Files to the bot. Runner queues active first-party Profile Frames with valid layers from Discord CDN and no supplied animation. It renders a 360 × 480 GIF with a 3.2 second loop and labels the simulated motion ภาพจำลองการเคลื่อนไหว. Motion is an approximation. Collaborations retain their original image unless you supply a permitted animation URL.

Private product embeds and product threads use cached GIFs when available. While rendering, without attachment permissions or on failure they keep the source image. Previously delivered posts are unchanged. The cache lives under fujipp-frames-v1 in the Runner temporary directory. A single worker renders at a time per shared directory. Changed layers trigger a fresh render. Failures retry after 15 minutes and removed items stop being served. Recreating the container can require rebuilding the cache.

## Sources

Use the shop settings to enable local products and import up to 900 products as a JSON array or complete feed. The saved configuration including presentations must fit 262144 characters. Alternatively set DISCORD_CATALOG_URL in the Backend runtime environment to an authorized HTTPS endpoint. DISCORD_CATALOG_TOKEN is an optional server-only bearer token. No Discord user token is required. This is a feed contract, not a claim that Discord exposes its consumer shop to bots. Do not import private account data. The shared feed is visible to all installations using that source.

The Backend checks every 15 minutes. Configure DISCORD_CATALOG_INTERVAL_MS below one hour. Manual refresh shares a 60 second cooldown. A full snapshot must have complete=true, up to 2000 unique products and at most 4000000 bytes. An explicitly complete empty list clears the catalog. Workers read every minute and stop showing shared results after one hour without a successful check. Local lists rely on manual maintenance and sale dates. First import establishes the baseline silently. Later changes are grouped by collection. Failed delivery retries may repeat a post if Discord accepted it before the checkpoint was saved.

Example with illustrative URLs and prices. Replace the shop landing page with the verified product link. Use licensed, stable HTTPS media URLs. Local products use direct image links. Prices are display strings, not billing amounts.

```json
{"complete":true,"products":[
  {"id":"spring01","collection":"Spring","type":"Avatar Decoration","name":"Spring Bloom",
   "aliases":["sb","ดอกไม้"],"available":true,"price":"THB 149","nitro":"THB 119",
   "orbs":"1200","sale":"THB 129","url":"https://discord.com/shop",
   "banner":"https://example.org/spring.webp","animation":"https://example.org/bloom.gif",
   "image":"https://example.org/bloom.png","full":"https://example.org/hd.png",
   "releasedAt":"2026-12-01T00:00:00Z","expiresAt":"2027-01-01T00:00:00Z"}
]}
```

Required fields are id, collection, type, name, available, price and url. Use startsAt and expiresAt in UTC. Keep collection names unique. Use CATALOG_OVERRIDES for per-store edits such as [{"id":"spring01","aliases":["sb"],"hidden":true}]. Availability and sale windows remain source-controlled.

## Discord verification

Use /catalog status and /catalog sync. Post /catalog panel and /catalog link-panel in separate rooms. Test browse, search, link, collection, new and sale with two accounts. Sessions expire after 15 minutes. Use /catalog publish with a collection name or /catalog announce with an item ID. Test adding an item, changing its price and removing it from sale. Verify a restart does not repeat the baseline. Check the animated image, banner and deep link on mobile and desktop. Public posts are historical snapshots. Restrict their channel visibility in Discord when using role restrictions.
