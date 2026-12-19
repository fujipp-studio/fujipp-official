package com.fujipp.backend.catalog;

import com.fujipp.backend.store.AdminBotService;
import com.fujipp.backend.store.FeatureConfigurationResponse;
import com.fujipp.backend.store.StoreService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

@RestController
public class CatalogSettingsController {
    private final CatalogController catalog;
    private final StoreService store;
    private final AdminBotService admin;

    public CatalogSettingsController(CatalogController catalog, StoreService store, AdminBotService admin) {
        this.catalog = catalog;
        this.store = store;
        this.admin = admin;
    }

    record Listing(String id, String name, String collection, String type, String price, String nitro,
                   String url, String image, String credit, String banner, String sale, double usdThb) {}

    @GetMapping("/api/v1/feature-licenses/{licenseId}/catalog-items")
    public List<Listing> items(@AuthenticationPrincipal Jwt token, @PathVariable UUID licenseId) {
        return listings(store.getConfiguration(token.getSubject(), licenseId));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/api/v1/admin/bots/{botId}/licenses/{licenseId}/catalog-items")
    public List<Listing> adminItems(@PathVariable UUID botId, @PathVariable UUID licenseId) {
        return listings(admin.configuration(botId, licenseId));
    }

    private List<Listing> listings(FeatureConfigurationResponse config) {
        if (config.fields().stream().noneMatch(f -> "CATALOG_OVERRIDES".equals(f.key())))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var snapshot = catalog.read();
        var now = Instant.now();
        if (snapshot.products() == null || snapshot.checkedAt() < now.minusSeconds(3600).toEpochMilli())
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        var result = new ArrayList<Listing>();
        for (JsonNode item : snapshot.products()) {
            if (!item.path("available").asBoolean(false) || item.path("hidden").asBoolean(false)
                    || !ItemShop.onSale(item, now)) continue;
            result.add(new Listing(item.path("id").asString(), item.path("name").asString(),
                    item.path("collection").asString(), item.path("type").asString(),
                    item.path("price").asString(), item.path("nitro").asString(""),
                    item.path("url").asString(), item.path("image").asString(""), item.path("credit").asString(""),
                    item.path("banner").asString(""), item.path("sale").asString(""), item.path("usdThb").asDouble(0)));
        }
        return result;
    }
}
