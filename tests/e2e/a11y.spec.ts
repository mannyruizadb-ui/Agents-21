import { mkdirSync, writeFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { found, PASSWORD, USERS } from './helpers/fixture';
import { localStack } from './helpers/localStack';

// Accessibility checks (PRD §6.3, H6): every route, plus the main open forms and dialogs, at phone
// size (390×844), as the owner and as a manager (English; the plain screens again in Spanish, whose
// labels are longer):
//   1. axe, WCAG 2.2 AA tags: no serious or critical violation;
//   2. text at 200% (root font size doubled): no sideways scrolling, nothing pushed off screen,
//      no clipped text, and the bottom nav never covers the end of the page.
// A11Y_OUT=<dir> also writes a JSON report and screenshots there.

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OUT = process.env.A11Y_OUT;

type Role = 'owner' | 'manager' | 'newbie' | 'nobody';

interface Screen {
  name: string;
  path: string | ((ids: Ids) => string);
  roles: Role[];
  /** Opens the form or dialog to scan. */
  open?: (page: Page) => Promise<void>;
}

interface Ids {
  washer: string;
  washer6: string;
  area: string;
}

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).first();

async function openEstimateRow(page: Page) {
  await page.locator('.estimate-list li button').first().click();
  await page.locator('.estimate-list input').first().fill('2');
}

