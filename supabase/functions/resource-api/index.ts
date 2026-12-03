// @ts-ignore Deno resolves this URL import at runtime.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

type Account = {
  username: string;
  passwordSalt: string;
  passwordHash: string;
  role: 'admin' | 'lgu';
  agency: string;
};

type AppSession = {
  username: string;
  role: 'admin' | 'lgu';
  agency: string;
  exp: number;
};

type ActivityActor = {
  username: string;
  role: 'admin' | 'lgu' | 'viewer';
  agency: string;
};

async function recordActivity(
  actor: ActivityActor,
  event: { type: 'login' | 'equipment' | 'vehicle' | 'personnel' | 'acdv'; action: 'Logged In' | 'Added' | 'Updated' | 'Deleted'; name: string; agency: string },
) {
  const { error } = await supabase.from('activity_logs').insert({
    type: event.type,
    action: event.action,
    name: event.name,
    agency: event.agency,
    actor_username: actor.username,
    actor_role: actor.role,
    actor_agency: actor.agency,
  });
  if (error) throw error;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const agencies = new Set([
  'PDRRMO', 'ANTIPOLO', 'ANGONO', 'BARAS', 'BINANGONAN', 'CAINTA', 'CARDONA',
  'JALAJALA', 'MORONG', 'PILILLA', 'RODRIGUEZ', 'SAN_MATEO', 'TANAY', 'TAYTAY',
  'TERESA', 'BFP_RIZAL', 'PCG_RIZAL', 'IB_80TH', 'PNP_RIZAL', 'DPWH_DEO1',
  'DPWH_DEO2',
]);

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const encodeBase64Url = (value: Uint8Array) =>
  btoa(String.fromCharCode(...value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

const decodeBase64Url = (value: string) => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
};

async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const hash = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt: decodeBase64Url(salt),
    iterations: 210000,
  }, key, 256);
  return new Uint8Array(hash);
}

function hashesMatch(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

const getSigningKey = () => {
  const secret = Deno.env.get('APP_SESSION_SECRET');
  if (!secret || secret.length < 32) throw new Error('APP_SESSION_SECRET must contain at least 32 characters');
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
};

async function createSession(account: Account) {
  const session: AppSession = {
    username: account.username,
    role: account.role,
    agency: account.agency,
    exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60,
  };
  const header = encodeBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify(session)));
  const unsignedToken = `${header}.${payload}`;
  const signature = await crypto.subtle.sign('HMAC', await getSigningKey(), new TextEncoder().encode(unsignedToken));
  return `${unsignedToken}.${encodeBase64Url(new Uint8Array(signature))}`;
}

async function getSession(request: Request): Promise<AppSession | null> {
  const authorization = request.headers.get('Authorization');
  if (!authorization) return null;
  const [scheme, token] = authorization.split(' ');
  if (scheme !== 'Bearer' || !token || token === Deno.env.get('SUPABASE_ANON_KEY')) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const unsignedToken = `${parts[0]}.${parts[1]}`;
  const valid = await crypto.subtle.verify(
    'HMAC',
    await getSigningKey(),
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(unsignedToken),
  );
  if (!valid) throw new Response('Unauthorized', { status: 401 });

  const session = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]))) as AppSession;
  if (session.exp <= Math.floor(Date.now() / 1000) || !agencies.has(session.agency)) {
    throw new Response('Session expired or invalid', { status: 401 });
  }
  if (session.role !== 'admin' && session.role !== 'lgu') {
    throw new Response('Unauthorized', { status: 401 });
  }
  return session;
}

function assertCanWrite(session: AppSession | null, agency: string) {
  if (!session) throw new Response('Login required', { status: 401 });
  if (session.role === 'admin') return;
  if (session.agency !== agency) throw new Response('You may only change records for your own agency', { status: 403 });
}

function pickResourceFields(resource: string, item: Record<string, any>) {
  const columns: Record<string, string[]> = {
    equipment: ['name', 'type', 'quantity', 'condition', 'location', 'lat', 'lng', 'agency'],
    vehicle: ['plate_number', 'type', 'brand', 'model', 'capacity', 'quantity', 'condition', 'location', 'lat', 'lng', 'agency'],
    personnel: ['name', 'position', 'agency', 'contact', 'trainings', 'status', 'hadr_team'],
  };
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new Response('Invalid resource data', { status: 400 });
  }
  return Object.fromEntries(columns[resource]
    .filter(column => item[column] !== undefined)
    .map(column => [column, item[column]]));
}

function resourceActivityType(resource: string): 'equipment' | 'vehicle' | 'personnel' {
  if (resource === 'equipment' || resource === 'vehicle' || resource === 'personnel') return resource;
  throw new Response('Unknown resource type', { status: 400 });
}

