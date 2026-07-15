DO $$
BEGIN
  IF to_regclass('public.tasks') IS NOT NULL THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW public.admin_trip_tasks AS
      SELECT id, trip_id, title, assignee_name, completed, position, created_at, updated_at
      FROM public.tasks
    $view$;
  ELSIF to_regclass('public.trip_tasks') IS NOT NULL THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW public.admin_trip_tasks AS
      SELECT id, trip_id, title, NULL::text AS assignee_name,
             completed, position, created_at, updated_at
      FROM public.trip_tasks
    $view$;
  ELSE
    RAISE EXCEPTION 'Neither public.tasks nor public.trip_tasks exists';
  END IF;
END
$$;

COMMENT ON VIEW public.admin_trip_tasks IS
  'Read-only compatibility surface for Payload across legacy trip_tasks and current tasks schemas';
