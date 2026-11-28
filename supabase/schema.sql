-- Supabase / PostgreSQL Schema & Row Level Security (RLS)
-- Finance-Tracker-App (Multi-Tenant Architecture)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Organizations
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  admin_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Users
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Admin', 'Leader', 'User')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  google_id TEXT,
  google_email TEXT,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, username)
);

-- 3. Custom Field Definitions
CREATE TABLE IF NOT EXISTS public.custom_field_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  field_key TEXT NOT NULL,
  field_label TEXT NOT NULL,
  data_type TEXT NOT NULL CHECK (data_type IN ('String', 'Integer', 'Time & Date')),
  is_required BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, field_key)
);

-- 4. Transactions
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  amount BIGINT NOT NULL CHECK (amount > 0),
  type TEXT NOT NULL CHECK (type IN ('Pemasukan', 'Pengeluaran')),
  transaction_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  custom_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  edit_status TEXT NOT NULL DEFAULT 'not edited' CHECK (edit_status IN ('not edited', 'edited')),
  correction_status TEXT NOT NULL DEFAULT 'none' CHECK (correction_status IN ('none', 'Menunggu Koreksi Admin', 'Ditolak', 'Selesai')),
  created_by UUID NOT NULL REFERENCES public.users(id),
  edited_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ
);

-- 5. Correction Requests
CREATE TABLE IF NOT EXISTS public.correction_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  transaction_id UUID NOT NULL REFERENCES public.transactions(id),
  reported_by UUID NOT NULL REFERENCES public.users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Menunggu Koreksi Admin' CHECK (status IN ('Menunggu Koreksi Admin', 'Disetujui', 'Ditolak')),
  admin_note TEXT,
  resolved_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

-- 6. Transaction Edit Logs (Immutable)
CREATE TABLE IF NOT EXISTS public.transaction_edit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  transaction_id UUID NOT NULL REFERENCES public.transactions(id),
  edited_by UUID NOT NULL REFERENCES public.users(id),
  old_value JSONB NOT NULL,
  new_value JSONB NOT NULL,
  edited_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Login Audit Logs (Immutable)
CREATE TABLE IF NOT EXISTS public.login_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  attempted_username TEXT NOT NULL,
  attempt_count INTEGER NOT NULL CHECK (attempt_count > 5),
  email_notified BOOLEAN NOT NULL DEFAULT false,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Immutability Enforcement Triggers
CREATE OR REPLACE FUNCTION public.prevent_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Operation % on table % is forbidden for audit integrity', TG_OP, TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS block_delete_transactions ON public.transactions;
CREATE TRIGGER block_delete_transactions
  BEFORE DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

DROP TRIGGER IF EXISTS block_delete_correction_requests ON public.correction_requests;
CREATE TRIGGER block_delete_correction_requests
  BEFORE DELETE ON public.correction_requests
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

DROP TRIGGER IF EXISTS block_mutation_edit_logs ON public.transaction_edit_logs;
CREATE TRIGGER block_mutation_edit_logs
  BEFORE UPDATE OR DELETE ON public.transaction_edit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

DROP TRIGGER IF EXISTS block_mutation_login_logs ON public.login_audit_logs;
CREATE TRIGGER block_mutation_login_logs
  BEFORE UPDATE OR DELETE ON public.login_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

-- Multi-Tenant Row Level Security (RLS)
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_edit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_audit_logs ENABLE ROW LEVEL SECURITY;

-- Tenant Isolation Policies (reads organization_id & role from backend-minted JWT)
CREATE POLICY org_isolation_organizations ON public.organizations
  FOR SELECT USING (id::text = (auth.jwt() ->> 'organization_id'));

CREATE POLICY org_isolation_users ON public.users
  FOR ALL USING (organization_id::text = (auth.jwt() ->> 'organization_id'));

CREATE POLICY org_isolation_custom_fields ON public.custom_field_definitions
  FOR ALL USING (organization_id::text = (auth.jwt() ->> 'organization_id'));

CREATE POLICY org_isolation_transactions ON public.transactions
  FOR ALL USING (organization_id::text = (auth.jwt() ->> 'organization_id'));

CREATE POLICY org_isolation_corrections ON public.correction_requests
  FOR ALL USING (organization_id::text = (auth.jwt() ->> 'organization_id'));

CREATE POLICY org_isolation_edit_logs ON public.transaction_edit_logs
  FOR SELECT USING (
    organization_id::text = (auth.jwt() ->> 'organization_id')
    AND (auth.jwt() ->> 'role') = 'Admin'
  );

CREATE POLICY org_isolation_login_logs ON public.login_audit_logs
  FOR SELECT USING (
    organization_id::text = (auth.jwt() ->> 'organization_id')
    AND (auth.jwt() ->> 'role') = 'Admin'
  );
