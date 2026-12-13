import type { BillingConfig } from './config';

export interface AuthUser {
  id: string;
  email: string;
}

export async function getUserFromRequest(
  request: Request,
  config: BillingConfig
): Promise<AuthUser | null> {
  const authHeader = request.headers.get('authorization') ?? request.headers.get('Authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: config.supabaseServiceRoleKey,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { id?: string; email?: string };
  if (!data?.id || !data?.email) return null;
  return { id: data.id, email: data.email };
}

function serviceHeaders(
  config: BillingConfig,
  extra: Record<string, string> = {}
): Record<string, string> {
  return {
    apikey: config.supabaseServiceRoleKey,
    Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
    'content-type': 'application/json',
    ...extra,
  };
}

export async function selectOne<T>(
  config: BillingConfig,
  table: string,
  filterQuery: string,
  select = '*'
): Promise<T | null> {
  const sep = filterQuery ? '&' : '';
  const url = `${config.supabaseUrl}/rest/v1/${table}?select=${encodeURIComponent(select)}${sep}${filterQuery}&limit=1`;
  const res = await fetch(url, {
    method: 'GET',
    headers: serviceHeaders(config),
  });
  if (!res.ok) {
    throw new Error(`Supabase selectOne ${table} failed (${res.status})`);
  }
  const rows = (await res.json()) as T[];
  return rows[0] ?? null;
}

export async function insertRow<T>(
  config: BillingConfig,
  table: string,
  row: Record<string, unknown>
): Promise<{ status: number; data: T | null }> {
  const url = `${config.supabaseUrl}/rest/v1/${table}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: serviceHeaders(config, { Prefer: 'return=representation' }),
    body: JSON.stringify(row),
  });
  if (res.status === 409) {
    return { status: 409, data: null };
  }
  if (!res.ok) {
    throw new Error(`Supabase insert ${table} failed (${res.status})`);
  }
  const rows = (await res.json()) as T[];
  return { status: res.status, data: rows[0] ?? null };
}

export async function upsertRow<T>(
  config: BillingConfig,
  table: string,
  row: Record<string, unknown>,
  onConflict?: string
): Promise<T | null> {
  const qs = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
  const url = `${config.supabaseUrl}/rest/v1/${table}${qs}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: serviceHeaders(config, {
      Prefer: 'return=representation, resolution=merge-duplicates',
    }),
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    throw new Error(`Supabase upsert ${table} failed (${res.status})`);
  }
  const rows = (await res.json()) as T[];
  return rows[0] ?? null;
}

export async function updateRows<T>(
  config: BillingConfig,
  table: string,
  filterQuery: string,
  patch: Record<string, unknown>
): Promise<T[]> {
  const url = `${config.supabaseUrl}/rest/v1/${table}?${filterQuery}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: serviceHeaders(config, { Prefer: 'return=representation' }),
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    throw new Error(`Supabase update ${table} failed (${res.status})`);
  }
  return (await res.json()) as T[];
}
