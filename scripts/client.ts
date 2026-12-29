import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import type { Database, Json } from '../packages/core/src/database.types.ts';
import { asObject } from '../packages/core/src/json.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function supabaseJson(args: string[]): Json {
  const out = execFileSync('supabase', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out) as Json;
}

function stringField(obj: ReturnType<typeof asObject>, field: string): string | null {
  const value = obj?.[field];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function localCredentials(): { url: string; key: string } {
  const status = asObject(supabaseJson(['status', '-o', 'json']));
  const url = stringField(status, 'API_URL');
  const key = stringField(status, 'SECRET_KEY') ?? stringField(status, 'SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('local Supabase is not running (run `supabase start`)');
  return { url, key };
}

function prodCredentials(): { url: string; key: string } {
  const refPath = 'supabase/.temp/project-ref';
  if (!existsSync(refPath)) throw new Error('no linked Supabase project (run `supabase link`)');
  const ref = readFileSync(refPath, 'utf8').trim();
  const raw = supabaseJson(['projects', 'api-keys', '--reveal', '--output', 'json']);
  const entries = Array.isArray(raw) ? raw.map(asObject) : [];
  const secret =
    entries.find((e) => stringField(e, 'type') === 'secret') ??
    entries.find((e) => stringField(e, 'name') === 'service_role');
  const key = stringField(secret ?? null, 'api_key');
  if (!key) throw new Error('could not read secret API key from Supabase CLI');
  return { url: `https://${ref}.supabase.co`, key };
}

export function cliDb(prod = process.argv.includes('--prod')): SupabaseClient<Database> {
  const envUrl = process.env.SUPABASE_URL;
  const envKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const { url, key } = envUrl && envKey ? { url: envUrl, key: envKey } : prod ? prodCredentials() : localCredentials();
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}
