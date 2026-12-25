import { mkdirSync, writeFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from 'playwright/test';
import { PASSWORD, seedFixture, USERS, type Fixture, type Role } from './support/a11yFixture';

// Accessibility checks (PRD §6.3, H6), against the local stack only:
//   - axe, WCAG 2.2 AA tags plus label-in-name: no violation;
//   - visible label is part of the accessible name (voice control) on buttons;
//   - entry keypads and fix actions at least 56×56 px;
//   - main entry screens at 200% text: no sideways scrolling, nothing off screen or clipped.
// Control screens as owner and manager at 390×844 and 1440×900, displays at 1920×1080.
// A11Y_OUT=<dir> also writes screenshots there.

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const WALL = { width: 1920, height: 1080 };
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OUT = process.env.A11Y_OUT;

interface Screen {
  name: string;
  path: string | ((f: Fixture) => string);
  roles: Role[];
  /** Also check 200% text reflow (the main entry screens). */
  reflow?: boolean;
  /** Opens the form or state to check. */
  open?: (page: Page) => Promise<void>;
}

const BOTH: Role[] = ['owner', 'manager'];
const ALL: Role[] = ['owner', 'manager', 'managerEs'];
const station = (f: Fixture) => `/station/washer/${f.washer}`;

async function openEstimate(page: Page) {
  await page.locator('.est-toggle').first().click();
  await expect(page.locator('.est-editor')).toBeVisible();
}

async function pickSheet(page: Page) {
  const working = page.locator('.fg-work:not(.fg-work-add)').first();
  if (await working.isVisible()) await working.click();
  else {
    const add = page.locator('.fg-work-add');
    if (await add.isVisible()) await add.click();
    await page.locator('.fg-pick').first().click();
  }
  await expect(page.locator('.fg-panel')).toBeVisible();
}

const SCREENS: Screen[] = [
  { name: 'home', path: '/control', roles: ALL },
  { name: 'more', path: '/control/more', roles: BOTH },
  { name: 'alerts', path: '/control/alerts', roles: BOTH },
  { name: 'people', path: '/control/people', roles: ALL, reflow: true },
  { name: 'washers', path: '/control/washers', roles: BOTH },
  { name: 'washer fix', path: '/control/washers/fix', roles: ALL, reflow: true },
  {
    name: 'washer fix add',
    path: '/control/washers/fix',
    roles: ALL,
    reflow: true,
    open: async (p) => {
      await p.locator('.wf-add-button').click();
      await expect(p.locator('#wf-group')).toBeVisible();
    },
  },
  {
    name: 'washer fix remove',
    path: '/control/washers/fix',
    roles: ['owner'],
    reflow: true,
    open: async (p) => {
      await p.locator('.wf-remove').first().click();
      await p.locator('.wf-radio').last().click();
    },
  },
  { name: 'estimates', path: '/control/estimates', roles: ALL, reflow: true },
  {
    name: 'estimates editor',
    path: '/control/estimates',
    roles: ALL,
    reflow: true,
    open: openEstimate,
  },
  { name: 'estimates AA drop-off', path: '/control/deliveries/new', roles: BOTH },
  { name: 'finished goods', path: '/control/finished', roles: ALL, reflow: true },
  {
    name: 'finished goods entry',
    path: '/control/finished',
    roles: ALL,
    reflow: true,
    open: pickSheet,
  },
  { name: 'tasks', path: '/control/tasks', roles: ALL, reflow: true },
  {
    name: 'tasks compose',
    path: '/control/tasks',
    roles: ['owner'],
    reflow: true,
    open: (p) => p.locator('.task-new').click(),
  },
  { name: 'queue', path: '/control/queue', roles: BOTH },
  {
    name: 'queue add',
    path: '/control/queue',
    roles: BOTH,
    open: (p) => p.locator('.q-add-button').first().click(),
  },
  { name: 'load-out', path: '/control/load-out', roles: BOTH },
  { name: 'load-out entry', path: '/control/load-out/entry', roles: BOTH },
  { name: 'deliveries', path: '/control/deliveries', roles: BOTH },
  { name: 'machines', path: '/control/machines', roles: BOTH },
  {
    name: 'machines down reason',
    path: '/control/machines',
    roles: BOTH,
    open: async (p) => {
      await p.locator('#m-machine').selectOption({ label: 'Washer 3' });
      await p.locator('.md-reasons button').first().click();
    },
  },
  { name: 'setup machines', path: '/control/setup/machines', roles: BOTH },
  { name: 'setup wash groups', path: '/control/setup/wash-groups', roles: BOTH },
  { name: 'setup items', path: '/control/setup/items', roles: BOTH },
  { name: 'setup formulas', path: '/control/setup/formulas', roles: BOTH },
  { name: 'setup reasons', path: '/control/setup/reasons', roles: BOTH },
  { name: 'setup plant iPad', path: '/control/setup/plant-ipad', roles: BOTH },
  { name: 'change password', path: '/control/password', roles: BOTH },
  { name: 'station', path: station, roles: ALL, reflow: true },
  {
    name: 'station group picker',
    path: station,
    roles: ALL,
    reflow: true,
    open: (p) => p.locator('[aria-controls="group-picker"]').click(),
  },
];

let fixture: Fixture;
const states = new Map<Role, string>();

async function signIn(browser: Browser, role: Role) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.locator('#username').fill(USERS[role].username);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/control');
  const file = test.info().outputPath(`${role}.json`);
  await context.storageState({ path: file });
  await context.close();
  return file;
}

