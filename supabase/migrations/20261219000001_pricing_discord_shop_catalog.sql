INSERT INTO shop.feature_config_definitions
(feature_version_id,config_key,label,description,value_type,is_required,is_secret,default_value,validation_schema,ui_metadata,sort_order)
VALUES ('fc181200-0000-4000-8000-000000000002','CATALOG_SHOP','ราคาขายและการประกาศ','กำหนดขั้นราคาและการทยอยประกาศ','JSON',false,false,'{}'::jsonb,'{"type":"object"}'::jsonb,'{}'::jsonb,105);

-- Replace only the shipped wording. Keep custom store descriptions intact.
UPDATE shop.feature_products SET description='สมุดสินค้าส่วนตัว ราคาขาย และการยืนยันสินค้าลงห้องสาธารณะ'
WHERE code='discord-shop-catalog' AND description='สมุดสินค้า ค้นหาลิงก์ส่วนตัวและประกาศตามคอลเลกชัน';
UPDATE shop.feature_presentation_slots
SET default_definition=replace(default_definition::text,'เลือกสินค้าเพื่อรับลิงก์ส่วนตัว','เลือกสินค้าและยืนยันเพื่อส่งรูปและลิงก์ในห้องนี้')::jsonb
WHERE feature_version_id='fc181200-0000-4000-8000-000000000002' AND slot_key='catalog_links';
