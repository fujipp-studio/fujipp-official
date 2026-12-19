package com.fujipp.backend.catalog;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.concurrent.CompletableFuture;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import static org.mockito.Mockito.*;
import java.time.Instant;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;

class CatalogTests {
    private final ObjectMapper mapper = new ObjectMapper();
    private final String row = """
        {"id":"a","name":"Petal","type":"Frame","price":"THB 125","collection":"Spring",
        "url":"https://discord.com/shop","available":true}
        """;
    @Test void onlyCompleteUniqueSnapshots() {
        String feed = "{\"complete\":true,\"products\":[" + row + "]}";
        assertEquals(1, CatalogController.validate(mapper.readTree(feed)).size());
        for (String bad : new String[]{feed.replace("true","false"),feed.replace(row,row+","+row),
                feed.replace("discord.com","discord.com.invalid"),feed.replace("https","http")})
            assertThrows(IllegalArgumentException.class, () -> CatalogController.validate(mapper.readTree(bad)));
    }

    @Test void itemShopContract() throws Exception {
        var input = mapper.readTree("""
            {"meta":{"attribution":{"url":"https://itemshop.gg/discord"}},
            "data":{"game":"discord","stale":false,"itemCount":2,"sections":[
            {"title":"Spring","upcoming":false,"items":[{"id":"123456789123456789","name":"Petals","type":"Frame",
            "price":{"amount":9.99,"currency":"USD"},"soldOut":false},{"soldOut":true}]}]}}
            """);
        var rows = CatalogController.validate(ItemShop.normalize(mapper, input));
        assertEquals(1, rows.size());
        assertEquals("9.99 USD", rows.get(0).path("price").asString());
        String sample = System.getProperty("catalog.sample");
        if (sample != null) {
            var response = mapper.readTree(Files.readAllBytes(Path.of(sample)));
            String supplemental = System.getProperty("catalog.quest");
            var quest = supplemental == null ? null :
                    new DiscordQuest(mapper.readTree(Files.readAllBytes(Path.of(supplemental))));
            var feed = ItemShop.normalize(mapper, response, quest, Instant.now());
            var products = CatalogController.validate(feed);
            System.out.println("Verified real SKUs: " + products.size());
            for (var field : new String[]{"banner", "nitro", "animation", "video", "bannerVideo", "orbs", "frame"}) {
                var sets = new HashSet<String>();
                int count = 0;
                for (var product : products) if (product.has(field)) {
                    sets.add(product.path("collection").asString());
                    count++;
                }
                System.out.printf("%s: %d SKUs in %d collections%n", field, count, sets.size());
            }
        }
    }

    private static final Instant NOW = Instant.parse("2026-12-18T00:00:00Z");
    private static final String SHOP = """
        {"meta":{"attribution":{"url":"https://itemshop.gg/discord"}},
         "data":{"game":"discord","stale":false,"itemCount":1,"sections":[
           {"title":"Spring","upcoming":false,"endsAt":"2027-01-01T00:00:00Z","items":[
            {"id":"123456789123456789","name":"Petals","type":"Profile Effect",
             "price":{"amount":4100,"currency":"Orbs"},"soldOut":false}]}]}}
        """;
    private static final String QUEST = """
        [{"name":"Spring","catalog_banner_url":"https://cdn.discordapp.com/assets/content/spring",
          "products":[{"sku_id":"123456789123456789","unpublished_at":"2026-12-19T00:00:00Z",
          "prices":{"0":{"country_prices":{"country_code":"TH","prices":[{"amount":15950,"currency":"thb","exponent":2}]}},
                    "4":{"country_prices":{"country_code":"TH","prices":[{"amount":12000,"currency":"thb","exponent":2}]}}},
          "items":[{"type":1,"sku_id":"123456789123456789","effects":[
             {"loop":false,"src":"https://cdn.discordapp.com/assets/content/start"},
             {"loop":true,"src":"https://cdn.discordapp.com/assets/content/loop"}]}]},
          {"sku_id":"999999999999999999","name":"Only in archive"}]}]
        """;