// One worker, so this runs once (and again after a failed test, which restarts the worker).
test.beforeAll(async ({ browser }) => {
  fixture = await seedFixture();
  for (const role of Object.keys(USERS) as Role[]) states.set(role, await signIn(browser, role));
});

/** The page has loaded its data: no request in flight and no "Loading…" left. */
async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/Loading…|Cargando…/)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('main').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function axeViolations(page: Page) {
  const axe = await new AxeBuilder({ page })
    .options({
      runOnly: { type: 'tag', values: WCAG },
      // Off by default in axe (experimental), but it is the WCAG 2.5.3 rule voice control needs.
      rules: { 'label-content-name-mismatch': { enabled: true } },
    })
    .analyze();
  return axe.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
}

/**
 * WCAG 2.5.3: what a button shows must be inside its accessible name. Links are left to axe: a
 * washer tile (a link) is named by its whole content, where "10 min left" is read "10 minutes left".
 */
async function labelNotInName(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const clean = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
    // What a sighted user reads (screen-reader-only text excluded), and what is announced.
    const text = (el: Element, mode: 'seen' | 'spoken'): string => {
      if (el instanceof SVGElement) return '';
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return '';
      if (mode === 'seen' && el.classList.contains('visually-hidden')) return '';
      if (mode === 'spoken' && el.getAttribute('aria-hidden') === 'true') return '';
      return [...el.childNodes]
        .map((n) =>
          n instanceof Element
            ? ` ${text(n, mode)} `
            : n.nodeType === Node.TEXT_NODE
              ? (n.textContent ?? '')
              : '',
        )
        .join('');
    };
    const problems: string[] = [];
    const controls = document.querySelectorAll(
      'button, summary, [role="button"], [role="tab"], [role="radio"]',
    );
    for (const el of controls) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const labelledby = el.getAttribute('aria-labelledby');
      const name = labelledby
        ? labelledby
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' ')
        : (el.getAttribute('aria-label') ?? text(el, 'spoken'));
      const seen = clean(text(el, 'seen'));
      if (seen && !clean(name).includes(seen)) problems.push(`shows "${seen}", named "${name}"`);
    }
    return problems;
  });
}

/** Entry keypads and fix actions (PRD §6.3): 56×56 px. Axe covers the 24 px floor elsewhere. */
const ENTRY_TARGETS = [
  '.start-button',
  '.undo-button',
  '.group-picker button',
  '.fg-add',
  '.fg-undo',
  '.fg-work',
  '.fg-pick',
  '.stepper button',
  '.est-editor .pick-list button',
  '.est-editor .actions button',
  '.lo-stepper button',
  '.save-bar button',
  '.task-done-button',
  '.wf-add-button',
  '.wf-remove',
  '.wf-radio',
  '.wf-actions button',
  '.md-fixed',
  '.md-mark',
  '.md-reasons button',
].join(', ');

async function smallTargets(page: Page): Promise<string[]> {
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

/** What breaks at 200% text, measured in the page. */
async function reflowProblems(page: Page): Promise<string[]> {
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => document.fonts.ready);
  // Two frames, so size observers have run at the new text size.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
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
      if (el.closest('.visually-hidden, .skip-link, svg')) continue;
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
      if (el.scrollWidth > el.clientWidth + 1) {
        problems.push(
          `text wider than its box (${el.scrollWidth} > ${el.clientWidth}px): ${describe(el)}`,
        );
      }
      if (style.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 4) {
        problems.push(`text clipped vertically: ${describe(el)}`);
      }
    }
    return problems;
  });
}

