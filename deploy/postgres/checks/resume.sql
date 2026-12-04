-- Catalog-only checks; never inspect application PDF data.
DO $$ DECLARE target text; BEGIN
    FOREACH target IN ARRAY ARRAY['private.resume_documents', 'private.resume_settings'] LOOP
        IF to_regclass(target) IS NULL OR NOT EXISTS (
            SELECT FROM pg_class WHERE oid = to_regclass(target) AND relrowsecurity
        ) THEN RAISE EXCEPTION 'Missing resume table or RLS: %', target; END IF;
        IF has_table_privilege('anon', target, 'SELECT,INSERT,UPDATE,DELETE')
           OR has_table_privilege('authenticated', target, 'SELECT,INSERT,UPDATE,DELETE') THEN
            RAISE EXCEPTION 'Resume tables must not be available to browser roles';
        END IF;
        IF NOT has_table_privilege('fujipp_backend', target, 'SELECT') THEN
            RAISE EXCEPTION 'Missing resume Backend read grant';
        END IF;
    END LOOP;
    IF NOT has_table_privilege('fujipp_backend', 'private.resume_documents', 'INSERT')
       OR NOT has_table_privilege('fujipp_backend', 'private.resume_settings', 'UPDATE') THEN
        RAISE EXCEPTION 'Missing resume Backend write grants';
    END IF;
    IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'private.resume_settings'::regclass
                   AND confrelid = 'private.resume_documents'::regclass AND contype = 'f') THEN
        RAISE EXCEPTION 'Missing active resume foreign key';
    END IF;
    IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'private.resume_documents'::regclass
                   AND attname = 'pdf_data' AND atttypid = 'bytea'::regtype) THEN
        RAISE EXCEPTION 'Resume uploads must use bytea storage';
    END IF;
END $$;
