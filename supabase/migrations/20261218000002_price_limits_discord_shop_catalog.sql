-- Allow one sparse override per shared catalog SKU. Keep the existing total configuration size limit.
UPDATE shop.feature_config_definitions
SET validation_schema = jsonb_set(validation_schema, '{maxItems}', '2000'::jsonb)
WHERE feature_version_id = 'fc181200-0000-4000-8000-000000000002'
  AND config_key = 'CATALOG_OVERRIDES';
