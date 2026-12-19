DO $$ BEGIN
 IF to_regclass('private.discord_catalog') IS NULL OR
 (SELECT count(*) FROM shop.feature_presentation_slots WHERE feature_version_id='fc181200-0000-4000-8000-000000000002') <> 4 OR
 (SELECT count(*) FROM shop.feature_config_definitions WHERE feature_version_id='fc181200-0000-4000-8000-000000000002') <> 16
 THEN RAISE EXCEPTION 'Discord Shop Catalog contract missing'; END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM shop.feature_config_definitions WHERE feature_version_id='fc181200-0000-4000-8000-000000000002' AND config_key='CATALOG_SHOP' AND value_type='JSON') OR NOT EXISTS (SELECT FROM shop.feature_config_definitions
     WHERE feature_version_id='fc181200-0000-4000-8000-000000000002'
       AND config_key='CATALOG_OVERRIDES' AND validation_schema->>'maxItems'='2000')
 THEN RAISE EXCEPTION 'Catalog overrides must cover the full shared catalog'; END IF;
END $$;
