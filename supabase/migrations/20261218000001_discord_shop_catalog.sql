CREATE TABLE private.discord_catalog (
    singleton boolean PRIMARY KEY CHECK (singleton),
    products jsonb NOT NULL CHECK (jsonb_typeof(products) = 'array'),
    checked_at timestamptz NOT NULL
);
ALTER TABLE private.discord_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.discord_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON private.discord_catalog TO service_role;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fujipp_backend') THEN
        GRANT SELECT, INSERT, UPDATE ON private.discord_catalog TO fujipp_backend;
        CREATE POLICY catalog_backend ON private.discord_catalog TO fujipp_backend USING (true) WITH CHECK (true);
    END IF;
END $$;

INSERT INTO shop.feature_products (id, code, name, description, category, icon_key, status, sort_order)
VALUES ('fc181200-0000-4000-8000-000000000001','discord-shop-catalog','Discord Shop Catalog',
 'สมุดสินค้า ค้นหาลิงก์ส่วนตัวและประกาศตามคอลเลกชัน','DISCORD_UTILITY','store','DRAFT',220);
INSERT INTO shop.feature_versions (id, feature_product_id, version, runtime_key, changelog, status)
VALUES ('fc181200-0000-4000-8000-000000000002','fc181200-0000-4000-8000-000000000001',
 '1.0.0','discord-shop-catalog','Private browsing, links and collection alerts','DRAFT');

