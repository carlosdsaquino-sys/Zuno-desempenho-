import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight, Bell, BellOff, Columns2, LayoutGrid, Moon,
  Play, Sun, Tags, Volume2, VolumeX,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Badge, EmptyState } from '@/components/ui';
import { cn } from '@/lib/utils';
import { getSoundEnabled, getSoundVolume, previewSound, setSoundEnabled, setSoundVolume } from '@/lib/sound';
import { SettingsSectionHeader } from './SectionHeader';

export const AppearanceSection = memo(function AppearanceSection() {
  const { theme, toggleTheme, viewMode, setViewMode } = useApp();

  return (
    <div className="space-y-5">
      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Tema da interface"
          description="A escolha é aplicada imediatamente e salva nas preferências da sua conta."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => { if (theme !== 'light') toggleTheme(); }}
            aria-pressed={theme === 'light'}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-4 text-left transition-colors',
              theme === 'light'
                ? 'border-brand-500/60 bg-brand-50/70 dark:bg-brand-500/10'
                : 'border-slate-200 hover:border-brand-300 dark:border-white/10 dark:hover:border-brand-500/30'
            )}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300">
              <Sun className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-slate-900 dark:text-white">Tema claro</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">Superfícies claras com detalhes em violeta.</span>
            </span>
            {theme === 'light' && <Badge color="violet">Ativo</Badge>}
          </button>
          <button
            type="button"
            onClick={() => { if (theme !== 'dark') toggleTheme(); }}
            aria-pressed={theme === 'dark'}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-4 text-left transition-colors',
              theme === 'dark'
                ? 'border-brand-500/60 bg-brand-50/70 dark:bg-brand-500/10'
                : 'border-slate-200 hover:border-brand-300 dark:border-white/10 dark:hover:border-brand-500/30'
            )}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300">
              <Moon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-slate-900 dark:text-white">Tema escuro</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">Fundo escuro e bordas discretas.</span>
            </span>
            {theme === 'dark' && <Badge color="violet">Ativo</Badge>}
          </button>
        </div>
      </div>

      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Modo de visualização"
          description="Define como os serviços são apresentados no Dashboard."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            aria-pressed={viewMode === 'cards'}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-4 text-left transition-colors',
              viewMode === 'cards'
                ? 'border-brand-500/60 bg-brand-50/70 dark:bg-brand-500/10'
                : 'border-slate-200 hover:border-brand-300 dark:border-white/10 dark:hover:border-brand-500/30'
            )}
          >
            <LayoutGrid className="h-5 w-5 shrink-0 text-brand-600 dark:text-brand-300" />
            <span className="flex-1 text-sm font-medium text-slate-900 dark:text-white">Cards</span>
            {viewMode === 'cards' && <Badge color="violet">Ativo</Badge>}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-4 text-left transition-colors',
              viewMode === 'list'
                ? 'border-brand-500/60 bg-brand-50/70 dark:bg-brand-500/10'
                : 'border-slate-200 hover:border-brand-300 dark:border-white/10 dark:hover:border-brand-500/30'
            )}
          >
            <Columns2 className="h-5 w-5 shrink-0 text-brand-600 dark:text-brand-300" />
            <span className="flex-1 text-sm font-medium text-slate-900 dark:text-white">Lista</span>
            {viewMode === 'list' && <Badge color="violet">Ativo</Badge>}
          </button>
        </div>
      </div>
    </div>
  );
});

export const NotificationsSection = memo(function NotificationsSection() {
  return (
    <div className="space-y-5">
      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Avisos do sistema"
          description="Comunicações controladas pelo próprio Zuno, sem opção de desativação."
        />
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {[
            { title: 'Novas versões', text: 'Ao publicar uma atualização, um aviso é exibido automaticamente com as novidades do Zuno.' },
            { title: 'Expiração diária da sessão', text: 'Aviso preventivo antes do encerramento diário da sessão e notificação ao desconectar.' },
          ].map((item) => (
            <li key={item.title} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300">
                <Bell className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">{item.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{item.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Preferências personalizadas"
          description="Escolha quais eventos geram notificações e por qual canal."
        />
        <EmptyState
          icon={<BellOff className="h-6 w-6" />}
          title="Configuração pendente no Supabase"
          description="Não há tabela, canais de envio ou preferências de notificação configurados no banco. Nenhuma opção é exibida para não simular um ajuste que não seria salvo."
        />
      </div>
    </div>
  );
});

export const SystemPreferencesSection = memo(function SystemPreferencesSection() {
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => getSoundEnabled());
  const [soundVolume, setSoundVolumeState] = useState<number>(() => Math.round(getSoundVolume() * 100));

  const handleSoundEnabled = (enabled: boolean) => {
    setSoundEnabledState(enabled);
    setSoundEnabled(enabled);
  };

  const handleSoundVolume = (value: number) => {
    const next = Math.min(100, Math.max(0, value));
    setSoundVolumeState(next);
    setSoundVolume(next / 100);
  };

  return (
    <div className="space-y-5">
      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Efeitos sonoros"
          description="Som breve ao concluir operações com sucesso ou quando ocorrer erro. Avisos informativos não emitem som."
        />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {soundEnabled ? <Volume2 className="h-5 w-5 text-brand-600 dark:text-brand-300" /> : <VolumeX className="h-5 w-5 text-brand-600 dark:text-brand-300" />}
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">{soundEnabled ? 'Ativados' : 'Desativados'}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Preferência salva neste dispositivo.</p>
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-3 text-sm text-slate-700 dark:text-slate-200">
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              aria-label="Ativar efeitos sonoros"
              onClick={() => handleSoundEnabled(!soundEnabled)}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors',
                soundEnabled ? 'border-brand-500 bg-brand-500' : 'border-slate-300 bg-slate-200 dark:border-white/10 dark:bg-white/10'
              )}
            >
              <span className={cn('inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform', soundEnabled ? 'translate-x-6' : 'translate-x-1')} />
            </button>
          </label>
        </div>

        <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 dark:border-white/[0.06] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Volume ({soundVolume}%)</span>
            <input
              type="range"
              min={0}
              max={100}
              value={soundVolume}
              onChange={(e) => handleSoundVolume(Number(e.target.value))}
              className="w-full accent-brand-500"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => previewSound('success')} className="sigep-btn-secondary">
              <Play className="h-4 w-4" /> Testar sucesso
            </button>
            <button type="button" onClick={() => previewSound('error')} className="sigep-btn-secondary">
              <Play className="h-4 w-4" /> Testar erro
            </button>
          </div>
        </div>
      </div>

      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Controle de sessão"
          description="Regras aplicadas globalmente a todas as contas do Zuno."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <p className="text-sm font-medium text-slate-900 dark:text-white">Validade diária</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              A sessão é encerrada na virada do dia. Salve rascunhos antes do aviso de expiração.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <p className="text-sm font-medium text-slate-900 dark:text-white">Verificação de versão</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Quando uma nova versão é publicada, o sistema solicita novo acesso para carregar o bundle atualizado.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
});

export const OrganizationSection = memo(function OrganizationSection() {
  return (
    <div className="sigep-panel p-5 sm:p-6">
      <SettingsSectionHeader
        title="Categorias e segmentos"
        description="A organização de categorias de serviço e segmentos de trabalho é gerenciada em uma tela dedicada."
      />
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300">
            <Tags className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">Categorias e Segmentos</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Cadastre, edite, ative ou inative categorias de serviços e segmentos de execução sem duplicar formulários.
            </p>
          </div>
        </div>
        <Link to="/configuracoes" className="sigep-btn-primary">
          Abrir Categorias e Segmentos <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
});
