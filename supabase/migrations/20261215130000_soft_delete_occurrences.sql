-- Soft-delete for occurrences (preserves history/audit and prevents point-balance drift).
-- Deductions are calculated from active occurrences (deleted_at IS NULL), so soft-deleting
-- an occurrence automatically removes its discount from current balances without duplicating points.

ALTER TABLE public.occurrences
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deletion_reason text;

CREATE INDEX IF NOT EXISTS idx_occurrences_deleted_at ON public.occurrences (deleted_at);
CREATE INDEX IF NOT EXISTS idx_occurrences_active_created_at ON public.occurrences (created_at DESC) WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.delete_occurrence(
  p_occurrence_id uuid,
  p_reason text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_actor_email text;
  v_reason text;
  v_occ public.occurrences%ROWTYPE;
  v_deleted_at timestamptz := now();
BEGIN
  v_actor := auth.uid();
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  SELECT p.email INTO v_actor_email
  FROM public.profiles p
  WHERE p.id = v_actor AND p.active IS TRUE AND p.role = 'admin';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;

  v_reason := btrim(COALESCE(p_reason, ''));
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'reason_too_short';
  END IF;

  SELECT * INTO v_occ
  FROM public.occurrences
  WHERE id = p_occurrence_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'occurrence_not_found';
  END IF;

  IF v_occ.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'occurrence_already_deleted';
  END IF;

  UPDATE public.occurrences
  SET deleted_at = v_deleted_at,
      deleted_by = v_actor,
      deletion_reason = v_reason
  WHERE id = p_occurrence_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'occurrence_already_deleted';
  END IF;

  INSERT INTO public.audit_logs (
    user_id, user_email, action, entity, entity_id, details
  ) VALUES (
    v_actor,
    COALESCE(v_actor_email, ''),
    'delete',
    'occurrence',
    p_occurrence_id::text,
    jsonb_build_object(
      'reason', v_reason,
      'service_id', v_occ.service_id,
      'segment_id', v_occ.segment_id,
      'team_id', v_occ.team_id,
      'visit_id', v_occ.visit_id,
      'occurred_date', v_occ.occurred_date,
      'description', v_occ.description,
      'justification', v_occ.justification,
      'points_deducted', v_occ.points_deducted,
      'within_warranty', v_occ.within_warranty,
      'created_by', v_occ.created_by,
      'created_at', v_occ.created_at,
      'deleted_at', v_deleted_at
    )
  );

  RETURN p_occurrence_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_occurrence(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_occurrence(uuid, text) TO authenticated;
