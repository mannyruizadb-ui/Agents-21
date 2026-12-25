import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../src/types/database';
import { localStack } from './localStack';

// Test accounts and a little plant activity on top of supabase/seed.sql, so every screen renders
// real rows: a washer running, one down, queue items, estimates, tasks and a load-out. Safe to run
// again (users are reused, writes use fixed client ids). Local stack only (see localStack.ts).

export const PASSWORD = 'a11y-local-password-1';
export const USERS = {
  owner: 'a11yowner',
  manager: 'a11ymanager',
  newbie: 'a11ynewbie', // still on a temporary password → the change-password screen
} as const;
export const STAFF_NAME = 'A11y Entry';
export const STAFF_PIN = '4821';

const email = (username: string) => `${username}@accounts.adbheadquarters.com`;
const uuid = (n: number) => `a11e0000-0000-4000-8000-${String(n).padStart(12, '0')}`;

type Db = SupabaseClient<Database>;

/** The data of a Supabase call; throws on an error. (Calls that return nothing give null.) */
function must<R extends { data: unknown; error: { message: string } | null }>(
  result: R,
  what: string,
): NonNullable<Extract<R, { error: null }>['data']> {
  if (result.error) throw new Error(`fixture: ${what}: ${result.error.message}`);
  return result.data as NonNullable<Extract<R, { error: null }>['data']>;
}

/** The value, or a clear failure when the seed or fixture does not hold what the test needs. */
export function found<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`fixture: missing ${what}`);
  return value;
}

