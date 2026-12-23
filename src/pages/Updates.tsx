import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock3, Pencil, Plus, Rocket, Send, Sparkles, Wrench } from 'lucide-react';
import { Badge, Field, Modal, PageHeader, Spinner, TextArea, TextInput } from '@/components/ui';
import { useApp } from '@/context/AppContext';
import { supabase } from '@/lib/supabase';
import { cn, formatDateTime } from '@/lib/utils';
import type { SystemUpdate } from '@/lib/types';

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

export function UpdatesPage() {
  const { profile, session, demoMode, notify } = useApp();
  const [searchParams] = useSearchParams();
  const isAdmin = profile?.role === 'admin';
  const [loading, setLoading] = useState(true);
  const [updates, setUpdates] = useState<SystemUpdate[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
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
      // Non-blocking: keep UI responsive; will retry on next view.
      setReadIds((prev) => {
        const next = new Set(prev);
        next.delete(updateId);
        return next;
      });
      return;
    }
    window.dispatchEvent(new CustomEvent('system-update-read', { detail: { updateId } }));
  }, [readIds, session?.user.id]);

  useEffect(() => {
    if (loading) return;
    if (highlightId) {
      const target = updates.find((u) => u.id === highlightId && u.status === 'published');
      if (target) {
        void markRead(target.id);
        const el = document.getElementById(`update-${target.id}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    // Opening the updates page counts as viewing the latest published update.
    const latestPublished = updates.find((u) => u.status === 'published');
    if (latestPublished && !readIds.has(latestPublished.id)) {
      void markRead(latestPublished.id);
    }
  }, [highlightId, loading, markRead, readIds, updates]);

  const visibleUpdates = useMemo(() => {
    return updates.filter((u) => isAdmin || u.status === 'published');
  }, [isAdmin, updates]);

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
    await load();
  };

  return (
    <div className="animate-page-enter space-y-6">
      <PageHeader
        title="Atualizações"
        description="Novidades, melhorias e correções do Zuno."
        actions={isAdmin ? (
          <button onClick={openCreate} className="sigep-btn-primary">
            <Plus className="h-4 w-4" /> Nova atualização
          </button>
        ) : undefined}
      />

      {demoMode && (
        <div className="sigep-panel p-4 text-sm text-slate-600 dark:text-slate-300">
          O histórico de atualizações fica disponível no modo autenticado.
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><Spinner label="Carregando atualizações..." /></div>
      ) : visibleUpdates.length === 0 ? (
        <div className="sigep-panel flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-brand-500/25 bg-brand-500/10 text-brand-400">
            <Sparkles className="h-8 w-8" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">Nenhuma atualização publicada</h3>
          <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">Quando houver novidades no Zuno, elas aparecerão aqui.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleUpdates.map((u) => {
            const isPublished = u.status === 'published';
            const isRead = readIds.has(u.id);
            const isHighlighted = highlightId === u.id;
            return (
              <article
                key={u.id}
                id={`update-${u.id}`}
                className={cn(
                  'sigep-panel relative overflow-hidden p-5 sm:p-6',
                  isHighlighted && 'ring-1 ring-brand-500/40'
                )}
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/50 to-transparent" aria-hidden="true" />
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full border border-brand-500/25 bg-brand-500/10 px-2.5 py-1 text-[11px] font-semibold text-brand-300">
                        Versão {u.version}
                      </span>
                      {isPublished ? (
                        <Badge color="green">Publicado</Badge>
                      ) : (
                        <Badge color="amber">Rascunho</Badge>
                      )}
                      {isPublished && !isRead && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-brand-400" aria-hidden="true" />
                          Nova
                        </span>
                      )}
                    </div>
                    <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{u.title}</h2>
                    {u.description && (
                      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-300">{u.description}</p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3 className="h-3.5 w-3.5" />
                        {isPublished && u.published_at ? `Publicado em ${formatDateTime(u.published_at)}` : `Criado em ${formatDateTime(u.created_at)}`}
                      </span>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex shrink-0 items-center gap-2">
                      {u.status === 'draft' && (
                        <>
                          <button
                            onClick={() => void publishExisting(u)}
                            disabled={saving}
                            className="sigep-btn-ghost"
                            title="Publicar atualização"
                          >
                            <Send className="h-4 w-4" /> Publicar
                          </button>
                          <button onClick={() => openEdit(u)} className="sigep-btn-ghost" title="Editar rascunho">
                            <Pencil className="h-4 w-4" /> Editar
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 grid gap-5 md:grid-cols-3">
                  <SectionList title="Novas funcionalidades" items={u.features} icon={Sparkles} tone="brand" />
                  <SectionList title="Melhorias" items={u.improvements} icon={Rocket} tone="emerald" />
                  <SectionList title="Correções" items={u.fixes} icon={Wrench} tone="amber" />
                </div>

                {isPublished && !isRead && session && (
                  <div className="mt-5 border-t border-slate-200/80 pt-4 dark:border-white/[0.06]">
                    <button
                      onClick={() => void markRead(u.id)}
                      className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 transition-colors hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-300"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Marcar como lida
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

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
