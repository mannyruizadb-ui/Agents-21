import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../src/types/database';
import { localStack } from './localStack';

// Made-up LOCAL accounts and a little plant activity on top of supabase/seed.sql, so every screen
// renders real rows: a washer running, two machines down, queue items, estimates, tasks, a
// load-out and finished goods. Safe to run again (users are reused, writes use fixed client ids).

export const PASSWORD = 'a11y-local-password-1';
export const USERS = {
  owner: { username: 'a11yowner', language: 'en', role: 'owner' },
  manager: { username: 'a11ymanager', language: 'en', role: 'manager' },
  // Spanish labels are longer; the profile language is what the app applies.
  managerEs: { username: 'a11ymanageres', language: 'es', role: 'manager' },
} as const;
export type Role = keyof typeof USERS;

const email = (username: string) => `${username}@accounts.adbheadquarters.com`;
const uuid = (n: number) => `a11e0000-0000-4000-8000-${String(n).padStart(12, '0')}`;

type Db = SupabaseClient<Database>;

function must<R extends { data: unknown; error: { message: string } | null }>(
  result: R,
  what: string,
): NonNullable<Extract<R, { error: null }>['data']> {
  if (result.error) throw new Error(`fixture: ${what}: ${result.error.message}`);
  return result.data as NonNullable<Extract<R, { error: null }>['data']>;
}

function found<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`fixture: missing ${what}`);
  return value;
}

/** A client signed in through the app's own sign-in function (the stored password is peppered). */
async function signedIn(username: string): Promise<Db> {
  const { url, publishableKey } = localStack();
  const res = await fetch(`${url}/functions/v1/sign-in`, {
    method: 'POST',
    headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`fixture: sign in ${username}: ${res.status} ${await res.text()}`);
  const session = (await res.json()) as { access_token: string; refresh_token: string };
  const client = createClient<Database>(url, publishableKey, { auth: { persistSession: false } });
  const { error } = await client.auth.setSession(session);
  if (error) throw new Error(`fixture: session ${username}: ${error.message}`);
  return client;
}

/**
 * Shifts follow the real clock, and there are none on a holiday or between shifts. Screens that need
 * a current shift (finished goods, manager washer fixes) get a local one. Returns the running
 * instance's shift id (managers are ticked onto it: they fix only their own running shift).
 */
async function ensureCurrentShift(admin: Db, areaId: string): Promise<string> {
  const now = Date.now();
  const iso = (t: number) => new Date(t).toISOString();
  const near = must(
    await admin
      .from('shift_instances')
      .select('shift_id, starts_at, ends_at')
      .eq('area_id', areaId)
      .is('skipped_at', null)
      .gte('ends_at', iso(now - 3_600_000))
      .lte('starts_at', iso(now + 3 * 3_600_000)),
    'shift instances',
  );
  const span = near.map((s) => ({
    shiftId: s.shift_id,
    from: Date.parse(s.starts_at),
    to: Date.parse(s.ends_at),
  }));
  const running = span.find((s) => s.from <= now && s.to > now);
  if (running) return running.shiftId;
  const from = Math.max(now - 3_600_000, ...span.filter((s) => s.to <= now).map((s) => s.to));
  const to = Math.min(now + 3 * 3_600_000, ...span.filter((s) => s.from > now).map((s) => s.from));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now);
  const shift = must(
    await admin.from('shifts').select('id, org_id, plant_id, area_id').eq('area_id', areaId),
    'shifts',
  )[0];
  const s = found(shift, 'a shift');
  must(
    await admin.from('shift_instances').upsert(
      {
        org_id: s.org_id,
        plant_id: s.plant_id,
        area_id: s.area_id,
        shift_id: s.id,
        business_date: today,
        production_date: today,
        starts_at: iso(from),
        ends_at: iso(to),
      },
      { onConflict: 'shift_id,business_date' },
    ),
    'current shift',
  );
  return s.id;
}

export interface Fixture {
  washer: string;
  idleWasher: string;
  washroomArea: string;
  finishingArea: string;
  /** localStorage value that makes a browser the shared plant iPad. */
  sharedDevice: string;
}

