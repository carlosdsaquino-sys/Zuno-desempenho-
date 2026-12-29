import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2, ChevronRight, Clock3, Info, Pencil, Plus, Rocket,
  Send, ShieldCheck, Sparkles, Wrench,
} from 'lucide-react';
import { Badge, Field, Modal, Spinner, TextArea, TextInput } from '@/components/ui';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import {
  APP_VERSION, formatBundleIdentifier, resolveDisplayVersion,
} from '@/lib/sessionControl';
import { cn, formatDateTime } from '@/lib/utils';
import type { SystemUpdate } from '@/lib/types';
import { SettingsSectionHeader } from './SectionHeader';

type UpdateForm = {
  version: string;
  title: string;
  description: string;
  features: string;
  improvements: string;
  fixes: string;
};

const emptyForm: UpdateForm = {
  version: '',
  title: '',
  description: '',
  features: '',
  improvements: '',
  fixes: '',
};

function linesToItems(value: string): string[] {
  return value
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

function itemsToLines(value: unknown): string {
  if (!Array.isArray(value)) return '';
  return value.filter((v): v is string => typeof v === 'string').join('\n');
}

function normalizeUpdate(row: SystemUpdate): SystemUpdate {
  return {
    ...row,
    features: Array.isArray(row.features) ? row.features : [],
    improvements: Array.isArray(row.improvements) ? row.improvements : [],
    fixes: Array.isArray(row.fixes) ? row.fixes : [],
  };
}

function SectionList({ title, items, icon: Icon, tone }: { title: string; items: string[]; icon: typeof Sparkles; tone: 'brand' | 'emerald' | 'amber' }) {
  if (items.length === 0) return null;
  const toneCls =
    tone === 'emerald'
      ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
      : tone === 'amber'
        ? 'text-amber-600 dark:text-amber-300 bg-amber-500/10 border-amber-500/20'
        : 'text-brand-600 dark:text-brand-300 bg-brand-500/10 border-brand-500/20';
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <span className={cn('inline-flex h-6 w-6 items-center justify-center rounded-md border', toneCls)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">{title}</p>
      </div>
      <ul className="space-y-1.5">
        {items.map((item, i) => (
          <li key={`${i}-${item}`} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UpdateHighlights({ update }: { update: SystemUpdate }) {
  const groups = [
    { label: 'novidade', count: update.features.length },
    { label: 'melhoria', count: update.improvements.length },
    { label: 'correção', count: update.fixes.length },
  ].filter((g) => g.count > 0);

  if (groups.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {groups.map((group) => (
        <span
          key={group.label}
          className="rounded-md border border-slate-200/80 bg-slate-50/80 px-2 py-1 text-[11px] text-slate-600 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-slate-300"
        >
          {group.count} {group.label}{group.count > 1 ? 's' : ''}
        </span>
      ))}
    </div>
  );
}

export function AboutSection() {
  const { profile, session, demoMode, notify } = useApp();
  const [searchParams] = useSearchParams();
  const isAdmin = profile?.role === 'admin';
  const [loading, setLoading] = useState(true);
  const [updates, setUpdates] = useState<SystemUpdate[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [selectedUpdate, setSelectedUpdate] = useState<SystemUpdate | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SystemUpdate | null>(null);
  const [form, setForm] = useState<UpdateForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  const highlightId = searchParams.get('highlight');

  const load = useCallback(async () => {
    if (demoMode) {
      setUpdates([]);
      setReadIds(new Set());
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from('system_updates')
      .select('*')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });
    if (error) {
      notify('error', 'Não foi possível carregar as atualizações.');
      setUpdates([]);
    } else {
      setUpdates(((data ?? []) as SystemUpdate[]).map(normalizeUpdate));
    }

    if (session?.user.id) {
      const { data: reads } = await supabase
        .from('system_update_reads')
        .select('update_id')
        .eq('user_id', session.user.id);
      setReadIds(new Set(((reads ?? []) as { update_id: string }[]).map((r) => r.update_id)));
    } else {
      setReadIds(new Set());
    }
    setLoading(false);
  }, [demoMode, notify, session?.user.id]);

  useEffect(() => { void load(); }, [load]);

  const markRead = useCallback(async (updateId: string) => {
    if (!session?.user.id || readIds.has(updateId)) return;
    setReadIds((prev) => new Set([...prev, updateId]));
    const { error } = await supabase
      .from('system_update_reads')
      .upsert({ update_id: updateId, user_id: session.user.id }, { onConflict: 'update_id,user_id' });
    if (error) {
      // Não bloqueia a interface; tenta novamente na próxima visualização.
      setReadIds((prev) => {
        const next = new Set(prev);
        next.delete(updateId);
        return next;
      });
      return;
    }
    window.dispatchEvent(new CustomEvent('system-update-read', { detail: { updateId } }));
  }, [readIds, session?.user.id]);

  const publishedUpdates = useMemo(
    () => updates.filter((u) => u.status === 'published'),
    [updates]
  );
  const draftUpdates = useMemo(
    () => (isAdmin ? updates.filter((u) => u.status === 'draft') : []),
    [isAdmin, updates]
  );

  useEffect(() => {
    if (loading) return;
    if (highlightId) {
      const target = publishedUpdates.find((u) => u.id === highlightId);
      if (target) {
        void markRead(target.id);
        setSelectedUpdate(target);
        const el = document.getElementById(`update-${target.id}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    // Abrir a seção conta como visualização da última atualização publicada.
    const latestPublished = publishedUpdates[0];
    if (latestPublished && !readIds.has(latestPublished.id)) {
      void markRead(latestPublished.id);
    }
  }, [highlightId, loading, markRead, publishedUpdates, readIds]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (u: SystemUpdate) => {
    setEditing(u);
    setForm({
      version: u.version,
      title: u.title,
      description: u.description,
      features: itemsToLines(u.features),
      improvements: itemsToLines(u.improvements),
      fixes: itemsToLines(u.fixes),
    });
    setModalOpen(true);
  };

  const openDetails = (u: SystemUpdate) => {
    setSelectedUpdate(u);
    if (u.status === 'published' && !readIds.has(u.id)) void markRead(u.id);
  };

  const save = async (publish: boolean) => {
    if (!isAdmin || !session?.user.id) return;
    const version = form.version.trim();
    const title = form.title.trim();
    if (!version) { notify('error', 'Informe a versão da atualização.'); return; }
    if (!title) { notify('error', 'Informe o título da atualização.'); return; }

    setSaving(true);
    const payload = {
      version,
      title,
      description: form.description.trim(),
      features: linesToItems(form.features),
      improvements: linesToItems(form.improvements),
      fixes: linesToItems(form.fixes),
      status: publish ? 'published' : 'draft',
      published_at: publish ? (editing?.published_at ?? new Date().toISOString()) : (editing?.status === 'published' ? editing.published_at : null),
      created_by: editing?.created_by ?? session.user.id,
    };

    let error: { message: string } | null = null;
    if (editing) {
      ({ error } = await supabase.from('system_updates').update(payload).eq('id', editing.id));
    } else {
      ({ error } = await supabase.from('system_updates').insert(payload));
    }

    setSaving(false);
    if (error) {
      notify('error', 'Não foi possível salvar a atualização.');
      return;
    }
    notify('success', publish ? 'Atualização publicada.' : 'Rascunho salvo.');
    setModalOpen(false);
    setEditing(null);
    setForm(emptyForm);
    await load();
  };

  const publishExisting = async (u: SystemUpdate) => {
    if (!isAdmin) return;
    setSaving(true);
    const { error } = await supabase
      .from('system_updates')
      .update({ status: 'published', published_at: u.published_at ?? new Date().toISOString() })
      .eq('id', u.id);
    setSaving(false);
    if (error) { notify('error', 'Não foi possível publicar a atualização.'); return; }
    notify('success', 'Atualização publicada.');
    setSelectedUpdate((curr) => (curr?.id === u.id ? null : curr));
    await load();
  };

  const displayVersion = resolveDisplayVersion(publishedUpdates[0]?.version);
  const bundleId = formatBundleIdentifier(APP_VERSION);

  return (
    <div className="space-y-5">
      {demoMode && (
        <div className="sigep-panel p-4 text-sm text-slate-600 dark:text-slate-300">
          O histórico de atualizações fica disponível no modo autenticado.
        </div>
      )}

      {/* Seção 1 — Informações do sistema */}
      <div className="sigep-panel p-5 sm:p-6">
        <SettingsSectionHeader
          title="Informações do sistema"
          description="Identificação da plataforma e da versão carregada neste navegador."
        />
        <div className="flex flex-wrap items-start gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-5 dark:border-white/[0.07] dark:bg-white/[0.025]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/10 text-brand-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">Zuno</p>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
                Plataforma operacional para gestão de serviços, equipes, produção e qualidade.
              </p>
            </div>
            <div className="grid gap-3 border-t border-slate-200/80 pt-4 dark:border-white/[0.06] sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Versão instalada</p>
                <p className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-white">
                  {displayVersion ?? 'Não informada'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Identificação do bundle</p>
                <p className="mt-1.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span title={APP_VERSION} className="font-mono text-brand-700 dark:text-brand-300">{bundleId}</span>
                  <span className="text-slate-400 dark:text-slate-500">· usado na verificação de atualizações</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Seção 2 — Histórico de atualizações */}
      <div className="sigep-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/[0.06] sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-300">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Histórico de atualizações</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Versões publicadas, da mais recente para a mais antiga.</p>
            </div>
          </div>
          {!loading && publishedUpdates.length > 0 && (
            <Badge color="violet">{publishedUpdates.length} {publishedUpdates.length === 1 ? 'versão' : 'versões'}</Badge>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Spinner label="Carregando atualizações..." /></div>
        ) : publishedUpdates.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-500/25 bg-brand-500/10 text-brand-400">
              <Sparkles className="h-7 w-7" />
            </div>
            <h4 className="text-base font-semibold text-slate-900 dark:text-white">Nenhuma atualização publicada</h4>
            <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              Quando houver novidades no Zuno, elas aparecerão aqui.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {publishedUpdates.map((u) => {
              const isRead = readIds.has(u.id);
              const isHighlighted = highlightId === u.id;
              return (
                <li
                  key={u.id}
                  id={`update-${u.id}`}
                  className={cn('transition-colors', isHighlighted && 'bg-brand-500/[0.06] ring-1 ring-inset ring-brand-500/30')}
                >
                  <button
                    type="button"
                    onClick={() => openDetails(u)}
                    className="flex w-full flex-col gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03] sm:flex-row sm:items-start sm:justify-between sm:gap-5 sm:px-6"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-full border border-brand-500/25 bg-brand-500/10 px-2.5 py-1 text-[11px] font-semibold text-brand-300">
                          Versão {u.version}
                        </span>
                        {!isRead && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-brand-400" aria-hidden="true" /> Nova
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <Clock3 className="h-3.5 w-3.5" />
                          {u.published_at ? formatDateTime(u.published_at) : formatDateTime(u.created_at)}
                        </span>
                      </div>
                      <h4 className="mt-2.5 text-base font-semibold text-slate-900 dark:text-white">{u.title}</h4>
                      {u.description && (
                        <p className="mt-1.5 line-clamp-2 max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-300">
                          {u.description}
                        </p>
                      )}
                      <div className="mt-3">
                        <UpdateHighlights update={u} />
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 self-start text-xs font-medium text-brand-600 dark:text-brand-300">
                      Ver detalhes <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Administração das atualizações (somente administradores) */}
      {isAdmin && (
        <div className="sigep-panel p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Gerenciar atualizações</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Crie rascunhos, edite e publique novas versões do Zuno.
              </p>
            </div>
            <button type="button" onClick={openCreate} className="sigep-btn-primary">
              <Plus className="h-4 w-4" /> Nova atualização
            </button>
          </div>
          {loading ? (
            <Spinner label="Carregando rascunhos..." />
          ) : draftUpdates.length === 0 ? (
            <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Info className="h-3.5 w-3.5 shrink-0" /> Nenhum rascunho pendente.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 dark:divide-white/[0.06] dark:border-white/[0.07]">
              {draftUpdates.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-brand-700 dark:text-brand-300">Versão {u.version}</span>
                      <Badge color="amber">Rascunho</Badge>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{u.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Criado em {formatDateTime(u.created_at)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={() => openDetails(u)} className="sigep-btn-ghost" title="Visualizar rascunho">
                      Visualizar
                    </button>
                    <button type="button" onClick={() => publishExisting(u)} disabled={saving} className="sigep-btn-ghost" title="Publicar atualização">
                      <Send className="h-4 w-4" /> Publicar
                    </button>
                    <button type="button" onClick={() => openEdit(u)} className="sigep-btn-ghost" title="Editar rascunho">
                      <Pencil className="h-4 w-4" /> Editar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Detalhes completos da atualização */}
      <Modal
        open={!!selectedUpdate}
        onClose={() => setSelectedUpdate(null)}
        title={selectedUpdate ? `Versão ${selectedUpdate.version} · ${selectedUpdate.title}` : ''}
        wide
        footer={selectedUpdate ? (
          <>
            {selectedUpdate.status === 'published' && readIds.has(selectedUpdate.id) && (
              <span className="mr-auto inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Lida
              </span>
            )}
            {isAdmin && selectedUpdate.status === 'draft' && (
              <>
                <button type="button" onClick={() => openEdit(selectedUpdate)} className="sigep-btn-ghost">
                  <Pencil className="h-4 w-4" /> Editar
                </button>
                <button type="button" onClick={() => void publishExisting(selectedUpdate)} disabled={saving} className="sigep-btn-primary">
                  <Send className="h-4 w-4" /> Publicar
                </button>
              </>
            )}
            <button type="button" onClick={() => setSelectedUpdate(null)} className="sigep-btn-secondary">
              Fechar
            </button>
          </>
        ) : undefined}
      >
        {selectedUpdate && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Badge color={selectedUpdate.status === 'published' ? 'green' : 'amber'}>
                {selectedUpdate.status === 'published' ? 'Publicado' : 'Rascunho'}
              </Badge>
              <span className="inline-flex items-center gap-1.5">
                <Clock3 className="h-3.5 w-3.5" />
                {selectedUpdate.published_at
                  ? `Publicado em ${formatDateTime(selectedUpdate.published_at)}`
                  : `Criado em ${formatDateTime(selectedUpdate.created_at)}`}
              </span>
            </div>
            {selectedUpdate.description && (
              <p className="text-sm leading-6 text-slate-700 dark:text-slate-200">{selectedUpdate.description}</p>
            )}
            <div className="grid gap-5 border-t border-slate-200/80 pt-5 dark:border-white/[0.06] md:grid-cols-3">
              <SectionList title="Novas funcionalidades" items={selectedUpdate.features} icon={Sparkles} tone="brand" />
              <SectionList title="Melhorias" items={selectedUpdate.improvements} icon={Rocket} tone="emerald" />
              <SectionList title="Correções" items={selectedUpdate.fixes} icon={Wrench} tone="amber" />
            </div>
          </div>
        )}
      </Modal>

      {/* Cadastro / edição de atualizações (somente administradores) */}
      <Modal
        open={modalOpen}
        onClose={() => { if (!saving) { setModalOpen(false); setEditing(null); } }}
        title={editing ? 'Editar atualização' : 'Nova atualização'}
        wide
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Versão *">
              <TextInput value={form.version} onChange={(e) => setForm((p) => ({ ...p, version: e.target.value }))} placeholder="Ex.: 1.4.0" />
            </Field>
            <Field label="Título *">
              <TextInput value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="Ex.: Melhorias na operação" />
            </Field>
          </div>
          <Field label="Descrição">
            <TextArea value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} rows={3} placeholder="Resumo curto da atualização." />
          </Field>
          <div className="grid gap-4 lg:grid-cols-3">
            <Field label="Novas funcionalidades (uma por linha)">
              <TextArea value={form.features} onChange={(e) => setForm((p) => ({ ...p, features: e.target.value }))} rows={6} placeholder="Ex.: Novo relatório de produtividade" />
            </Field>
            <Field label="Melhorias (uma por linha)">
              <TextArea value={form.improvements} onChange={(e) => setForm((p) => ({ ...p, improvements: e.target.value }))} rows={6} placeholder="Ex.: Carregamento mais rápido da listagem" />
            </Field>
            <Field label="Correções (uma por linha)">
              <TextArea value={form.fixes} onChange={(e) => setForm((p) => ({ ...p, fixes: e.target.value }))} rows={6} placeholder="Ex.: Correção no filtro de status" />
            </Field>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-200/80 pt-4 dark:border-white/[0.06] sm:flex-row sm:justify-end">
            <button type="button" onClick={() => { setModalOpen(false); setEditing(null); }} className="sigep-btn-ghost" disabled={saving}>
              Cancelar
            </button>
            <button type="button" onClick={() => void save(false)} className="sigep-btn-ghost" disabled={saving}>
              <Clock3 className="h-4 w-4" /> {saving ? 'Salvando...' : 'Salvar rascunho'}
            </button>
            <button type="button" onClick={() => void save(true)} className="sigep-btn-primary" disabled={saving}>
              <Send className="h-4 w-4" /> {saving ? 'Publicando...' : 'Publicar'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