/** The next Monday–Friday after today in the plant's time zone, as YYYY-MM-DD. */
function nextWeekday(): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(
    new Date(),
  );
  const d = new Date(`${today}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}

const SCREENS: Screen[] = [
  { name: 'sign-in', path: '/sign-in', roles: ['nobody'] },
  {
    name: 'sign-in wrong password',
    path: '/sign-in',
    roles: ['nobody'],
    open: async (p) => {
      await button(p, 'Sign in').click();
      await expect(p.locator('.error')).toContainText(/\S/);
    },
  },
  { name: 'change password', path: '/control', roles: ['newbie'] },
  { name: 'home', path: '/control', roles: ['owner', 'manager'] },
  { name: 'more', path: '/control/more', roles: ['owner', 'manager'] },
  { name: 'alerts', path: '/control/alerts', roles: ['owner', 'manager'] },
  { name: 'people', path: '/control/people', roles: ['owner', 'manager'] },
  {
    name: 'people temporary password',
    path: '/control/people',
    roles: ['owner'],
    open: async (p) => {
      await button(p, /^Reset password/).click();
      const confirm = p.locator('.secret');
      if (!(await confirm.isVisible())) await button(p, /^(Yes|Reset)/).click();
      await expect(confirm).toBeVisible();
    },
  },
  {
    name: 'people confirm deactivate',
    path: '/control/people',
    roles: ['owner'],
    open: (p) => button(p, /^Deactivate/).click(),
  },
  { name: 'washers', path: '/control/washers', roles: ['owner', 'manager'] },
  { name: 'washer fix', path: '/control/washers/fix', roles: ['owner', 'manager'] },
  {
    name: 'washer fix add',
    path: '/control/washers/fix',
    roles: ['owner', 'manager'],
    open: async (p) => {
      await p.locator('.wf-add-button').click();
      // A manager with no washroom shift in the last 5 h (e.g. a closed day) gets the notice.
      await expect(p.locator('#wf-group, .wf-form .notice').first()).toBeVisible();
    },
  },
  {
    // The "Counts for queue item" picker: try wash groups until one has an open queue item.
    name: 'washer fix add queue item',
    path: '/control/washers/fix',
    roles: ['owner'],
    open: async (p) => {
      await p.locator('.wf-add-button').click();
      const values = await p
        .locator('#wf-group option')
        .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
      for (const v of values) {
        await p.locator('#wf-group').selectOption(v);
        if (await p.locator('#wf-queue').count()) break;
      }
      await expect(p.locator('#wf-queue')).toBeVisible();
    },
  },
  {
    // The owner can fix the last 30 days, so the fixture's loads are always removable.
    name: 'washer fix remove',
    path: '/control/washers/fix',
    roles: ['owner'],
    open: async (p) => {
      await button(p, 'Remove this load').click();
      await p.locator('.wf-radio', { hasText: 'Something else' }).click();
    },
  },
  { name: 'queue', path: '/control/queue', roles: ['owner', 'manager'] },
  {
    name: 'queue add form',
    path: '/control/queue',
    roles: ['owner'],
    open: (p) => p.locator('.q-add-button').first().click(),
  },
  {
    name: 'queue confirm cancel',
    path: '/control/queue',
    roles: ['owner'],
    open: (p) => p.locator('.queue-item button.danger').first().click(),
  },
  {
    name: 'queue rewash form',
    path: '/control/queue',
    roles: ['manager'],
    open: (p) => p.locator('.q-add-button').first().click(),
  },
  { name: 'estimates', path: '/control/estimates', roles: ['owner', 'manager'] },
  {
    name: 'estimates stepper open',
    path: '/control/estimates',
    roles: ['owner', 'manager'],
    open: openEstimateRow,
  },
  {
    name: 'estimates PIN entry',
    path: '/control/estimates',
    roles: ['owner', 'manager'],
    open: async (p) => {
      await openEstimateRow(p);
      await p.locator('.save-bar button').click();
      await expect(p.locator('#est-pin')).toBeVisible();
    },
  },
  { name: 'finished goods', path: '/control/finished-goods', roles: ['owner', 'manager'] },
  {
    name: 'finished goods entry',
    path: '/control/finished-goods',
    roles: ['owner', 'manager'],
    open: async (p) => {
      await p.locator('.fg-item').first().click();
      await p.locator('.fg-keypad button', { hasText: '7' }).click();
      await p.locator('.fg-more-toggle').click();
    },
  },
  { name: 'machines', path: '/control/machines', roles: ['owner', 'manager'] },
  {
    name: 'machines down reason',
    path: '/control/machines',
    roles: ['owner', 'manager'],
    open: async (p) => {
      await p.locator('#m-machine').selectOption({ label: 'Washer 3' });
      await p.locator('.md-reasons button').first().click();
    },
  },
  {
    name: 'machines confirm down',
    path: '/control/machines',
    roles: ['owner'],
    open: async (p) => {
      await p.locator('#m-machine').selectOption({ label: 'Washer 3' });
      await p.locator('.md-reasons button').first().click();
      await p.locator('.md-mark').click();
    },
  },
  {
    name: 'machines confirm back up',
    path: '/control/machines',
    roles: ['manager'],
    open: (p) => p.locator('.md-card .md-fixed').first().click(),
  },
  { name: 'tasks', path: '/control/tasks', roles: ['owner', 'manager'] },
  {
    name: 'tasks create',
    path: '/control/tasks',
    roles: ['owner'],
    open: (p) => p.locator('.task-new').click(),
  },
  {
    name: 'tasks done list',
    path: '/control/tasks',
    roles: ['owner'],
    open: (p) => p.locator('.task-filter button').nth(1).click(),
  },
  {
    name: 'tasks add note',
    path: '/control/tasks',
    roles: ['manager'],
    open: (p) => p.locator('.task-note summary').first().click(),
  },
  { name: 'load-out', path: '/control/load-out', roles: ['owner', 'manager'] },
  { name: 'load-out entry', path: '/control/load-out/entry', roles: ['owner', 'manager'] },
  {
    name: 'load-out add special item',
    path: '/control/load-out/entry',
    roles: ['owner'],
    open: async (p) => {
      // Date-proof: the page opens on the next loading morning, which can be a day with no routes
      // (Saturday, Sunday). Every seeded route runs on weekdays, so pick the next weekday.
      await p.locator('#lo-date').fill(nextWeekday());
      await p
        .locator('.lo-route button.secondary', { hasText: /special|item/i })
        .first()
        .click();
    },
  },
  { name: 'setup machines', path: '/control/setup/machines', roles: ['owner', 'manager'] },
  {
    name: 'setup machines edit',
    path: '/control/setup/machines',
    roles: ['owner'],
    open: (p) => button(p, /^Edit/).click(),
  },
  { name: 'setup layout', path: '/control/setup/layout', roles: ['owner', 'manager'] },
  {
    name: 'setup layout lead',
    path: '/control/setup/layout',
    roles: ['owner'],
    open: (p) => button(p, 'Lead').click(),
  },
  {
    name: 'setup layout not saved',
    path: '/control/setup/layout',
    roles: ['owner'],
    open: async (p) => {
      await button(p, 'Wide').click();
      await expect(p.locator('.lay-unsaved')).toBeVisible();
    },
  },
  { name: 'setup reasons', path: '/control/setup/reasons', roles: ['owner', 'manager'] },
  {
    name: 'setup reasons edit',
    path: '/control/setup/reasons',
    roles: ['owner'],
    open: (p) => button(p, /^(Edit|Rename)/).click(),
  },
  { name: 'station', path: (i) => `/station/washer/${i.washer}`, roles: ['owner', 'manager'] },
  {
    name: 'station group picker',
    path: (i) => `/station/washer/${i.washer}`,
    roles: ['owner'],
    open: (p) => p.locator('[aria-controls="group-picker"]').click(),
  },
  {
    name: 'station after start (undo)',
    path: (i) => `/station/washer/${i.washer6}`,
    roles: ['owner'],
    open: async (p) => {
      await p.locator('[aria-controls="group-picker"]').click();
      await p.locator('.group-picker button').first().click();
      await p.locator('.start-button').click();
      await expect(p.locator('.undo-button')).toBeVisible();
    },
  },
  { name: 'display', path: (i) => `/display/${i.area}`, roles: ['nobody'] },
  { name: 'pair', path: '/pair', roles: ['nobody'] },
];

let ids: Ids;
const states = new Map<Role, string>();

async function signIn(browser: Browser, role: Exclude<Role, 'nobody'>) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.locator('#username').fill(USERS[role]);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/control');
  const file = test.info().outputPath(`${role}.json`);
  await context.storageState({ path: file });
  await context.close();
  return file;
}

test.beforeAll(async ({ browser }) => {
  for (const role of ['owner', 'manager', 'newbie'] as const) {
    states.set(role, await signIn(browser, role));
  }
  const { url, serviceRoleKey } = localStack();
  const get = async (query: string) => {
    const res = await fetch(`${url}/rest/v1/${query}`, {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
    });
    return found(((await res.json()) as { id: string }[])[0], query).id;
  };
  ids = {
    // Washer 5 is idle in the fixture, so the station shows START.
    washer: await get('machines?select=id&name=eq.Washer%205'),
    washer6: await get('machines?select=id&name=eq.Washer%206'),
    area: await get('areas?select=id&kind=eq.washroom'),
  };
  people = await mockPeople(get);
});

// The People screen lists accounts through the manage-users Edge Function. It is answered here, so
// the check does not depend on the edge runtime (which downloads its packages at boot).
let people: unknown[] = [];

async function mockPeople(get: (query: string) => Promise<string>) {
  const rows = [
    { username: null, role: 'owner', self: true },
    { username: 'a11y.manager-with-a-long-name', role: 'manager', self: false },
  ];
  const managerId = await get('memberships?select=id:user_id&role=eq.manager&limit=1');
  const ownerId = await get('memberships?select=id:user_id&role=eq.owner&limit=1');
  return rows.map((r) => ({
    user_id: r.self ? ownerId : managerId,
    username: r.username,
    display_name: r.self ? 'Test owner' : 'Test manager',
    memberships: [{ role: r.role, org_wide: r.self, can_manage_staff: false }],
    is_self: r.self,
    manageable: !r.self,
    language: r.self ? 'en' : 'es',
  }));
}

async function mockManageUsers(page: Page) {
  await page.route('**/functions/v1/manage-users', async (route) => {
    const request = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const { action } = request.postDataJSON() as { action: string };
    const body =
      action === 'list'
        ? { people }
        : { user_id: 'x', username: 'a11y.manager', temp_password: 'sample-temp-4821' };
    return route.fulfill({ json: body, headers });
  });
}

async function mockProfileLanguage(page: Page, lang: string) {
  await page.route('**/rest/v1/profiles?*', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = (await response.json()) as unknown;
    const swap = (row: unknown) =>
      row && typeof row === 'object' && 'language' in row ? { ...row, language: lang } : row;
    return route.fulfill({ response, json: Array.isArray(body) ? body.map(swap) : swap(body) });
  });
}

/** The page has loaded its data: no request in flight and no "Loading…" left. */
async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/Loading…|Cargando…/)).toHaveCount(0, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** What breaks at 200% text: measured in the page, so no screenshot comparison is needed. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const width = document.documentElement.clientWidth;
    const describe = (el: Element) => {
      const cls =
        typeof el.className === 'string' && el.className
          ? `.${el.className.trim().split(/\s+/).join('.')}`
          : '';
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls} "${text}"`;
    };
    if (document.documentElement.scrollWidth > width) {
      problems.push(
        `page scrolls sideways: ${document.documentElement.scrollWidth}px > ${width}px`,
      );
    }
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      if (el.closest('.visually-hidden, svg')) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.right > width + 1 || box.left < -1) {
        problems.push(
          `off screen (${Math.round(box.left)}–${Math.round(box.right)}px): ${describe(el)}`,
        );
        continue;
      }
      const ownText = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
      );
      if (!ownText || el.matches('option, textarea, input, select')) continue;
      if (style.display === 'inline') continue;
      // Text wider or taller than its box: clipped, cut with "…", or spilling over its neighbour.
      if (el.scrollWidth > el.clientWidth + 1) {
        problems.push(
          `text wider than its box (${el.scrollWidth} > ${el.clientWidth}px): ${describe(el)}`,
        );
      }
      if (style.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 4) {
        problems.push(`text clipped vertically: ${describe(el)}`);
      }
    }
    const nav = document.querySelector('.app-nav');
    const main = document.querySelector('main');
    if (nav && main) {
      const navHeight = nav.getBoundingClientRect().height;
      const pad = parseFloat(getComputedStyle(main).paddingBottom);
      if (pad + 1 < navHeight) {
        problems.push(
          `bottom nav (${Math.round(navHeight)}px) covers the page end (padding ${pad}px)`,
        );
      }
    }
    return problems;
  });
}

