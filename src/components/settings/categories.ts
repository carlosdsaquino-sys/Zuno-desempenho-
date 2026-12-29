import {
  UserRound, Palette, Bell, SlidersHorizontal, Users, Tags,
  ShieldCheck, ScrollText, Info, type LucideIcon,
} from 'lucide-react';

export type SettingsCategoryId =
  | 'profile'
  | 'appearance'
  | 'notifications'
  | 'system'
  | 'users'
  | 'organization'
  | 'security'
  | 'activity'
  | 'about';

export interface SettingsCategory {
  id: SettingsCategoryId;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Exibição permitida a todos; dados/ações permanecem bloqueados para não administradores. */
  adminOnly?: boolean;
}

export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: 'profile',
    label: 'Meu Perfil',
    description: 'Gerencie suas informações pessoais e os dados da sua conta.',
    icon: UserRound,
  },
  {
    id: 'appearance',
    label: 'Aparência e Personalização',
    description: 'Escolha o tema e o modo de visualização do Zuno.',
    icon: Palette,
  },
  {
    id: 'notifications',
    label: 'Notificações',
    description: 'Avisos automáticos e preferências de comunicação do sistema.',
    icon: Bell,
  },
  {
    id: 'system',
    label: 'Preferências do Sistema',
    description: 'Feedback sonoro e informações do controle de sessão.',
    icon: SlidersHorizontal,
  },
  {
    id: 'users',
    label: 'Usuários e Permissões',
    description: 'Contas de acesso, perfis e status dos usuários.',
    icon: Users,
    adminOnly: true,
  },
  {
    id: 'organization',
    label: 'Organização',
    description: 'Categorias de serviços e segmentos de trabalho.',
    icon: Tags,
    adminOnly: true,
  },
  {
    id: 'security',
    label: 'Segurança',
    description: 'Atualize sua senha com validação e reautenticação segura.',
    icon: ShieldCheck,
  },
  {
    id: 'activity',
    label: 'Histórico de Atividades',
    description: 'Registro de alterações realizadas no sistema.',
    icon: ScrollText,
    adminOnly: true,
  },
  {
    id: 'about',
    label: 'Sobre o Zuno',
    description: 'Versão instalada e histórico de atualizações da plataforma.',
    icon: Info,
  },
];
