-- Bootstrap PDFs ship privately inside the Backend JAR; later uploads persist here.
CREATE TABLE private.resume_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    resource_key TEXT CHECK (resource_key IN ('software-engineer', 'frontend-developer', 'backend-developer', 'programmer', 'system-engineer', 'ux-ui')),
    pdf_data BYTEA,
    size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 5 AND 8388608),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CHECK ((resource_key IS NOT NULL AND pdf_data IS NULL) OR
           (resource_key IS NULL AND pdf_data IS NOT NULL AND octet_length(pdf_data) = size_bytes))
);
CREATE TABLE private.resume_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    active_id UUID NOT NULL REFERENCES private.resume_documents(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
INSERT INTO private.resume_documents (id, title, resource_key, size_bytes) VALUES
('00000000-0000-4000-8000-000000000001', 'Software Engineer', 'software-engineer', 1118243),
('00000000-0000-4000-8000-000000000002', 'Frontend Developer', 'frontend-developer', 968900),
('00000000-0000-4000-8000-000000000003', 'Backend Developer', 'backend-developer', 1068724),
('00000000-0000-4000-8000-000000000004', 'Programmer', 'programmer', 1114695),
('00000000-0000-4000-8000-000000000005', 'System Engineer', 'system-engineer', 1117647),
('00000000-0000-4000-8000-000000000006', 'UX/UI Designer', 'ux-ui', 1009772);
INSERT INTO private.resume_settings (id, active_id) VALUES (1, '00000000-0000-4000-8000-000000000001');
ALTER TABLE private.resume_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.resume_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.resume_documents, private.resume_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON private.resume_documents TO service_role;
GRANT SELECT, UPDATE ON private.resume_settings TO service_role;
DO $$ BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'fujipp_backend') THEN
        GRANT SELECT, INSERT ON private.resume_documents TO fujipp_backend;
        GRANT SELECT, UPDATE ON private.resume_settings TO fujipp_backend;
    END IF;
END $$;
