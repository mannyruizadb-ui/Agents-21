import { createClient } from '@supabase/supabase-js';
import { test as setup } from 'playwright/test';
import { localStack } from './localStack';

// The one account the pilot specs start from: a made-up LOCAL owner whose password predates the
// pepper (no app_metadata.pw_v), so pilot-auth can check the upgrade on first sign-in. The pilot
// specs expect a freshly reset database (`npm run db:reset`).
const EMAIL = process.env.E2E_OWNER_EMAIL ?? 'owner@example.test';
const PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'local-test-owner-1';

setup('local legacy owner exists', async () => {
  const { url, serviceRoleKey } = localStack();
  const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  const users = await admin.auth.admin.listUsers({ perPage: 200 });
  if (users.error) throw new Error(users.error.message);
  if (users.data.users.some((u) => u.email === EMAIL)) return;

  const plant = await admin.from('plants').select('org_id').single();
  if (plant.error) throw new Error(plant.error.message);
  const created = await admin.auth.admin.createUser({
    email: EMAIL,
    password: PASSWORD,
    email_confirm: true,
  });
  if (created.error) throw new Error(created.error.message);
  const user_id = created.data.user.id;
  const profile = await admin
    .from('profiles')
    .upsert({ user_id, full_name: 'Manny Ruiz', language: 'en' });
  if (profile.error) throw new Error(profile.error.message);
  const membership = await admin.from('memberships').insert({
    user_id,
    org_id: plant.data.org_id,
    plant_id: null,
    role: 'owner',
    notify_machine_down: true,
  });
  if (membership.error) throw new Error(membership.error.message);
});