/** Entry and start controls must be at least 56 px tall (PRD §6.3); axe covers the 24 px floor. */
const ENTRY_TARGETS = [
  '.start-button',
  '.undo-button',
  '.fg-keypad button',
  '.stepper button',
  '.lo-stepper button',
  '.lo-loaded-button',
  '.task-done-button',
  '.save-bar button',
  '.nav-tab',
].join(', ');

async function smallEntryTargets(page: Page): Promise<string[]> {
  return page.locator(ENTRY_TARGETS).evaluateAll((els) =>
    els
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0 && (box.height < 55.5 || box.width < 55.5))
      .map(
        ({ el, box }) =>
          `${el.className} "${el.textContent?.trim()}" ${Math.round(box.width)}×${Math.round(box.height)}`,
      ),
  );
}

/** Tabs through the first controls; each must show a focus outline or ring. */
async function missingFocusRings(page: Page): Promise<string[]> {
  const missing: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const problem = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const ringed =
        (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || s.boxShadow !== 'none';
      return ringed
        ? null
        : `${el.tagName} ${el.className} "${el.textContent?.trim().slice(0, 30)}"`;
    });
    if (problem) missing.push(problem);
  }
  return missing;
}

const RUNS = (['en', 'es'] as const).flatMap((lang) =>
  (['nobody', 'newbie', 'owner', 'manager'] as const).map((role) => ({ lang, role })),
);

