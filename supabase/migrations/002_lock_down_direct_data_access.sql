-- Data access now goes through the resource-api Edge Function.
-- It scopes LGU reads and writes, while public viewer requests remain read-only.
ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personnel ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acdv ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acdv_personnel ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('equipment', 'vehicles', 'personnel', 'acdv', 'acdv_personnel')
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON public.%I',
      policy_record.policyname,
      policy_record.tablename
    );
  END LOOP;
END
$$;

REVOKE ALL ON TABLE
  public.equipment,
  public.vehicles,
  public.personnel,
  public.acdv,
  public.acdv_personnel
FROM anon, authenticated;

GRANT ALL ON TABLE
  public.equipment,
  public.vehicles,
  public.personnel,
  public.acdv,
  public.acdv_personnel
TO service_role;