    private tools.jackson.databind.JsonNode merge(String shop, String quest) {
        return CatalogController.validate(ItemShop.normalize(mapper, mapper.readTree(shop),
                new DiscordQuest(mapper.readTree(quest)), NOW));
    }

    @Test void mergesBySkuAndHandlesExplicitThaiAmountsWithoutConversion() {
        var rows = merge(SHOP, QUEST);
        assertEquals(1, rows.size());
        var row = rows.get(0);
        assertEquals("159.50 THB", row.path("price").asString());
        assertEquals("120.00 THB", row.path("nitro").asString());
        assertEquals("4100", row.path("orbs").asString());
        assertEquals("2026-12-19T00:00:00Z", row.path("expiresAt").asString());
        assertTrue(row.path("animation").asString().endsWith("/loop"));
        assertTrue(row.path("banner").asString().endsWith("/spring"));
        assertFalse(merge(SHOP, QUEST.replace("thb","usd")).get(0).has("nitro"));
        var unmatched = merge(SHOP, QUEST.replace("123456789123456789","987654321987654321")).get(0);
        assertFalse(unmatched.has("nitro"));
        assertEquals("4100 Orbs", unmatched.path("price").asString());
        assertFalse(merge(SHOP, QUEST.replace("cdn.discordapp.com","cdn.discordapp.com.example.org")).get(0).has("animation"));
    }

    @Test void earliestEndWinsAndArchiveCannotReopenProducts() {
        assertEquals(0, merge(SHOP, QUEST.replace("2026-12-19","2026-12-18")).size());
        assertEquals(0, merge(SHOP.replace("2027-01-01","2026-12-17"), QUEST).size());
        assertEquals(0, merge(SHOP.replace("\"soldOut\":false","\"soldOut\":true"), QUEST).size());
        assertEquals(0, merge(SHOP.replace("\"upcoming\":false","\"upcoming\":true"), QUEST).size());
        assertEquals(0, merge(SHOP.replace("\"soldOut\":false",
                "\"availability\":{\"from\":\"2026-12-19T00:00:00Z\"},\"soldOut\":false"), QUEST).size());
        assertThrows(IllegalArgumentException.class, () -> merge(SHOP.replace("\"stale\":false","\"stale\":true"), QUEST));
        assertThrows(IllegalArgumentException.class, () -> merge(SHOP, "[]"));
    }

