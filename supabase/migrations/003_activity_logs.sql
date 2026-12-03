CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('login', 'equipment', 'vehicle', 'personnel', 'acdv')),
  action TEXT NOT NULL CHECK (action IN ('Logged In', 'Added', 'Updated', 'Deleted')),
  name TEXT NOT NULL,
  agency TEXT,
  actor_username TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'lgu', 'viewer')),
  actor_agency TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activity_logs_created_at_idx
  ON public.activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS activity_logs_actor_agency_created_at_idx
  ON public.activity_logs (actor_agency, created_at DESC);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.activity_logs FROM anon, authenticated;
GRANT ALL ON TABLE public.activity_logs TO service_role;
