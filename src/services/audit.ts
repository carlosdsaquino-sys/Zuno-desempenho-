import { supabase } from '@/lib/supabase';

export async function logAction(
  action: string,
  entity: string,
  entityId: string,
  details: Record<string, unknown>,
  userEmail: string
): Promise<void> {
  try {
    await supabase.from('audit_logs').insert({
      action,
      entity,
      entity_id: entityId,
      details,
      user_email: userEmail,
    });
  } catch {
    // Audit logging must never block the user operation.
  }
}
