import { execFileSync } from 'node:child_process';

// The end-to-end tests run against the LOCAL Supabase stack only (`npm run db:start`). The keys come
// from `supabase status`, so nothing is stored in the repo, and any non-local URL is refused: the
// fixture creates users and writes data.
export interface LocalStack {
  url: string;
  publishableKey: string;
  serviceRoleKey: string;
}

let cached: LocalStack | null = null;

export function localStack(): LocalStack {
  if (cached) return cached;
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'env'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const read = (name: string): string => {
    const match = out.match(new RegExp(`^${name}="(.*)"$`, 'm'));
    if (!match?.[1]) throw new Error(`supabase status has no ${name}. Run npm run db:start first.`);
    return match[1];
  };
  const url = read('API_URL');
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`Refusing to run against a non-local Supabase (${host}).`);
  }
  cached = {
    url,
    publishableKey: read('PUBLISHABLE_KEY'),
    serviceRoleKey: read('SERVICE_ROLE_KEY'),
  };
  return cached;
}