async function check(page: Page, label: string, options: { reflow?: boolean } = {}) {
  const shot = `${OUT}/${label}`.replace(/ /g, '-');
  if (OUT) {
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: `${shot}.png`, fullPage: true });
  }
  const results: Record<string, string[]> = {
    'axe violations': await axeViolations(page),
    'visible label not in name': await labelNotInName(page),
    'entry targets under 56px': await smallTargets(page),
  };
  if (options.reflow) {
    results['problems at 200% text'] = await reflowProblems(page);
    if (OUT) await page.screenshot({ path: `${shot}-200.png`, fullPage: true });
  }
  if (OUT) writeFileSync(`${shot}.json`, JSON.stringify({ label, results }));
  for (const [what, found] of Object.entries(results)) {
    expect.soft(found, `${label}: ${what}`).toEqual([]);
  }
}

for (const [device, viewport] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  for (const role of Object.keys(USERS) as Role[]) {
    // Spanish: the phone only, where longer labels matter.
    if (role === 'managerEs' && device === 'desktop') continue;
    test.describe(`${device} ${role}`, () => {
      for (const screen of SCREENS.filter((s) => s.roles.includes(role))) {
        test(screen.name, async ({ browser }) => {
          const context = await browser.newContext({
            storageState: states.get(role),
            viewport,
            hasTouch: device === 'phone',
            reducedMotion: 'reduce',
          });
          // The device's language choice wins today (src/lib/profileLanguage.ts).
          await context.addInitScript(
            (code) => localStorage.setItem('plantboard.language', code),
            USERS[role].language,
          );
          const page = await context.newPage();
          await page.goto(typeof screen.path === 'string' ? screen.path : screen.path(fixture));
          await settle(page);
          await expect(page.locator('html')).toHaveAttribute('lang', USERS[role].language);
          if (screen.open) {
            await screen.open(page);
            await settle(page);
          }
          await check(page, `${device} ${role} ${screen.name}`, { reflow: screen.reflow });
          await context.close();
        });
      }
    });
  }
}

/** Screens used signed out: sign-in, the shared plant iPad, and the wall displays. */
const SIGNED_OUT: {
  name: string;
  path: string | ((f: Fixture) => string);
  viewports: { width: number; height: number }[];
  sharedIpad?: boolean;
  open?: (page: Page) => Promise<void>;
}[] = [
  { name: 'sign-in', path: '/sign-in', viewports: [PHONE, DESKTOP] },
  {
    name: 'sign-in wrong password',
    path: '/sign-in',
    viewports: [PHONE, DESKTOP],
    open: async (p) => {
      await p.locator('#username').fill('a11ynobody');
      await p.locator('#password').fill('000000');
      await p.locator('button[type="submit"]').click();
      await expect(p.getByText(/Wrong username or password/)).toBeVisible();
    },
  },
  {
    name: 'plant iPad names',
    path: '/sign-in',
    viewports: [{ width: 1024, height: 768 }, PHONE],
    sharedIpad: true,
    open: (p) => expect(p.locator('.device-people button').first()).toBeVisible(),
  },
  {
    name: 'plant iPad password',
    path: '/sign-in',
    viewports: [{ width: 1024, height: 768 }, PHONE],
    sharedIpad: true,
    open: async (p) => {
      await p.locator('.device-people button').first().click();
      await expect(p.locator('input[type="password"]')).toBeVisible();
    },
  },
  { name: 'washroom display', path: (f) => `/display/${f.washroomArea}`, viewports: [WALL] },
  { name: 'finishing display', path: (f) => `/display/${f.finishingArea}`, viewports: [WALL] },
  { name: 'pair', path: '/pair', viewports: [WALL] },
];

test.describe('signed out', () => {
  for (const screen of SIGNED_OUT) {
    for (const viewport of screen.viewports) {
      test(`${screen.name} ${viewport.width}×${viewport.height}`, async ({ browser }) => {
        const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
        if (screen.sharedIpad) {
          await context.addInitScript(
            (value) => localStorage.setItem('plantboard.sharedDevice', value),
            fixture.sharedDevice,
          );
        }
        const page = await context.newPage();
        await page.goto(typeof screen.path === 'string' ? screen.path : screen.path(fixture));
        await settle(page);
        if (screen.open) {
          await screen.open(page);
          await settle(page);
        }
        await check(page, `${screen.name} ${viewport.width}`);
        await context.close();
      });
    }
  }
});