function resourceActivityName(resource: string, row: Record<string, any>) {
  return resource === 'vehicle'
    ? `${row.brand ?? ''} ${row.model ?? ''}`.trim()
    : String(row.name ?? '').trim();
}

async function login(username: string, password: string) {
  let accounts: Account[];
  try {
    accounts = JSON.parse(Deno.env.get('APP_USERS_JSON') ?? '');
  } catch {
    throw new Error('APP_USERS_JSON is missing or invalid');
  }
  const account = accounts.find(user => user.username.toLowerCase() === username.trim().toLowerCase());
  if (!account || !['admin', 'lgu'].includes(account.role) || !agencies.has(account.agency)) {
    throw new Response('Invalid username or password', { status: 401 });
  }
  const submittedHash = await hashPassword(password.trim(), account.passwordSalt);
  if (!hashesMatch(submittedHash, decodeBase64Url(account.passwordHash))) {
    throw new Response('Invalid username or password', { status: 401 });
  }
  const token = await createSession(account);
  await recordActivity(account, {
    type: 'login',
    action: 'Logged In',
    name: account.username,
    agency: account.agency,
  });
  return {
    token,
    user: { username: account.username, role: account.role, agency: account.agency },
  };
}

async function fetchResource(table: string, session: AppSession | null, agencyCode?: string) {
  let query = supabase.from(table).select('*').order('created_at', { ascending: false });
  const agencyFilter = agencyCode ?? (session?.role === 'lgu' ? session.agency : undefined);
  if (agencyFilter) query = query.eq('agency', agencyFilter);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

async function fetchACDV(session: AppSession | null, agencyCode?: string) {
  let query = supabase
    .from('acdv')
    .select('*, acdv_personnel (*)')
    .order('created_at', { ascending: false });
  const agencyFilter = agencyCode ?? (session?.role === 'lgu' ? session.agency : undefined);
  if (agencyFilter) query = query.eq('registered_lgu', agencyFilter);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

async function handleResourceAction(action: string, body: Record<string, any>, session: AppSession | null) {
  const resources: Record<string, string> = {
    equipment: 'equipment',
    vehicle: 'vehicles',
    personnel: 'personnel',
  };
  if (action === 'fetch-activity-logs') {
    const logs: any[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      let query = supabase
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (session?.role === 'lgu') query = query.eq('actor_agency', session.agency);
      const { data, error } = await query;
      if (error) throw error;
      const page = data ?? [];
      logs.push(...page);
      if (page.length < pageSize) return logs;
    }
  }
  if (action === 'record-viewer-login') {
    if (session) throw new Response('Viewer login action is only for public viewer sessions', { status: 403 });
    const viewer: ActivityActor = { username: 'Viewer', role: 'viewer', agency: 'PDRRMO' };
    await recordActivity(viewer, {
      type: 'login',
      action: 'Logged In',
      name: viewer.username,
      agency: viewer.agency,
    });
    return { success: true };
  }
  if (action === 'fetch-downloads') {
    const agencyCode = body.agency === undefined || body.agency === 'all' ? undefined : body.agency;
    if (agencyCode !== undefined && (typeof agencyCode !== 'string' || !agencies.has(agencyCode))) {
      throw new Response('Invalid agency', { status: 400 });
    }
    const [equipment, vehicles, personnel, acdvData] = await Promise.all([
      fetchResource(resources.equipment, session, agencyCode),
      fetchResource(resources.vehicle, session, agencyCode),
      fetchResource(resources.personnel, session, agencyCode),
      fetchACDV(session, agencyCode),
    ]);
    return { equipment, vehicles, personnel, acdvData };
  }
  const [, operation, resource] = action.match(/^(fetch|insert|update|delete)-(equipment|vehicle|personnel|acdv)$/) ?? [];
  if (!resource || !operation) throw new Response('Unknown action', { status: 400 });
  if (operation === 'fetch') {
    const agencyCode = body.agency === undefined || body.agency === 'all' ? undefined : body.agency;
    if (agencyCode !== undefined && (typeof agencyCode !== 'string' || !agencies.has(agencyCode))) {
      throw new Response('Invalid agency', { status: 400 });
    }
    if (resource === 'acdv') return fetchACDV(session, agencyCode);
    return fetchResource(resources[resource], session, agencyCode);
  }
  if (!session) throw new Response('Login required', { status: 401 });

  if (resource === 'acdv') {
    if (operation === 'insert') {
      const item = body.item;
      assertCanWrite(session, item.registeredLGU);
      const { data: organization, error } = await supabase.from('acdv').insert({
        organization_name: item.organizationName,
        office_address: item.officeAddress,
        registered_lgu: item.registeredLGU,
      }).select().single();
      if (error) throw error;
      if (item.personnel.length) {
        const { data: members, error: memberError } = await supabase.from('acdv_personnel').insert(
          item.personnel.map((member: any) => ({
            acdv_id: organization.id,
            name: member.name,
            age: member.age,
            gender: member.gender,
            address: member.address,
          })),
        ).select();
        if (memberError) {
          await supabase.from('acdv').delete().eq('id', organization.id);
          throw memberError;
        }
        organization.acdv_personnel = members;
      } else {
        organization.acdv_personnel = [];
      }
      await recordActivity(session, {
        type: 'acdv',
        action: 'Added',
        name: organization.organization_name,
        agency: organization.registered_lgu,
      });
      return organization;
    }

    const { data: current, error: fetchError } = await supabase
      .from('acdv').select('id, registered_lgu, organization_name').eq('id', body.id).single();
    if (fetchError) throw fetchError;
    assertCanWrite(session, current.registered_lgu);
    if (operation === 'delete') {
      const { error } = await supabase.from('acdv').delete().eq('id', body.id);
      if (error) throw error;
      await recordActivity(session, {
        type: 'acdv',
        action: 'Deleted',
        name: current.organization_name,
        agency: current.registered_lgu,
      });
      return { success: true };
    }

    const item = body.item;
    assertCanWrite(session, item.registeredLGU);
    const { data: organization, error } = await supabase.from('acdv').update({
      organization_name: item.organizationName,
      office_address: item.officeAddress,
      registered_lgu: item.registeredLGU,
    }).eq('id', item.id).select().single();
    if (error) throw error;
    const { error: deleteError } = await supabase.from('acdv_personnel').delete().eq('acdv_id', item.id);
    if (deleteError) throw deleteError;
    if (item.personnel.length) {
      const { data: members, error: memberError } = await supabase.from('acdv_personnel').insert(
        item.personnel.map((member: any) => ({
          acdv_id: item.id,
          name: member.name,
          age: member.age,
          gender: member.gender,
          address: member.address,
        })),
      ).select();
      if (memberError) throw memberError;
      organization.acdv_personnel = members;
    } else {
      organization.acdv_personnel = [];
    }
    await recordActivity(session, {
      type: 'acdv',
      action: 'Updated',
      name: organization.organization_name,
      agency: organization.registered_lgu,
    });
    return organization;
  }

  const table = resources[resource];
  if (operation === 'insert') {
    const item = pickResourceFields(resource, body.item);
    assertCanWrite(session, item.agency);
    const { data, error } = await supabase.from(table).insert(item).select().single();
    if (error) throw error;
    await recordActivity(session, {
      type: resourceActivityType(resource),
      action: 'Added',
      name: resourceActivityName(resource, data),
      agency: data.agency,
    });
    return data;
  }

  const currentFields = resource === 'vehicle' ? 'id, agency, brand, model' : 'id, agency, name';
  const { data: current, error: fetchError } = await supabase
    .from(table).select(currentFields).eq('id', body.id ?? body.item.id).single();
  if (fetchError) throw fetchError;
  assertCanWrite(session, current.agency);
  if (operation === 'delete') {
    const { error } = await supabase.from(table).delete().eq('id', current.id);
    if (error) throw error;
    await recordActivity(session, {
      type: resourceActivityType(resource),
      action: 'Deleted',
      name: resourceActivityName(resource, current),
      agency: current.agency,
    });
    return { success: true };
  }

  const item = pickResourceFields(resource, body.item);
  assertCanWrite(session, item.agency);
  const { data, error } = await supabase.from(table).update(item).eq('id', current.id).select().single();
  if (error) throw error;
  await recordActivity(session, {
    type: resourceActivityType(resource),
    action: 'Updated',
    name: resourceActivityName(resource, data),
    agency: data.agency,
  });
  return data;
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  try {
    const body = await request.json();
    if (body.action === 'health') {
      const { error } = await supabase.from('equipment').select('id').limit(1);
      if (error) throw error;
      return jsonResponse({ ok: true });
    }
    if (body.action === 'login') {
      return jsonResponse(await login(String(body.username ?? ''), String(body.password ?? '')));
    }

    const session = await getSession(request);
    const isReadAction = String(body.action ?? '').startsWith('fetch-');
    const isViewerLogin = body.action === 'record-viewer-login';
    if (!session && !isReadAction && !isViewerLogin) throw new Response('Login required', { status: 401 });
    return jsonResponse(await handleResourceAction(String(body.action ?? ''), body, session));
  } catch (error) {
    if (error instanceof Response) return jsonResponse({ error: await error.text() }, error.status);
    console.error('Resource API request failed:', error);
    return jsonResponse({ error: 'Request failed' }, 500);
  }
});
