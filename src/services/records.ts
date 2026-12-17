import type { Category, Client, Segment } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { demoInsert } from '@/lib/demoStore';
import { logAction } from '@/services/audit';

export interface QuickClientInput {
  name: string;
  phone: string;
  email: string;
}

export interface CreateRecordOptions {
  demoMode: boolean;
  userEmail: string;
  existingNames: string[];
}

export class DuplicateNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateNameError';
  }
}

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('pt-BR');
}

function assertNoDuplicateName(existingNames: string[], name: string, message: string): void {
  const normalized = normalizeName(name);
  if (existingNames.some((existing) => normalizeName(existing) === normalized)) {
    throw new DuplicateNameError(message);
  }
}

function errorMessage(error: { message?: string }, fallback: string): string {
  return error.message || fallback;
}

function supabaseError(error: { code?: string; message?: string }, entityLabel: string, duplicateMessage: string): Error {
  if (error.code === '23505') return new DuplicateNameError(duplicateMessage);
  return new Error(errorMessage(error, `Não foi possível cadastrar ${entityLabel}.`));
}

export async function createClientRecord(
  input: QuickClientInput,
  options: CreateRecordOptions,
): Promise<Client> {
  const name = input.name.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  const duplicateMessage = 'Já existe um cliente com este nome.';

  assertNoDuplicateName(options.existingNames, name, duplicateMessage);

  if (options.demoMode) {
    return demoInsert<Client>('clients', {
      id: crypto.randomUUID(),
      name,
      document: '',
      phone,
      email,
      address: '',
      notes: '',
      active: true,
      created_at: new Date().toISOString(),
    });
  }

  const { data, error } = await supabase
    .from('clients')
    .insert({ name, phone, email })
    .select('*')
    .single();

  if (error) throw supabaseError(error, 'o cliente', duplicateMessage);
  if (!data) throw new Error('Não foi possível cadastrar o cliente.');

  const created = data as Client;
  await logAction('create', 'client', created.id, { name: created.name, quick_create: true }, options.userEmail);
  return created;
}

export async function createCategoryRecord(
  nameInput: string,
  options: CreateRecordOptions,
): Promise<Category> {
  const name = nameInput.trim();
  const duplicateMessage = 'Já existe uma categoria com este nome.';

  assertNoDuplicateName(options.existingNames, name, duplicateMessage);

  if (options.demoMode) {
    return demoInsert<Category>('categories', {
      id: crypto.randomUUID(),
      name,
      description: '',
      active: true,
      created_at: new Date().toISOString(),
    });
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({ name, description: '', active: true })
    .select('*')
    .single();

  if (error) throw supabaseError(error, 'a categoria', duplicateMessage);
  if (!data) throw new Error('Não foi possível cadastrar a categoria.');

  const created = data as Category;
  await logAction('create', 'category', created.id, { name: created.name, quick_create: true }, options.userEmail);
  return created;
}

export async function createSegmentRecord(
  nameInput: string,
  options: CreateRecordOptions,
): Promise<Segment> {
  const name = nameInput.trim();
  const duplicateMessage = 'Já existe um segmento com este nome.';

  assertNoDuplicateName(options.existingNames, name, duplicateMessage);

  if (options.demoMode) {
    return demoInsert<Segment>('segments', {
      id: crypto.randomUUID(),
      name,
      description: '',
      active: true,
      created_at: new Date().toISOString(),
    });
  }

  const { data, error } = await supabase
    .from('segments')
    .insert({ name, description: '', active: true })
    .select('*')
    .single();

  if (error) throw supabaseError(error, 'o segmento', duplicateMessage);
  if (!data) throw new Error('Não foi possível cadastrar o segmento.');

  const created = data as Segment;
  await logAction('create', 'segment', created.id, { name: created.name, quick_create: true }, options.userEmail);
  return created;
}
