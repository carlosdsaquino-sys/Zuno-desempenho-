/*
# Fix identify_responsible_team: use explicit record fields instead of the row type

1. Functions
- `identify_responsible_team(...)` recreated without declaring a variable of row type `visit`
  (row types of tables are not auto-exposed as PL/pgSQL types here). Same logic as before:
  last execution of service+segment before the occurrence date, 30-day warranty from that date,
  ambiguity list of other teams inside the warranty window.

2. Security
- Same grants as before (authenticated only).
*/

DROP FUNCTION IF EXISTS identify_responsible_team(uuid, uuid, date);

CREATE OR REPLACE FUNCTION identify_responsible_team(
  p_service_id uuid,
  p_segment_id uuid,
  p_occurrence_date date
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_last_id uuid;
  v_last_visit_date date;
  v_last_team_id uuid;
  v_warranty_end date;
  v_other_teams jsonb;
BEGIN
  IF p_segment_id IS NULL THEN
    RETURN jsonb_build_object('found', false, 'reason', 'segment_not_selected');
  END IF;

  SELECT id, visit_date, team_id
  INTO v_last_id, v_last_visit_date, v_last_team_id
  FROM visits
  WHERE service_id = p_service_id
    AND segment_id = p_segment_id
    AND visit_date <= COALESCE(p_occurrence_date, CURRENT_DATE)
  ORDER BY visit_date DESC, created_at DESC
  LIMIT 1;

  IF v_last_id IS NULL THEN
    RETURN jsonb_build_object('found', false, 'reason', 'no_execution_for_segment');
  END IF;

  v_warranty_end := v_last_visit_date + 30;

  SELECT jsonb_agg(jsonb_build_object('team_id', v.team_id, 'team_name', t.name, 'visit_date', v.visit_date)
                   ORDER BY v.visit_date DESC)
  INTO v_other_teams
  FROM visits v
  LEFT JOIN teams t ON t.id = v.team_id
  WHERE v.service_id = p_service_id
    AND v.segment_id = p_segment_id
    AND v.visit_date <= COALESCE(p_occurrence_date, CURRENT_DATE)
    AND v.visit_date + 30 >= COALESCE(p_occurrence_date, CURRENT_DATE)
    AND v.id <> v_last_id;

  RETURN jsonb_build_object(
    'found', true,
    'visit_id', v_last_id,
    'visit_date', v_last_visit_date,
    'team_id', v_last_team_id,
    'warranty_end', v_warranty_end,
    'within_warranty', COALESCE(p_occurrence_date, CURRENT_DATE) <= v_warranty_end,
    'days_since_execution', (COALESCE(p_occurrence_date, CURRENT_DATE) - v_last_visit_date),
    'other_teams_in_warranty', COALESCE(v_other_teams, '[]'::jsonb)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION identify_responsible_team(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION identify_responsible_team(uuid, uuid, date) TO authenticated;