export async function seedFixture(): Promise<Fixture> {
  const { url, serviceRoleKey } = localStack();
  const admin = createClient<Database>(url, serviceRoleKey, { auth: { persistSession: false } });

  const plant = must(await admin.from('plants').select('id, org_id').single(), 'plant');
  const existing = must(await admin.auth.admin.listUsers({ perPage: 200 }), 'list users');
  const ids = {} as Record<Role, string>;
  for (const [key, account] of Object.entries(USERS)) {
    let user = existing.users.find((u) => u.email === email(account.username));
    if (!user) {
      user = must(
        await admin.auth.admin.createUser({
          email: email(account.username),
          password: PASSWORD,
          email_confirm: true,
        }),
        `create ${account.username}`,
      ).user;
    }
    ids[key as Role] = user.id;
    must(
      await admin.from('profiles').upsert({
        user_id: user.id,
        full_name: `Test ${account.role} with a long name (${account.language})`,
        language: account.language,
      }),
      `profile ${account.username}`,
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
          plant_id: account.role === 'owner' ? null : plant.id,
          role: account.role,
          notify_machine_down: true,
        }),
        `membership ${account.username}`,
      );
    }
  }

  const areas = must(await admin.from('areas').select('id, kind'), 'areas');
  const area = (kind: 'washroom' | 'finishing') =>
    found(
      areas.find((a) => a.kind === kind),
      `${kind} area`,
    ).id;
  const runningShifts = [
    await ensureCurrentShift(admin, area('washroom')),
    await ensureCurrentShift(admin, area('finishing')),
  ];
  // Owner 2026-12-26/31: a manager fixes entries only on a running shift ticked in People.
  const managerMemberships = must(
    await admin
      .from('memberships')
      .select('id')
      .in('user_id', [ids.manager, ids.managerEs])
      .eq('role', 'manager'),
    'manager memberships',
  );
  for (const m of managerMemberships) {
    for (const shiftId of runningShifts) {
      must(
        await admin.from('manager_shift_assignments').upsert(
          {
            org_id: plant.org_id,
            plant_id: plant.id,
            membership_id: m.id,
            shift_id: shiftId,
            active: true,
          },
          { onConflict: 'membership_id,shift_id' },
        ),
        'manager shift',
      );
    }
  }

  const machines = must(await admin.from('machines').select('id, name'), 'machines');
  const machine = (name: string) =>
    found(
      machines.find((m) => m.name === name),
      name,
    ).id;
  const groups = must(
    await admin.from('wash_groups').select('id, name').is('customer_id', null),
    'groups',
  );
  const group = (name: string) =>
    found(
      groups.find((g) => g.name === name),
      name,
    ).id;

  const owner = await signedIn(USERS.owner.username);
  const manager = await signedIn(USERS.manager.username);

  // Queue: a rush item, a rewash, one pinned to a washer, and two plain ones.
  const queue = [
    { n: 1, name: 'Black mats', qty: 4, rush: true },
    { n: 2, name: 'Kitchen towels', qty: 2, rewash: true },
    { n: 3, name: 'Colored mats', qty: 1, washer: 'Washer 3' },
    { n: 4, name: 'Microfiber towels', qty: 3 },
    { n: 5, name: 'Brito mats', qty: 2 },
  ];
  for (const q of queue) {
    must(
      await owner.rpc('create_queue_item', {
        p_area_id: area('washroom'),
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

  // Washer 1 running, washer 2 ready to unload. A rerun within two hours keeps the earlier loads.
  const since = new Date(Date.now() - 2 * 3_600_000).toISOString();
  for (const [name, groupName, ago] of [
    ['Washer 1', 'Dust & wet mops', 0],
    ['Washer 2', 'Black mats', 29],
  ] as const) {
    const recent = must(
      await admin
        .from('washer_cycles')
        .select('id')
        .eq('machine_id', machine(name))
        .gte('started_at', since)
        .limit(1),
      'cycles',
    );
    if (recent.length > 0) continue;
    must(
      await owner.rpc('start_washer_load', {
        p_machine_id: machine(name),
        p_client_id: crypto.randomUUID(),
        p_wash_group_id: group(groupName),
        // Not the queue's next item: the server asks why.
        p_off_queue_reason: 'urgent',
        p_tapped_at: new Date(Date.now() - ago * 60_000).toISOString(),
      }),
      `start ${name}`,
    );
  }

  // A load added by hand and one added then removed (shown struck through on the fix screen).
  for (const [n, minutesAgo, remove] of [
    [501, 40, true],
    [502, 70, false],
  ] as const) {
    const added = must(
      await owner.rpc('add_missed_washer_load', {
        p_machine_id: machine('Washer 3'),
        p_wash_group_id: group('Colored mats'),
        p_started_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
        p_is_rewash: false,
        p_client_id: uuid(n),
      }),
      'missed load',
    ) as { cycle_id?: string } | { cycle_id?: string }[];
    const cycle = Array.isArray(added) ? added[0] : added;
    if (remove && cycle?.cycle_id) {
      // A second run finds it already removed, which is fine.
      await owner.rpc('void_washer_load', { p_cycle_id: cycle.cycle_id, p_reason: 'Wrong washer' });
    }
  }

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
      }),
      `estimate ${name}`,
    );
  }

  const sheet = found(
    must(
      await admin.from('item_types').select('id').eq('name', 'Sheet – regular').limit(1),
      'sheet item',
    )[0],
    'sheet item',
  ).id;
  must(
    await owner.rpc('record_finished_goods', {
      p_item_type_id: sheet,
      p_packs: 0,
      p_loose_pieces: 40,
      p_client_id: uuid(600),
      p_area_id: area('finishing'),
    }),
    'finished goods',
  );

  // Tasks to the manager: two open, one done. And one each to the Spanish-speaking manager.
  for (const [n, body, to] of [
    [1, 'Check all parked trucks', 'manager'],
    [2, 'Count the clean mats on the dock', 'manager'],
    [3, 'Revisar los camiones estacionados', 'managerEs'],
  ] as const) {
    must(
      await owner.rpc('create_task', {
        p_plant_id: plant.id,
        p_body: body,
        p_client_id: uuid(400 + n),
        p_assignee_user_id: ids[to],
      }),
      `task ${n}`,
    );
  }
  const done = must(
    await admin.from('tasks').select('id, done_at').eq('client_id', uuid(402)).single(),
    'task read',
  );
  if (!done.done_at) {
    must(await manager.rpc('complete_task', { p_task_id: done.id, p_note: 'Done' }), 'complete');
  }

  // Load-out: an item and a special line on every route of the next loading day.
  const board = must(
    await owner.rpc('get_load_out_board', { p_plant_id: plant.id }),
    'load-out board',
  ) as unknown as { load_date: string };
  const weekday = new Date(`${board.load_date}T12:00:00Z`).getUTCDay();
  const routes = must(await admin.from('routes').select('id, days_of_week'), 'routes').filter((r) =>
    r.days_of_week.includes(weekday),
  );
  for (const route of routes) {
    for (const line of [{ p_item_type_id: sheet }, { p_special_text: 'Extra soil bags' }]) {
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

  // The shared plant iPad (owner registers it). Old ones are revoked so reruns don't hit the cap.
  const old = must(
    await admin.from('shared_devices').select('id').is('revoked_at', null),
    'shared devices',
  );
  for (const d of old) await owner.rpc('revoke_shared_device', { p_id: d.id });
  const label = 'Plant iPad';
  const device = found(
    must(
      await owner.rpc('register_shared_device', { p_plant_id: plant.id, p_label: label }),
      'register device',
    )[0],
    'device',
  );

  return {
    washer: machine('Washer 5'),
    idleWasher: machine('Washer 6'),
    washroomArea: area('washroom'),
    finishingArea: area('finishing'),
    sharedDevice: JSON.stringify({ id: device.id, token: device.token, label }),
  };
}