for (const { lang, role } of RUNS) {
  test.describe(lang === 'en' ? role : `${role}, Spanish`, () => {
    // The `open` steps find buttons by their English names, so Spanish covers the screens as loaded.
    const screens = SCREENS.filter((s) => s.roles.includes(role) && (lang === 'en' || !s.open));
    for (const screen of screens) {
      test(screen.name, async ({ browser }) => {
        const context = await browser.newContext({
          ...(role === 'nobody' ? {} : { storageState: states.get(role) }),
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          reducedMotion: 'reduce',
        });
        const page = await context.newPage();
        await mockManageUsers(page);
        // The app applies the person's profile language at start (owner 2026-12-25); the fixture
        // profiles say English, so the Spanish runs answer the profile read with Spanish.
        if (lang !== 'en') await mockProfileLanguage(page, lang);
        // The same key the language switch writes (src/lib/languagePrefs.ts).
        await page.addInitScript(
          (code) => window.localStorage.setItem('plantboard.language', code),
          lang,
        );
        await page.goto(typeof screen.path === 'string' ? screen.path : screen.path(ids));
        await settle(page);
        await expect(page.locator('main').first()).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        if (screen.open) {
          await screen.open(page);
          await settle(page);
        }

        const axe = await new AxeBuilder({ page }).withTags(WCAG).analyze();
        const violations = axe.violations.map((v) => ({
          rule: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => ({ target: n.target.join(' '), why: n.failureSummary })),
        }));

        const shot = `${lang}-${role}-${screen.name}`.replace(/[^a-z0-9]+/gi, '-');
        if (OUT) {
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({ path: `${OUT}/${shot}.png`, fullPage: true });
        }
        const smallTargets = await smallEntryTargets(page);
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        await page.evaluate(() => document.fonts.ready);
        // Two frames, so the bottom nav's size observer has run at the new text size.
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        const layout = await layoutProblems(page);
        if (OUT) await page.screenshot({ path: `${OUT}/${shot}-200.png`, fullPage: true });
        const noFocusRing = await missingFocusRings(page);
        if (OUT) {
          writeFileSync(
            `${OUT}/${shot}.json`,
            JSON.stringify(
              { lang, role, screen: screen.name, violations, layout, smallTargets, noFocusRing },
              null,
              2,
            ),
          );
        }
        await context.close();

        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect.soft(serious, 'serious or critical axe violations').toEqual([]);
        expect.soft(layout, 'problems with text at 200%').toEqual([]);
        expect.soft(smallTargets, 'entry targets under 56px').toEqual([]);
        expect.soft(noFocusRing, 'controls without a visible focus ring').toEqual([]);
      });
    }
  });
}