    @Test void conditionalRequestsRemainIndependentAndOnlyShopReceivesToken() {
        var db = mock(JdbcTemplate.class);
        var http = mock(HttpClient.class);
        var controller = new CatalogController(db, mapper, ItemShop.ENDPOINT, "test-key", true);
        ReflectionTestUtils.setField(controller, "client", http);
        var requests = new java.util.ArrayList<HttpRequest>();
        String shop = SHOP.replace("2027-01-01", "2099-01-01");
        String quest = QUEST.replace("2026-12-19", "2099-01-01");
        when(http.sendAsync(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
                .thenAnswer(call -> {
                    HttpRequest request = call.getArgument(0);
                    requests.add(request);
                    if ("api.frankfurter.dev".equals(request.uri().getHost())) {
                        String rate = "{\"base\":\"USD\",\"date\":\"" + java.time.LocalDate.now(java.time.ZoneOffset.UTC) + "\",\"rates\":{\"THB\":34.2}}";
                        return CompletableFuture.completedFuture(response(200,"rate",rate));
                    }
                    boolean primary = request.uri().toString().equals(ItemShop.ENDPOINT);
                    boolean cached = request.headers().firstValue("If-None-Match").isPresent();
                    String body = primary ? shop : cached ? quest.replace("12000", "11900") : quest;
                    return CompletableFuture.completedFuture(response(primary && cached ? 304 : 200,
                            primary ? "shop-v1" : "quest-v1", body));
                });
        controller.sync();
        ReflectionTestUtils.setField(controller, "nextAttempt", 0L);
        controller.sync();
        assertEquals(5, requests.size());
        assertTrue(requests.get(2).headers().firstValue("Authorization").isEmpty());
        assertEquals("api.frankfurter.dev",requests.get(2).uri().getHost());
        assertEquals(DiscordQuest.ENDPOINT, requests.get(1).uri().toString());
        assertTrue(requests.get(1).headers().firstValue("Authorization").isEmpty());
        assertEquals("Bearer test-key", requests.get(0).headers().firstValue("Authorization").orElseThrow());
        assertEquals("shop-v1", requests.get(3).headers().firstValue("If-None-Match").orElseThrow());
        assertEquals("quest-v1", requests.get(4).headers().firstValue("If-None-Match").orElseThrow());
        verify(db).update(contains("private.discord_catalog"), contains("120.00 THB"));
        verify(db).update(contains("private.discord_catalog"), contains("119.00 THB"));
    }

    @SuppressWarnings("unchecked")
    private HttpResponse<InputStream> response(int code, String etag, String body) {
        HttpResponse<InputStream> result = mock(HttpResponse.class);
        when(result.statusCode()).thenReturn(code);
        when(result.headers()).thenReturn(HttpHeaders.of(java.util.Map.of("ETag", java.util.List.of(etag)), (k,v) -> true));
        when(result.body()).thenReturn(new ByteArrayInputStream(body.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        return result;
    }

    @Test void frameLayersOnlyFromMatchingFirstPartySku() {
        String quest = """
            [{"name":"Spring","products":[{"sku_id":"123456789123456789","is_first_party":true,
                "items":[{"type":3,"sku_id":"123456789123456789","inner_width":1200,
                "layers":[{"id":"222222222222222222","order":"front","anchor":"top","type":"staple"}]}]}]}]
            """;
        String frames = SHOP.replace("Profile Effect", "Profile Frame");
        assertEquals(1200, merge(frames, quest).get(0).path("frame").path("inner_width").asInt());
        assertFalse(merge(frames, quest.replace("true","false")).get(0).has("frame"));
        assertFalse(merge(SHOP, quest).get(0).has("frame"));
    }

    @Test void catalogEditorRequiresCatalogLicenseAndFiltersExpiredProducts() {
        var service = mock(com.fujipp.backend.store.StoreService.class);
        var catalog = mock(CatalogController.class);
        var token = mock(org.springframework.security.oauth2.jwt.Jwt.class);
        var id = java.util.UUID.randomUUID();
        var config = mock(com.fujipp.backend.store.FeatureConfigurationResponse.class);
        var field = mock(com.fujipp.backend.store.FeatureConfigurationResponse.FieldResponse.class);
        var editor = new CatalogSettingsController(catalog, service, null);
        when(token.getSubject()).thenReturn("owner");
        when(service.getConfiguration("owner", id)).thenReturn(config);
        when(config.fields()).thenReturn(java.util.List.of(field));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> editor.items(token, id));
        verifyNoInteractions(catalog);
        when(field.key()).thenReturn("CATALOG_OVERRIDES");
        var products = mapper.createArrayNode();
        products.add(mapper.readTree(row));
        products.addObject().put("available",true).put("expiresAt","2001-01-01T00:00:00Z");
        products.addObject().put("available",false);
        when(catalog.read()).thenReturn(new CatalogController.Snapshot(products,System.currentTimeMillis(),true));
        var result = editor.items(token,id);
        assertEquals(1,result.size());
        assertEquals("Petal", result.get(0).name());
    }

    @Test void exchangeRateRejectsStaleOrWrongBase() {
        var mapper = new tools.jackson.databind.ObjectMapper();
        var data = mapper.createObjectNode().put("date","2026-12-18").put("base","USD");
        data.putObject("rates").put("THB",34.2);
        var today = java.time.LocalDate.parse("2026-12-19");
        org.junit.jupiter.api.Assertions.assertEquals(34.2, CatalogController.usdThb(data,today));
        org.junit.jupiter.api.Assertions.assertEquals(0, CatalogController.usdThb(data,today.plusDays(8)));
        org.junit.jupiter.api.Assertions.assertEquals(0, CatalogController.usdThb(data.put("base","EUR"),today));
    }
}
