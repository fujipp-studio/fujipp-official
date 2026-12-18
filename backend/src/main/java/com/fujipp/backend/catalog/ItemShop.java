package com.fujipp.backend.catalog;

import java.time.Instant;
import java.util.HashSet;
import tools.jackson.databind.node.ObjectNode;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

// Public current-shop endpoint only. Never expose the upstream credential to a worker.
final class ItemShop {
    static final String ENDPOINT = "https://itemshop.gg/api/v1/shop/discord";
    static final String CREDIT = "https://itemshop.gg/discord";

    static JsonNode normalize(ObjectMapper mapper, JsonNode response) {
        return normalize(mapper, response, null, Instant.now());
    }

    static boolean onSale(JsonNode row, Instant now) {
        return (!row.has("startsAt") || !now.isBefore(Instant.parse(row.path("startsAt").asString())))
                && (!row.has("expiresAt") || now.isBefore(Instant.parse(row.path("expiresAt").asString())));
    }

    static void limitEnd(ObjectNode row, String until) {
        var end = Instant.parse(until);
        if (!row.has("expiresAt") || end.isBefore(Instant.parse(row.path("expiresAt").asString())))
            row.put("expiresAt", end.toString());
    }

    static JsonNode normalize(ObjectMapper mapper, JsonNode response, DiscordQuest quest, Instant now) {
        var data = response.path("data");
        if (!"discord".equals(data.path("game").asString(""))
                || !data.path("stale").isBoolean() || data.path("stale").asBoolean()
                || !data.path("sections").isArray()
                || !CREDIT.equals(response.path("meta").path("attribution").path("url").asString("")))
            throw new IllegalArgumentException("Unexpected or stale itemshop response");
        var feed = mapper.createObjectNode().put("complete", true);
        var rows = feed.putArray("products");
        var seen = new HashSet<String>();
        int count = 0;
        for (var section : data.path("sections")) {
            if (!section.path("items").isArray() || !section.path("upcoming").isBoolean())
                throw new IllegalArgumentException("Invalid section");
            for (var item : section.path("items")) {
                count++;
                if (!item.path("soldOut").isBoolean()) throw new IllegalArgumentException("Missing availability");
                if (section.path("upcoming").asBoolean() || item.path("soldOut").asBoolean()) continue;
                String id = item.path("id").asString("");
                if (!id.matches("[0-9]{15,22}")) throw new IllegalArgumentException("Invalid SKU");
                if (seen.contains(id)) continue;
                var price = item.path("price");
                String currency = price.path("currency").asString("");
                String amount = price.path("amount").isNumber()
                        ? price.path("amount").asString() + " " + currency : price.path("label").asString("");
                var row = mapper.createObjectNode().put("id", id).put("name", item.path("name").asString(""))
                        .put("type", item.path("type").asString("")).put("collection", section.path("title").asString(""))
                        .put("available", true).put("price", amount).put("credit", CREDIT)
                        .put("url", "https://discord.com/shop#itemSkuId=" + id);
                if (price.path("regular").isNumber())
                    row.put("sale", amount).put("price", price.path("regular").asString() + " " + currency);
                var availability = item.path("availability");
                if (availability.path("from").isString()) row.put("startsAt", availability.path("from").asString());
                if (availability.path("until").isString()) limitEnd(row, availability.path("until").asString());
                if (section.path("endsAt").isString()) limitEnd(row, section.path("endsAt").asString());
                if (data.path("expiresAt").isString()) limitEnd(row, data.path("expiresAt").asString());
                if (!onSale(row, now)) continue;
                var card = item.path("images").path("card");
                if (card.isString()) {
                    String image = card.asString();
                    row.put("image", image);
                    if (image.startsWith("https://cdn.discordapp.com/avatar-decoration-presets/a_")) {
                        String original = image.split("[?]", 2)[0] + "?size=1024&passthrough=true";
                        row.put("animation", original).put("full", original);
                    }
                }
                if (quest != null && !quest.enrich(row, now)) continue;
                if (quest != null) row.put("enriched", true);
                seen.add(id);
                rows.add(row);
            }
        }
        if (count != data.path("itemCount").asInt(-1) || count == 0)
            throw new IllegalArgumentException("Incomplete shop");
        return feed;
    }
}
