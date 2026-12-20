-- BreakBite 2.0 Supabase Row Level Security, Public Realtime Tables & Storage Policies
-- Safe to run both on Supabase PostgreSQL and local PostgreSQL 18.

-- 1. Ensure Supabase client roles exist on local Postgres during testing
DO $$
BEGIN
    CREATE ROLE anon NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    CREATE ROLE authenticated NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- 2. Enable RLS on EVERY business table and revoke direct anon/authenticated access
--    FastAPI connects as the backend DB role and enforces JWT + RBAC itself.
--    No permissive write or PII-read policies are granted to anon or authenticated.
DO $$
DECLARE
    tbl TEXT;
    business_tables TEXT[] := ARRAY[
        'users', 'campuses', 'pickup_points', 'timetables', 'break_windows',
        'restaurants', 'menu_items', 'slots', 'holds', 'orders',
        'order_items', 'order_events', 'handover_tokens', 'ack_logs',
        'incidents', 'kpi_snapshots'
    ];
BEGIN
    FOREACH tbl IN ARRAY business_tables LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
    END LOOP;
END $$;

-- 3. Minimal PII-free Realtime read-only tables (synced automatically by triggers)
CREATE TABLE IF NOT EXISTS public.order_status_public (
    order_id VARCHAR(36) PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
    status VARCHAR(24) NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.slot_capacity_public (
    slot_id VARCHAR(36) PRIMARY KEY REFERENCES public.slots(id) ON DELETE CASCADE,
    remaining INTEGER NOT NULL DEFAULT 8,
    status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.order_status_public ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slot_capacity_public ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.order_status_public FROM anon, authenticated;
REVOKE ALL ON TABLE public.slot_capacity_public FROM anon, authenticated;
GRANT SELECT ON TABLE public.order_status_public TO anon, authenticated;
GRANT SELECT ON TABLE public.slot_capacity_public TO anon, authenticated;

DROP POLICY IF EXISTS "anon_read_order_status_public" ON public.order_status_public;
CREATE POLICY "anon_read_order_status_public"
    ON public.order_status_public
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "anon_read_slot_capacity_public" ON public.slot_capacity_public;
CREATE POLICY "anon_read_slot_capacity_public"
    ON public.slot_capacity_public
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- 4. Postgres Triggers keeping public Realtime tables synchronized with orders & slots
CREATE OR REPLACE FUNCTION public.sync_order_status_public()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM public.order_status_public WHERE order_id = OLD.id;
        RETURN OLD;
    END IF;
    INSERT INTO public.order_status_public (order_id, status, updated_at)
    VALUES (NEW.id, NEW.status, COALESCE(NEW.updated_at, NOW()))
    ON CONFLICT (order_id) DO UPDATE
    SET status = EXCLUDED.status,
        updated_at = EXCLUDED.updated_at;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_order_status_public ON public.orders;
CREATE TRIGGER trg_sync_order_status_public
    AFTER INSERT OR UPDATE OF status, updated_at OR DELETE ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.sync_order_status_public();

CREATE OR REPLACE FUNCTION public.sync_slot_capacity_public()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    rem INTEGER;
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM public.slot_capacity_public WHERE slot_id = OLD.id;
        RETURN OLD;
    END IF;
    rem := GREATEST(0, NEW.capacity - (NEW.held_count + NEW.confirmed_count));
    INSERT INTO public.slot_capacity_public (slot_id, remaining, status, updated_at)
    VALUES (NEW.id, rem, NEW.status, NOW())
    ON CONFLICT (slot_id) DO UPDATE
    SET remaining = EXCLUDED.remaining,
        status = EXCLUDED.status,
        updated_at = EXCLUDED.updated_at;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_slot_capacity_public ON public.slots;
CREATE TRIGGER trg_sync_slot_capacity_public
    AFTER INSERT OR UPDATE OF capacity, held_count, confirmed_count, status OR DELETE ON public.slots
    FOR EACH ROW EXECUTE FUNCTION public.sync_slot_capacity_public();

-- Backfill existing rows
INSERT INTO public.order_status_public (order_id, status, updated_at)
SELECT id, status, updated_at FROM public.orders
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at;

INSERT INTO public.slot_capacity_public (slot_id, remaining, status, updated_at)
SELECT id, GREATEST(0, capacity - (held_count + confirmed_count)), status, NOW() FROM public.slots
ON CONFLICT (slot_id) DO UPDATE SET remaining = EXCLUDED.remaining, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at;

-- 5. Enable Supabase Realtime publication on public minimal tables (no-op on local non-Supabase PG)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.order_status_public;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.slot_capacity_public;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
    END IF;
END $$;

-- 6. Supabase Storage bucket 'menu-images': Public read, no public write (uploads via FastAPI service role)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
        BEGIN
            INSERT INTO storage.buckets (id, name, public)
            VALUES ('menu-images', 'menu-images', true)
            ON CONFLICT (id) DO UPDATE SET public = true;
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        BEGIN
            DROP POLICY IF EXISTS "Public read menu-images" ON storage.objects;
            CREATE POLICY "Public read menu-images"
                ON storage.objects
                FOR SELECT
                TO public
                USING (bucket_id = 'menu-images');
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
    END IF;
END $$;
