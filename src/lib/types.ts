export type ServiceStatus = 'aguardando' | 'em_andamento' | 'pausado' | 'concluido' | 'cancelado';
export type ServicePriority = 'urgente' | 'alta' | 'media' | 'baixa';
export type UserRole = 'admin' | 'manager' | 'operator';

export interface Profile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  active: boolean;
  avatar_url: string | null;
  created_at: string;
}

export interface Client {
  id: string;
  name: string;
  document: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  active: boolean;
  created_at: string;
}

export interface Team {
  id: string;
  name: string;
  identifier: string;
  description: string;
  active: boolean;
  created_at: string;
}

export interface Technician {
  id: string;
  name: string;
  document: string;
  phone: string;
  email: string;
  specialty: string;
  current_team_id: string | null;
  notes: string;
  active: boolean;
  created_at: string;
}

export interface TeamMember {
  id: string;
  team_id: string;
  technician_id: string;
  joined_at: string;
  left_at: string | null;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  active: boolean;
  created_at: string;
}

export interface Segment {
  id: string;
  name: string;
  description: string;
  active: boolean;
  created_at: string;
}

export interface Service {
  id: string;
  code: string;
  name: string;
  client_id: string | null;
  address: string;
  category_id: string | null;
  description: string;
  points: number;
  priority: ServicePriority;
  status: ServiceStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ServiceSegment {
  service_id: string;
  segment_id: string;
}

export interface Visit {
  id: string;
  service_id: string;
  visit_date: string;
  team_id: string;
  segment_id: string | null;
  activities: string;
  notes: string;
  created_by: string | null;
  created_at: string;
}

export interface VisitTechnician {
  visit_id: string;
  technician_id: string;
}

export interface PointCredit {
  id: string;
  service_id: string;
  team_id: string;
  points: number;
  credit_date: string;
  created_by: string | null;
  created_at: string;
}

export interface Occurrence {
  id: string;
  service_id: string;
  segment_id: string | null;
  team_id: string | null;
  visit_id: string | null;
  occurred_date: string;
  description: string;
  justification: string;
  points_deducted: number;
  idempotency_key: string;
  within_warranty: boolean;
  created_by: string | null;
  created_at: string;
  deleted_at?: string | null;
  deleted_by?: string | null;
  deletion_reason?: string | null;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  user_email: string;
  action: string;
  entity: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface UserPreferences {
  user_id: string;
  view_mode: 'cards' | 'list';
  theme: 'light' | 'dark';
  updated_at: string;
}

export type SystemUpdateStatus = 'draft' | 'published';

export interface SystemUpdate {
  id: string;
  version: string;
  title: string;
  description: string;
  features: string[];
  improvements: string[];
  fixes: string[];
  status: SystemUpdateStatus;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SystemUpdateRead {
  update_id: string;
  user_id: string;
  seen_at: string;
}

export interface ResponsibilityInfo {
  found: boolean;
  reason?: string;
  visit_id?: string;
  visit_date?: string;
  team_id?: string;
  warranty_end?: string;
  within_warranty?: boolean;
  days_since_execution?: number;
  other_teams_in_warranty?: { team_id: string; team_name: string | null; visit_date: string }[];
}

export const SERVICE_STATUS_LABELS: Record<ServiceStatus, string> = {
  aguardando: 'Aguardando',
  em_andamento: 'Em andamento',
  pausado: 'Pausado',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

export const SERVICE_PRIORITY_LABELS: Record<ServicePriority, string> = {
  urgente: 'Urgente',
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  manager: 'Gestor',
  operator: 'Operador',
};
