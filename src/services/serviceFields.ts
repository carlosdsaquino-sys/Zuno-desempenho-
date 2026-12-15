import type { AuditLog, Service, ServicePriority, ServiceStatus } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { demoInsert, demoUpdate } from '@/lib/demoStore';
import { logAction } from '@/services/audit';

export type ServiceQuickField = 'status' | 'priority';
export type ServiceQuickValue = ServiceStatus | ServicePriority;

export interface ServiceQuickUpdateOptions {
  demoMode: boolean;
  userId: string;
  userEmail: string;
}

function auditDetails(field: ServiceQuickField, previousValue: ServiceQuickValue, newValue: ServiceQuickValue): Record<string, unknown> {
  if (field === 'status') {
    return {
      field,
      previous_status: previousValue,
      new_status: newValue,
      previous_value: previousValue,
      new_value: newValue,
      status: newValue,
    };
  }
  return {
    field,
    previous_priority: previousValue,
    new_priority: newValue,
    previous_value: previousValue,
    new_value: newValue,
    priority: newValue,
  };
}

function failureMessage(field: ServiceQuickField, message?: string): string {
  const fallback = field === 'status' ? 'Não foi possível atualizar o status.' : 'Não foi possível atualizar a prioridade.';
  return message || fallback;
}

export async function updateServiceField(
  service: Service,
  field: ServiceQuickField,
  newValue: ServiceQuickValue,
  options: ServiceQuickUpdateOptions,
): Promise<Service> {
  const previousValue = service[field];
  if (previousValue === newValue) return service;

  const details = auditDetails(field, previousValue, newValue);

  if (options.demoMode) {
    const updated = demoUpdate<Service>('services', service.id, { [field]: newValue } as Partial<Service>);
    if (!updated) throw new Error(failureMessage(field));

    demoInsert<AuditLog>('audit_logs', {
      id: crypto.randomUUID(),
      user_id: options.userId || null,
      user_email: options.userEmail,
      action: 'update',
      entity: 'service',
      entity_id: service.id,
      details,
      created_at: new Date().toISOString(),
    });
    return updated;
  }

  const { data, error } = await supabase
    .from('services')
    .update({ [field]: newValue })
    .eq('id', service.id)
    .select('*')
    .single();

  if (error) throw new Error(error.message || failureMessage(field));
  if (!data) throw new Error(failureMessage(field));

  const updated = data as Service;
  if (updated[field] !== newValue) throw new Error(failureMessage(field, 'A alteração não foi confirmada pelo servidor.'));

  await logAction('update', 'service', service.id, details, options.userEmail);
  return updated;
}
