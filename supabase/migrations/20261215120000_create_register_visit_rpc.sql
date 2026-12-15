-- Creates the missing RPC used by the visit registration flow (ServiceDetails > Registrar visita).
-- Frontend call: supabase.rpc('register_visit', { p_service_id, p_team_id, p_segment_id, p_visit_date, p_activities, p_notes, p_technician_ids })
-- Returns: created visit id (uuid).

CREATE OR REPLACE FUNCTION public.register_visit(
  p_service_id uuid,
  p_team_id uuid,
  p_segment_id uuid,
  p_visit_date date,
  p_activities text,
  p_notes text,
  p_technician_ids uuid[]
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_visit_id uuid;
  v_service_points integer;
  v_service_status text;
  v_actor uuid;
  v_tech_id uuid;
BEGIN
  v_actor := auth.uid();
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_actor AND p.active IS TRUE
  ) THEN
    RAISE EXCEPTION 'profile_not_active';
  END IF;

  SELECT s.points, s.status::text
  INTO v_service_points, v_service_status
  FROM public.services s
  WHERE s.id = p_service_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'service_not_found';
  END IF;

  IF p_team_id IS NULL THEN
    RAISE EXCEPTION 'team_required';
  END IF;
  IF p_segment_id IS NULL THEN
    RAISE EXCEPTION 'segment_required';
  END IF;
  IF COALESCE(trim(p_activities), '') = '' THEN
    RAISE EXCEPTION 'activities_required';
  END IF;

  INSERT INTO public.visits (
    service_id, visit_date, team_id, segment_id, activities, notes, created_by
  ) VALUES (
    p_service_id,
    COALESCE(p_visit_date, CURRENT_DATE),
    p_team_id,
    p_segment_id,
    trim(p_activities),
    COALESCE(trim(p_notes), ''),
    v_actor
  ) RETURNING id INTO v_visit_id;

  IF p_technician_ids IS NOT NULL THEN
    FOREACH v_tech_id IN ARRAY p_technician_ids LOOP
      IF v_tech_id IS NULL THEN
        CONTINUE;
      END IF;
      INSERT INTO public.visit_technicians (visit_id, technician_id)
      VALUES (v_visit_id, v_tech_id)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  -- Credit is applied once per team/service (UNIQUE(service_id, team_id)).
  INSERT INTO public.point_credits (
    service_id, team_id, points, credit_date, created_by
  ) VALUES (
    p_service_id,
    p_team_id,
    COALESCE(v_service_points, 0),
    COALESCE(p_visit_date, CURRENT_DATE),
    v_actor
  ) ON CONFLICT (service_id, team_id) DO NOTHING;

  IF v_service_status = 'aguardando' THEN
    UPDATE public.services
    SET status = 'em_andamento'
    WHERE id = p_service_id AND status = 'aguardando';
  END IF;

  RETURN v_visit_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.register_visit(uuid, uuid, uuid, date, text, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_visit(uuid, uuid, uuid, date, text, text, uuid[]) TO authenticated;