INSERT INTO shop.feature_config_definitions
(feature_version_id, config_key, label, description, value_type, is_required, is_secret, default_value, validation_schema, ui_metadata, sort_order)
VALUES
('fc181200-0000-4000-8000-000000000002','CATALOG_COMMAND','คำสั่ง','ไม่ต้องใส่ /','STRING',false,false,'"catalog"'::jsonb,'{"type": "string", "pattern": "^[a-z0-9_-]{1,32}$"}'::jsonb,'{}'::jsonb,10),
('fc181200-0000-4000-8000-000000000002','CATALOG_CHANNEL','ห้องประกาศ','ใส่ Channel ID หรือเว้นว่างเพื่อปิด','STRING',false,false,'""'::jsonb,'{"type": "string", "pattern": "^$|^[0-9]{17,20}$"}'::jsonb,'{}'::jsonb,20),
('fc181200-0000-4000-8000-000000000002','CATALOG_PANEL_CHANNEL','ห้องสมุดสินค้า','เว้นว่างเพื่อใช้ห้องที่สั่ง','STRING',false,false,'""'::jsonb,'{"type": "string", "pattern": "^$|^[0-9]{17,20}$"}'::jsonb,'{}'::jsonb,30),
('fc181200-0000-4000-8000-000000000002','CATALOG_LINK_CHANNEL','ห้องรับลิงก์','เว้นว่างเพื่อใช้ห้องที่สั่ง','STRING',false,false,'""'::jsonb,'{"type": "string", "pattern": "^$|^[0-9]{17,20}$"}'::jsonb,'{}'::jsonb,40),
('fc181200-0000-4000-8000-000000000002','CATALOG_ROLE','จำกัดผู้ชม','ระบุ Role ID หรือเว้นว่างเพื่อให้ทุกคนดูได้','STRING',false,false,'""'::jsonb,'{"type": "string", "pattern": "^$|^[0-9]{17,20}$"}'::jsonb,'{}'::jsonb,50),
('fc181200-0000-4000-8000-000000000002','CATALOG_SIZE','สินค้าต่อหน้า','1 ถึง 10','STRING',false,false,'"5"'::jsonb,'{"type": "string", "pattern": "^([1-9]|10)$"}'::jsonb,'{}'::jsonb,60),
('fc181200-0000-4000-8000-000000000002','CATALOG_LABEL','ปุ่มเปิดสมุด','ข้อความบนปุ่ม','STRING',false,false,'"เปิดสมุดสินค้า"'::jsonb,'{"type": "string", "pattern": "^.{1,70}$"}'::jsonb,'{}'::jsonb,70),
('fc181200-0000-4000-8000-000000000002','CATALOG_LINK_LABEL','ปุ่มรับลิงก์','ข้อความบนปุ่ม','STRING',false,false,'"รับลิงก์"'::jsonb,'{"type": "string", "pattern": "^.{1,70}$"}'::jsonb,'{}'::jsonb,80),
('fc181200-0000-4000-8000-000000000002','CATALOG_ANIMATION','แสดงภาพเคลื่อนไหว','ใช้ภาพนิ่งเมื่อปิด','BOOLEAN',false,false,'true'::jsonb,'{"type": "boolean"}'::jsonb,'{}'::jsonb,90),
('fc181200-0000-4000-8000-000000000002','CATALOG_THREAD','แยก Thread','โพสต์รายละเอียดสินค้าใน Thread ของเซ็ต','BOOLEAN',false,false,'false'::jsonb,'{"type": "boolean"}'::jsonb,'{}'::jsonb,100),
('fc181200-0000-4000-8000-000000000002','CATALOG_EXTRA','แสดงราคาพิเศษ','Nitro และ Orbs','BOOLEAN',false,false,'true'::jsonb,'{"type": "boolean"}'::jsonb,'{}'::jsonb,110),
('fc181200-0000-4000-8000-000000000002','CATALOG_LOCAL','ใช้รายการที่นำเข้า','เปิดเพื่อใช้สินค้าของร้านแทนฟีดกลาง','BOOLEAN',false,false,'false'::jsonb,'{"type": "boolean"}'::jsonb,'{}'::jsonb,120),
('fc181200-0000-4000-8000-000000000002','CATALOG_BANNERS','แบนเนอร์รายเซ็ต','จับคู่ชื่อเซ็ตกับ URL เช่น {"Spring":"https://example.org/spring.webp"}','JSON',false,false,'{}'::jsonb,'{"type":"object"}'::jsonb,'{}'::jsonb,115),
('fc181200-0000-4000-8000-000000000002','CATALOG_PRODUCTS','สินค้าของร้าน','นำเข้าข้อมูลแบบ JSON','JSON',false,false,'[]'::jsonb,'{"type": "array", "maxItems": 900, "items": {"type": "object"}}'::jsonb,'{}'::jsonb,130),
('fc181200-0000-4000-8000-000000000002','CATALOG_OVERRIDES','ปรับแต่งสินค้า','เช่น [{"id":"a","aliases":["ซากุระ"],"hidden":false}]','JSON',false,false,'[]'::jsonb,'{"type": "array", "maxItems": 900, "items": {"type": "object"}}'::jsonb,'{}'::jsonb,140);

INSERT INTO shop.feature_presentation_slots
(feature_version_id,slot_key,label,description,presentation_type,available_variables,default_definition,validation_schema,sort_order)
SELECT 'fc181200-0000-4000-8000-000000000002',key,label,label,'EMBED',
 ARRAY['name','collection','type','price','url','image','banner','count','description','event'],
 jsonb_build_object('mode','EMBED','embed',jsonb_build_object('color',5793266,'title',title,'description',body,'image_url',picture),
 'components_v2',jsonb_build_object('components',jsonb_build_array(jsonb_build_object('type',10,'content','## '||title||E'\n'||body)))),
 '{"type":"object"}'::jsonb,position
FROM (VALUES
 ('catalog_panel','สมุดสินค้า','Discord Shop','เลือกดูสินค้าแบบส่วนตัว','',10),
 ('catalog_links','ค้นหาลิงก์','Discord Shop Links','เลือกสินค้าเพื่อรับลิงก์ส่วนตัว','',20),
 ('catalog_product','สินค้า','{{name}}',E'{{collection}} · {{type}}\n{{price}}\n{{description}}','{{image}}',30),
 ('catalog_update','ประกาศ','{{collection}}',E'{{event}} · {{count}} รายการ\n{{description}}','{{banner}}',40)
) AS slots(key,label,title,body,picture,position);
