import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Max-Age': '86400',
};

const ROLES = ['admin', 'manager', 'operator'] as const;
type Role = (typeof ROLES)[number];
type Action = 'create' | 'set-role' | 'set-active';

interface CreateUserBody {
  action?: Action;
  email?: unknown;
  password?: unknown;
  name?: unknown;
  role?: unknown;
  userId?: unknown;
  id?: unknown;
  active?: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function error(message: string, status = 400): Response { return json({ error: message }, status); }
function isRole(value: unknown): value is Role { return typeof value === 'string' && (ROLES as readonly string[]).includes(value); }
function isEmail(value: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }

function adminClient() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceRoleKey) throw new Error('Supabase server credentials are not configured');
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function callerIsAdmin(req: Request, admin: ReturnType<typeof adminClient>): Promise<boolean> {
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ') || authHeader.length <= 7) return false;
  const token = authHeader.slice(7);
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  if (!supabaseUrl || !supabaseAnonKey || !token) return false;

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) return false;

  const { data: profile } = await admin
    .from('profiles')
    .select('role, active')
    .eq('id', userData.user.id)
    .maybeSingle();
  return !!profile && profile.role === 'admin' && profile.active === true;
}

function authCreateError(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes('already') || normalized.includes('duplicate') || normalized.includes('registered')) return 'Já existe um usuário com este e-mail.';
  if (normalized.includes('database error creating new user')) return 'Não foi possível criar o perfil do usuário no banco. Verifique o trigger handle_new_user e os privilégios no Supabase. ' + message;
  return message || 'Não foi possível criar o usuário.';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const admin = adminClient();

    // GET reports whether bootstrap is needed; kept for diagnostics but requires an authenticated admin.
    if (req.method === 'GET') {
      if (!(await callerIsAdmin(req, admin))) return error('Somente administradores podem acessar esta operação', 403);
      const { count, error: countError } = await admin.from('profiles').select('id', { count: 'exact', head: true });
      if (countError) return error(countError.message, 500);
      return json({ hasUsers: (count ?? 0) > 0 });
    }

    if (req.method !== 'POST') return error('Método não permitido', 405);

    const body = await req.json().catch(() => null) as CreateUserBody | null;
    if (!body) return error('Corpo JSON inválido');
    const action: Action = body.action ?? 'create';

    if (!['create', 'set-role', 'set-active'].includes(action)) return error('Ação inválida');

    if (action === 'set-role') {
      if (!(await callerIsAdmin(req, admin))) return error('Somente administradores podem alterar permissões', 403);
      const userId = typeof body.userId === 'string' ? body.userId : typeof body.id === 'string' ? body.id : '';
      if (!userId) return error('Usuário não informado');
      if (!isRole(body.role)) return error('Perfil de acesso inválido');
      const { data, error: updateError } = await admin.from('profiles').update({ role: body.role }).eq('id', userId).select('id').maybeSingle();
      if (updateError) return error(updateError.message, 400);
      if (!data) return error('Usuário não encontrado', 404);
      return json({ user: { id: data.id } });
    }

    if (action === 'set-active') {
      if (!(await callerIsAdmin(req, admin))) return error('Somente administradores podem gerenciar usuários', 403);
      const userId = typeof body.userId === 'string' ? body.userId : typeof body.id === 'string' ? body.id : '';
      if (!userId) return error('Usuário não informado');
      if (typeof body.active !== 'boolean') return error('Status inválido');
      const { data, error: updateError } = await admin.from('profiles').update({ active: body.active }).eq('id', userId).select('id').maybeSingle();
      if (updateError) return error(updateError.message, 400);
      if (!data) return error('Usuário não encontrado', 404);
      return json({ user: { id: data.id } });
    }

    // CREATE
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const role: Role = isRole(body.role) ? body.role : 'operator';
    if (!isEmail(email)) return error('Informe um e-mail válido.');
    if (password.length < 6) return error('A senha deve ter pelo menos 6 caracteres.');

    const { count, error: countError } = await admin.from('profiles').select('id', { count: 'exact', head: true });
    if (countError) return error(countError.message, 500);
    const isFirstUser = (count ?? 0) === 0;
    const callerAdmin = isFirstUser ? false : await callerIsAdmin(req, admin);

    // No public registration. The only exception is explicit server-side bootstrap
    // when the installation has no profile yet; account creation in the UI remains admin-only.
    if (!isFirstUser && !callerAdmin) return error('Somente administradores podem criar usuários', 403);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: name || email.split('@')[0] },
    });
    if (createError) return error(authCreateError(createError.message), 400);
    if (!created.user) return error('Supabase não retornou o usuário criado.', 500);

    // handle_new_user creates the linked profile. Set name + requested role explicitly.
    const profileUpdate: { name: string; role: Role } = {
      name: name || email.split('@')[0],
      role: isFirstUser ? 'admin' : role,
    };
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .update(profileUpdate)
      .eq('id', created.user.id)
      .select('id, name, email, role, active')
      .maybeSingle();
    if (profileError || !profile) {
      // Auth user was created, but its profile was not associated/updated.
      // Do not silently report success. Include enough context for an administrator to repair.
      return error('Usuário criado no Auth, mas falha ao associar/atualizar perfil: ' + (profileError?.message ?? 'perfil não encontrado'), 500);
    }

    return json({ user: { id: created.user.id } });
  } catch (err) {
    console.error('create-user error', err instanceof Error ? err.message : err);
    return error(err instanceof Error ? err.message : 'Erro interno', 500);
  }
});
