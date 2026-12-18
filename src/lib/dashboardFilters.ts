import type { Service } from './types';

export type DashboardCardFilter =
  | 'aguardando'
  | 'urgentes-ativos'
  | 'alta-prioridade'
  | 'em-andamento'
  | 'pausados'
  | 'concluidos';

/** Filtros rápidos dos cards do Dashboard. Cada card aplica no máximo um destes. */
export const CARD_FILTERS: Record<DashboardCardFilter, {
  label: string;
  matches: (service: Service) => boolean;
}> = {
  aguardando: {
    label: 'Aguardando',
    matches: (service) => service.status === 'aguardando',
  },
  'urgentes-ativos': {
    label: 'Urgentes ativos',
    matches: (service) => service.priority === 'urgente'
      && service.status !== 'concluido'
      && service.status !== 'cancelado',
  },
  'alta-prioridade': {
    label: 'Alta prioridade',
    matches: (service) => service.priority === 'alta',
  },
  'em-andamento': {
    label: 'Em andamento',
    matches: (service) => service.status === 'em_andamento',
  },
  pausados: {
    label: 'Pausados',
    matches: (service) => service.status === 'pausado',
  },
  concluidos: {
    label: 'Concluídos',
    matches: (service) => service.status === 'concluido',
  },
};
