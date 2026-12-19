package com.fujipp.backend.catalog;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.HashSet;
import java.time.Instant;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/internal/v1/runtime/catalog")
public class CatalogController {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final String source;
    private final String token;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private long nextAttempt;
    private final boolean useQuest;
    private record Cached(JsonNode body, String etag, Instant checkedAt) {}
    private Cached shopCache;
    private Cached questCache;
    private Cached exchange;

    static double usdThb(JsonNode data, java.time.LocalDate today) {
        try {
            var date = java.time.LocalDate.parse(data.path("date").asString(""));
            var rate = data.path("rates").path("THB").asDouble(0);
            return data.path("base").asString("").equals("USD") && !date.isAfter(today)
                    && !date.isBefore(today.minusDays(7)) && rate > 0 && rate < 1000 ? rate : 0;
        } catch (java.time.DateTimeException ignored) {
            return 0;
        }
    }

    private void addRate(JsonNode rows) {
        if (!ItemShop.ENDPOINT.equals(source)) return;
        if (exchange == null || exchange.checkedAt().isBefore(Instant.now().minusSeconds(21600))) {
            try {
                var result = fetch("https://api.frankfurter.dev/v1/latest?base=USD&symbols=THB", "", null, 4096).join();
                if (usdThb(result.body(), java.time.LocalDate.now(java.time.ZoneOffset.UTC)) > 0) exchange = result;
            } catch (RuntimeException ignored) {
                LoggerFactory.getLogger(getClass()).warn("USD/THB provider unavailable");
            }
        }
        if (exchange == null) return;
        double rate = usdThb(exchange.body(), java.time.LocalDate.now(java.time.ZoneOffset.UTC));
        if (rate > 0) for (var row : rows) ((tools.jackson.databind.node.ObjectNode) row).put("usdThb", rate);
    }

    public CatalogController(JdbcTemplate db, ObjectMapper json,
            @Value("${DISCORD_CATALOG_URL:}") String source,
            @Value("${DISCORD_CATALOG_TOKEN:}") String token,
            @Value("${DISCORD_CATALOG_QUEST_ENABLED:false}") boolean useQuest) {
        this.db = db;
        this.json = json;
        this.source = source;
        this.useQuest = useQuest && ItemShop.ENDPOINT.equals(source);
        this.token = token;
    }

    public record Snapshot(JsonNode products, long checkedAt, boolean configured) {}

    @GetMapping
    public Snapshot read() {
        if (source.isBlank()) return new Snapshot(null, 0, false);
        return db.query("SELECT products::text, checked_at FROM private.discord_catalog WHERE singleton",
                (rs, i) -> new Snapshot(json.readTree(rs.getString(1)), rs.getTimestamp(2).getTime(), true))
                .stream().findFirst().orElse(new Snapshot(null, 0, true));
    }

    @PostMapping
    public Snapshot refresh() {
        sync();
        return read();
    }

    @Scheduled(initialDelay = 5000, fixedDelayString = "${DISCORD_CATALOG_INTERVAL_MS:900000}")
    public synchronized void sync() {
        if (source.isBlank() || System.currentTimeMillis() < nextAttempt) return;
        nextAttempt = System.currentTimeMillis() + 60000;
        try {
            var shop = fetch(source, token, shopCache, 4_000_000);
            var quest = useQuest ? fetch(DiscordQuest.ENDPOINT, "", questCache, 8_000_000) : null;
            Cached current = shop.join();
            Cached supplemental = null;
            DiscordQuest details = null;
            if (quest != null) {
                try {
                    supplemental = quest.join();
                    details = new DiscordQuest(supplemental.body());
                } catch (RuntimeException failure) {
                    if (questCache == null || questCache.checkedAt().isBefore(Instant.now().minusSeconds(3600)))
                        throw failure;
                    // Continue applying the latest removals even if metadata is temporarily unavailable.
                    supplemental = questCache;
                    details = new DiscordQuest(questCache.body());
                    LoggerFactory.getLogger(getClass()).warn("DiscordQuest unavailable, using recently verified metadata");
                }
            }
            // Even with two 304 responses, sale windows may have changed.
            var feed = ItemShop.ENDPOINT.equals(source)
                    ? ItemShop.normalize(json, current.body(), details, Instant.now()) : current.body();
            var products = validate(feed);
            addRate(products);
            db.update("""
                    INSERT INTO private.discord_catalog(singleton, products, checked_at) VALUES(true, ?::jsonb, now())
                    ON CONFLICT(singleton) DO UPDATE SET products=excluded.products, checked_at=excluded.checked_at
                    """, products.toString());
            shopCache = current;
            questCache = supplemental;
        } catch (RuntimeException e) {
            LoggerFactory.getLogger(getClass()).warn("Catalog sync failed ({}), retaining previous snapshot", e.getClass().getSimpleName());
        }
    }

    private CompletableFuture<Cached> fetch(String url, String bearer, Cached cache, int limit) {
        URI uri = URI.create(url);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null)
            throw new IllegalArgumentException();
        var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).header("Accept", "application/json");
        if (!bearer.isBlank()) request.header("Authorization", "Bearer " + bearer);
        if (cache != null && cache.etag() != null) request.header("If-None-Match", cache.etag());
        return client.sendAsync(request.build(), HttpResponse.BodyHandlers.ofInputStream())
                .thenApplyAsync(response -> {
                    try (var body = response.body()) {
                        if (response.statusCode() == 304 && cache != null && cache.etag() != null)
                            return new Cached(cache.body(), cache.etag(), Instant.now());
                        if (response.statusCode() != 200) throw new IllegalStateException("Catalog provider unavailable");
                        byte[] bytes = body.readNBytes(limit + 1);
                        if (bytes.length > limit) throw new IllegalArgumentException("Oversized catalog response");
                        return new Cached(json.readTree(bytes), response.headers().firstValue("ETag").orElse(null), Instant.now());
                    } catch (IOException e) {
                        throw new UncheckedIOException(e);
                    }
                }).orTimeout(12, TimeUnit.SECONDS);
    }

    static JsonNode validate(JsonNode feed) {
        var rows = feed.path("products");
        if (!feed.path("complete").isBoolean() || !feed.path("complete").asBoolean()
                || !rows.isArray() || rows.size() > 2000) throw new IllegalArgumentException();
        var ids = new HashSet<String>();
        for (var row : rows) {
            for (String key : new String[]{"id","name","collection","type","price","url"}) {
                var value = row.path(key);
                if (!value.isString() || value.asString().isBlank() || value.asString().length() > (key.equals("url") ? 1500 : 90))
                    throw new IllegalArgumentException();
            }
            String id = row.path("id").asString();
            if (!ids.add(id) || !id.matches("[a-zA-Z0-9_-]{1,64}") || !row.path("available").isBoolean())
                throw new IllegalArgumentException();
            for (String key : new String[]{"url","image","animation","banner","full","video","bannerVideo"}) {
                if (!row.has(key)) continue;
                URI uri = URI.create(row.path(key).asString());
                if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null
                        || uri.toString().length() > 1500 || (key.equals("url") && !uri.getHost().matches("(www\\.)?discord\\.com")))
                    throw new IllegalArgumentException();
            }
            for (String key : new String[]{"startsAt","expiresAt","releasedAt"})
                if (row.has(key)) Instant.parse(row.path(key).asString());
        }
        return rows;
    }
}
