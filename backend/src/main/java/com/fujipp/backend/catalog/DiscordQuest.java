package com.fujipp.backend.catalog;

import java.math.BigDecimal;
import java.net.URI;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** Supplement an existing shop listing. Never add an SKU from the archive. */
final class DiscordQuest {
    static final String ENDPOINT = "https://api.discordquest.com/api/collectibles";
    private record Entry(JsonNode category, JsonNode product) {}
    private final Map<String, Entry> bySku = new HashMap<>();
    private final Map<String, JsonNode> banners = new HashMap<>();

    DiscordQuest(JsonNode feed) {
        if (!feed.isArray()) throw new IllegalArgumentException("Invalid DiscordQuest feed");
        for (var category : feed) {
            if (!category.path("products").isArray()) throw new IllegalArgumentException("Missing products");
            boolean currentFormat = asset(category.path("catalog_banner_url")) != null;
            if (currentFormat) banners.put(category.path("name").asString(""), category);
            for (var product : category.path("products")) {
                String sku = product.path("sku_id").asString("");
                if (!sku.matches("[0-9]{15,22}")) continue;
                // Some old categories appear twice, once with legacy numeric asset IDs.
                if (currentFormat || !bySku.containsKey(sku)) bySku.put(sku, new Entry(category, product));
            }
        }
        if (bySku.isEmpty()) throw new IllegalArgumentException("Empty DiscordQuest feed");
    }

    boolean enrich(ObjectNode row, Instant now) {
        String id = row.path("id").asString();
        var entry = bySku.get(id);
        // A promotional section can reuse another collection's SKU. Keep its own artwork.
        var banner = banners.get(row.path("collection").asString());
        if (banner == null && entry != null) banner = entry.category();
        if (banner != null) {
            putAsset(row, "banner", banner.path("catalog_banner_url"));
            putAsset(row, "bannerVideo", banner.path("catalog_banner_animated_url"));
        }
        if (entry == null) return true;
        var product = entry.product();
        for (var source : new JsonNode[]{entry.category(), product}) {
            for (String key : new String[]{"unpublished_at", "expires_at"}) {
                var date = source.path(key);
                if (date.isString()) ItemShop.limitEnd(row, date.asString());
            }
        }
        if (!ItemShop.onSale(row, now)) return false;
        var prices = product.path("prices");
        var regular = prices.path("0").path("country_prices");
        var nitro = prices.path("4").path("country_prices");
        String country = regular.path("country_code").asString("");
        String currency = switch (country) {
            case "TH" -> "thb";
            case "US" -> "usd";
            default -> "";
        };
        String money = amount(regular, currency);
        if (money != null && !row.has("sale")) {
            if (row.path("price").asString().endsWith(" Orbs"))
                row.put("orbs", row.path("price").asString().replace(" Orbs", ""));
            row.put("price", money + " " + currency.toUpperCase(java.util.Locale.ROOT));
            if (country.equals(nitro.path("country_code").asString(""))) {
                String memberPrice = amount(nitro, currency);
                if (memberPrice != null)
                    row.put("nitro", memberPrice + " " + currency.toUpperCase(java.util.Locale.ROOT));
            }
        }
        String orbs = amount(regular, "discord_orb");
        if (orbs != null && !row.path("price").asString().endsWith(" Orbs")) row.put("orbs", orbs);

        var preview = product.path("preview_assets");
        putAsset(row, "video", preview.path("fg_video"));
        putAsset(row, "animation", preview.path("fg_animated"));
        for (var item : product.path("items")) {
            if (!id.equals(item.path("sku_id").asString(""))) continue;
            switch (item.path("type").asInt(-1)) {
                case 0 -> {
                    String hash = item.path("asset").asString("");
                    if (hash.matches("a_[0-9a-f]{32}"))
                        row.put("animation", "https://cdn.discordapp.com/avatar-decoration-presets/" + hash + ".png?passthrough=true");
                }
                case 1 -> {
                    for (var effect : item.path("effects")) {
                        if (!effect.path("loop").asBoolean(false) || asset(effect.path("src")) == null) continue;
                        row.put("animation", asset(effect.path("src")));
                        break;
                    }
                }
                case 2 -> {
                    String path = "https://cdn.discordapp.com/media/v1/collectibles-shop/" + id + "/";
                    if ((path + "static").equals(row.path("image").asString("")))
                        row.put("animation", path + "animated");
                }
                case 3 -> {
                    if (product.path("is_first_party").asBoolean(false)
                            && "Profile Frame".equals(row.path("type").asString()) && item.path("layers").isArray()) {
                        var frame = row.putObject("frame");
                        for (var key : new String[]{"inner_width", "overflow_horizontal", "overflow_top", "overflow_bottom", "layers"})
                            if (item.has(key)) frame.set(key, item.path(key));
                    }
                }
                default -> { }
            }
        }
        if (row.has("animation")) row.put("full", row.path("animation").asString());
        return true;
    }

    private static String amount(JsonNode prices, String currency) {
        if (currency.isEmpty()) return null;
        for (var price : prices.path("prices")) {
            if (!currency.equalsIgnoreCase(price.path("currency").asString(""))) continue;
            int exponent = price.path("exponent").asInt(-1);
            var raw = price.path("amount");
            if (exponent < 0 || exponent > 6 || !raw.isIntegralNumber() || !raw.canConvertToLong() || raw.asLong() < 0)
                return null;
            return BigDecimal.valueOf(raw.asLong(), exponent).toPlainString();
        }
        return null;
    }

    private static String asset(JsonNode value) {
        String url = value.asString("");
        if (url.length() > 1500 || !url.startsWith("https://cdn.discordapp.com/")) return null;
        try {
            return URI.create(url).getPath().endsWith("/") ? null : url;
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private static void putAsset(ObjectNode row, String key, JsonNode source) {
        String url = asset(source);
        if (url != null) row.put(key, url);
    }
}