async function signedIn(username: string): Promise<Db> {
  const { url, publishableKey } = localStack();
  const client = createClient<Database>(url, publishableKey, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({
    email: email(username),
    password: PASSWORD,
  });
  if (error) throw new Error(`fixture: sign in ${username}: ${error.message}`);
  return client;
}

export async function seedFixture(): Promise<void> {
  const { url, serviceRoleKey } = localStack();
  const admin = createClient<Database>(url, serviceRoleKey, { auth: { persistSession: false } });

  const plant = must(await admin.from('plants').select('id, org_id').single(), 'plant');
  const scope = { org_id: plant.org_id, plant_id: plant.id };

  const existing = must(await admin.auth.admin.listUsers({ perPage: 200 }), 'list users');
  const ids: Record<string, string> = {};
  for (const [role, username] of Object.entries(USERS)) {
    let user = existing.users.find((u) => u.email === email(username));
    if (!user) {
      user = must(
        await admin.auth.admin.createUser({
          email: email(username),
          password: PASSWORD,
          email_confirm: true,
          app_metadata: role === 'newbie' ? { must_change_password: true } : {},
        }),
        `create ${username}`,
      ).user;
    }
    ids[role] = user.id;
    must(
      await admin
        .from('profiles')
        .upsert({ user_id: user.id, full_name: `Test ${role}`, language: 'en' }),
      `profile ${username}`,
    );
    const has = must(
      await admin.from('memberships').select('id').eq('user_id', user.id),
      'membership read',
    );
    if (has.length === 0) {
      must(
        await admin.from('memberships').insert({
          user_id: user.id,
          org_id: plant.org_id,
          plant_id: role === 'owner' ? null : plant.id,
          role: role === 'owner' ? 'owner' : 'manager',
          notify_machine_down: true,
        }),
        `membership ${username}`,
      );
    }
  }

  // One entry-staff person with a PIN (estimates).
  let staffId: string | undefined = (
    await admin.from('entry_staff').select('id').eq('display_name', STAFF_NAME).maybeSingle()
  ).data?.id;
  const owner = await signedIn(USERS.owner);
  if (!staffId) {
    staffId = must(
      await owner
        .from('entry_staff')
        .insert({ ...scope, display_name: STAFF_NAME })
        .select('id')
        .single(),
      'staff insert',
    ).id;
    must(await owner.rpc('set_staff_pin', { p_staff_id: staffId, p_pin: STAFF_PIN }), 'staff pin');
  }

  const areas = must(await admin.from('areas').select('id, kind'), 'areas');
  const washroom = found(
    areas.find((a) => a.kind === 'washroom'),
    'washroom area',
  ).id;
  const machines = must(await admin.from('machines').select('id, name'), 'machines');
  const machine = (name: string) =>
    found(
      machines.find((m) => m.name === name),
      name,
    ).id;
  const groups = must(await admin.from('wash_groups').select('id, name'), 'groups');
  const group = (name: string) =>
    found(
      groups.find((g) => g.name === name),
      name,
    ).id;

  // Queue: a rush item, a rewash, one pinned to a washer, and two plain ones.
  const queue = [
    { n: 1, name: 'Black mats', qty: 4, rush: true },
    { n: 2, name: 'Kitchen towels', qty: 2, rewash: true },
    { n: 3, name: 'Colored mats', qty: 1, washer: 'Washer 3' },
    { n: 4, name: 'Microfiber towels', qty: 3 },
    { n: 5, name: 'City & Brito mats', qty: 2 },
  ];
  for (const q of queue) {
    must(
      await owner.rpc('create_queue_item', {
        p_area_id: washroom,
        p_wash_group_id: group(q.name),
        p_qty: q.qty,
        p_unit: 'load',
        p_client_id: uuid(100 + q.n),
        p_is_rush: q.rush ?? false,
        p_is_rewash: q.rewash ?? false,
        ...(q.washer ? { p_assigned_machine_id: machine(q.washer) } : {}),
      }),
      `queue ${q.name}`,
    );
  }

  // Washers 4 (a washer tile) and the boiler (the "other machines down" strip) are out of service.
  for (const [n, name, code] of [
    [1, 'Washer 4', 'wont_start'],
    [2, 'Boiler', 'leaking'],
  ] as const) {
    must(
      await owner.rpc('set_machine_status', {
        p_machine_id: machine(name),
        p_status: 'down',
        p_client_id: uuid(200 + n),
        p_reason_code: code,
      }),
      `down ${name}`,
    );
  }

  // Washer 1 is running; washer 2 was started long enough ago to be ready to unload. Cycles are
  // not reused across runs more than a few hours apart, so only add them when none are recent.
  const since = new Date(Date.now() - 20 * 60_000).toISOString();
  const recent = must(
    await admin.from('washer_cycles').select('id').gte('started_at', since).limit(1),
    'cycles',
  );
  if (recent.length === 0) {
    must(
      await owner.rpc('start_washer_load', {
        p_machine_id: machine('Washer 1'),
        p_client_id: crypto.randomUUID(),
        p_wash_group_id: group('Dust & wet mops'),
      }),
      'start washer 1',
    );
    must(
      await owner.rpc('start_washer_load', {
        p_machine_id: machine('Washer 2'),
        p_client_id: crypto.randomUUID(),
        p_wash_group_id: group('Black mats'),
        p_tapped_at: new Date(Date.now() - 29 * 60_000).toISOString(),
      }),
      'start washer 2',
    );
  }

  // Estimates.
  const sessionId = must(
    await owner.rpc('start_staff_session', { p_staff_id: staffId, p_pin: STAFF_PIN }),
    'staff session',
  ).staff_session_id;
  if (!sessionId) throw new Error('fixture: the PIN was refused');
  for (const [n, name, qty] of [
    [1, 'Black mats', 3],
    [2, 'Kitchen towels', 2.5],
  ] as const) {
    must(
      await owner.rpc('record_soil_estimate', {
        p_wash_group_id: group(name),
        p_qty: qty,
        p_unit: 'load',
        p_client_id: uuid(300 + n),
        p_staff_session_id: sessionId,
      }),
      `estimate ${name}`,
    );
  }

  // Fix a washer load: a load added by hand on Washer 3 and then removed (shown struck through).
  const added = must(
    await owner.rpc('add_missed_washer_load', {
      p_staff_session_id: sessionId,
      p_machine_id: machine('Washer 3'),
      p_wash_group_id: group('Colored mats'),
      p_started_at: new Date(Date.now() - 40 * 60_000).toISOString(),
      p_is_rewash: false,
      p_client_id: uuid(501),
    }),
    'missed load',
  );
  must(
    await owner.rpc('void_washer_load', {
      p_staff_session_id: sessionId,
      p_cycle_id: found(added.cycle_id, 'missed load id'),
      p_reason: 'Wrong washer',
    }),
    'void missed load',
  );

  // Tasks to the manager: one open, one done.
  for (const [n, body] of [
    [1, 'Check all parked trucks'],
    [2, 'Count the clean mats on the dock'],
  ] as const) {
    must(
      await owner.rpc('create_task', {
        p_plant_id: plant.id,
        p_body: body,
        p_client_id: uuid(400 + n),
        p_assignee_user_id: found(ids.manager, 'manager id'),
      }),
      `task ${n}`,
    );
  }
  const manager = await signedIn(USERS.manager);
  const done = must(
    await admin.from('tasks').select('id').eq('client_id', uuid(402)).single(),
    'task read',
  );
  must(await manager.rpc('complete_task', { p_task_id: done.id, p_note: 'Done' }), 'complete task');

  // Today's load-out: the first item and a special line on every route.
  const board = must(
    await owner.rpc('get_load_out_board', { p_plant_id: plant.id }),
    'load-out board',
  ) as unknown as { load_date: string };
  const weekday = new Date(`${board.load_date}T12:00:00Z`).getUTCDay();
  const routes = must(await admin.from('routes').select('id, days_of_week'), 'routes').filter((r) =>
    r.days_of_week.includes(weekday),
  );
  const item = must(
    await admin.from('item_types').select('id').ilike('name', '%sheet%').limit(1),
    'sheet item',
  )[0];
  for (const route of routes) {
    for (const line of [
      { p_item_type_id: found(item, 'sheet item').id },
      { p_special_text: 'Extra soil bags' },
    ]) {
      must(
        await owner.rpc('set_load_out_line', {
          p_plant_id: plant.id,
          p_load_date: board.load_date,
          p_route_id: route.id,
          p_qty: 12,
          ...line,
        }),
        'load-out line',
      );
    }
  }
}
