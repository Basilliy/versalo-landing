// Checks the built page against the task requirements in a real browser.
// Run: npm run build && npm run preview   (in another terminal)
//      npm i --no-save playwright && npx playwright install chromium
//      node tests/check.cjs [url]
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:4321/versalo-landing/';
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`);
};

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();

  const consoleErrors = [];
  const foreignRequests = [];
  let navigations = 0;
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('request', (r) => new URL(r.url()).origin !== new URL(url).origin && foreignRequests.push(r.url()));
  page.on('framenavigated', (f) => f === page.mainFrame() && navigations++);

  // A tag manager may create the data layer before our code runs: it must not be replaced.
  await page.addInitScript(() => {
    window.dataLayer = [{ event: 'preexisting' }];
  });

  const response = await page.goto(url, { waitUntil: 'load' });
  check('page answers 200', response.status() === 200, String(response.status()));

  // --- content ---
  const h1 = await page.locator('h1').allTextContents();
  check('one h1 with the exact headline', h1.length === 1 && h1[0].trim() === 'Sell in 30 languages by Friday', JSON.stringify(h1));
  check('three benefit blocks', (await page.locator('.benefits .card').count()) === 3);
  const priceText = (await page.locator('.price-card').innerText()).replace(/\s+/g, ' ');
  check('pricing card: Starter, $19/month', /Starter/.test(priceText) && /\$19\s*\/month/.test(priceText), priceText.slice(0, 40));

  // --- head ---
  const head = await page.evaluate(() => {
    const get = (sel, attr) => document.querySelector(sel)?.getAttribute(attr) || '';
    return {
      title: document.title,
      description: get('meta[name="description"]', 'content'),
      ogTitle: get('meta[property="og:title"]', 'content'),
      ogDescription: get('meta[property="og:description"]', 'content'),
      ogImage: get('meta[property="og:image"]', 'content'),
      canonical: get('link[rel="canonical"]', 'href'),
      canonicalCount: document.querySelectorAll('link[rel="canonical"]').length,
      lang: document.documentElement.lang,
    };
  });
  check('title', head.title.length > 10 && head.title.length <= 60, `${head.title.length} chars`);
  check('meta description', head.description.length >= 70 && head.description.length <= 160, `${head.description.length} chars`);
  check('og:title and og:description', head.ogTitle !== '' && head.ogDescription !== '');
  check('og:image is an absolute https URL', /^https:\/\/.+\.png$/.test(head.ogImage), head.ogImage);
  check('one canonical, absolute', head.canonicalCount === 1 && /^https:\/\//.test(head.canonical), head.canonical);
  const localOg = new URL('og.png', url).href;
  const og = await page.request.get(localOg);
  check('og image file is served as PNG', og.status() === 200 && /image\/png/.test(og.headers()['content-type'] || ''), `${og.status()}`);

  // --- 390 px ---
  const overflow = await page.evaluate(() => {
    const wide = [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 0.5)
      .map((el) => el.tagName + '.' + el.className);
    return { doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, inner: window.innerWidth, wide };
  });
  check('no sideways scroll at 390 px', overflow.doc <= 390 && overflow.body <= 390 && overflow.wide.length === 0, JSON.stringify(overflow));

  // --- form ---
  const name = page.locator('input[name="name"]');
  const email = page.locator('input[name="email"]');
  const submit = page.locator('#signup-form button[type="submit"]');
  const nameError = page.locator('#name-error');
  const emailError = page.locator('#email-error');
  const success = page.locator('#signup-success');
  const leads = () => page.evaluate(() => window.dataLayer.filter((e) => e && e.event === 'generate_lead'));

  await submit.click();
  check('empty form: both errors shown', (await nameError.isVisible()) && (await emailError.isVisible()));
  const nextToField = await page.evaluate(() =>
    ['name', 'email'].every((id) => document.getElementById(id).nextElementSibling === document.getElementById(id + '-error')),
  );
  check('each error is the element right after its field', nextToField);
  check('empty form: no success, no event', !(await success.isVisible()) && (await leads()).length === 0);

  await name.fill('   ');
  await email.fill('anna@example.com');
  await submit.click();
  check('name of spaces only: name error, no event', (await nameError.isVisible()) && !(await emailError.isVisible()) && (await leads()).length === 0);

  check('form method is post (no name or email in the URL if scripts are off)', (await page.locator('#signup-form').getAttribute('method')) === 'post');

  const invalid = ['anna', 'anna@', 'anna@example', '@example.com', 'anna example@x.com', 'anna@@example.com', 'anna@example..com', 'anna@.com', 'anna@example.c', 'anna..b@example.com', '.anna@example.com', 'anna.@example.com'];
  for (const bad of invalid) {
    await name.fill('Anna');
    await email.fill(bad);
    await submit.click();
    const ok = (await emailError.isVisible()) && !(await nameError.isVisible()) && !(await success.isVisible()) && (await leads()).length === 0;
    check(`invalid email "${bad}": error, no event`, ok);
  }

  const urlBefore = page.url();
  const navBefore = navigations;
  await name.fill('Anna <b>Test</b>');
  await email.fill('  anna@example.com ');
  await email.press('Enter'); // submit from the keyboard
  await success.waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
  check('valid form: success message shown', await success.isVisible(), (await success.textContent()) || '');
  check('valid form: errors hidden', !(await nameError.isVisible()) && !(await emailError.isVisible()));
  check('valid form: no reload or navigation', page.url() === urlBefore && navigations === navBefore);
  check('name is printed as text, not HTML', (await success.locator('b').count()) === 0);

  const pushed = await leads();
  const exact = pushed.length === 1 && JSON.stringify(pushed[0]) === JSON.stringify({ event: 'generate_lead', plan: 'starter' });
  check('dataLayer: exactly one {event:"generate_lead", plan:"starter"}', exact, JSON.stringify(pushed));
  check('existing dataLayer was kept', await page.evaluate(() => window.dataLayer[0].event === 'preexisting'));

  await submit.click(); // the form was reset, so this is an empty submit again
  check('after success an empty submit shows errors and hides success', (await nameError.isVisible()) && !(await success.isVisible()) && (await leads()).length === 1);

  // --- optional country ---
  const country = page.locator('#signup-form select[name="country"]');
  const countryInfo = await country.evaluate((el) => ({
    required: el.required,
    first: el.options[0].value,
    count: el.options.length,
    label: document.querySelector('label[for="' + el.id + '"]')?.textContent.replace(/\s+/g, ' ').trim() || '',
    widerThanForm: el.getBoundingClientRect().width > el.form.getBoundingClientRect().width + 0.5,
  }));
  check('country: optional select with a label and an empty first option', !countryInfo.required && countryInfo.first === '' && /Country/.test(countryInfo.label), JSON.stringify(countryInfo));
  check('country: full list, select not wider than the form', countryInfo.count > 200 && !countryInfo.widerThanForm, `${countryInfo.count} options`);

  await name.fill('Olena');
  await email.fill('olena@example.com');
  await country.selectOption('UA');
  await submit.click();
  const withCountry = await leads();
  const sameEvent = withCountry.length === 2 && withCountry.every((e) => JSON.stringify(e) === JSON.stringify({ event: 'generate_lead', plan: 'starter' }));
  check('country chosen: success, and the event is still exactly {event, plan}', (await success.isVisible()) && sameEvent, JSON.stringify(withCountry));
  check('country is cleared after a successful sign-up', (await country.inputValue()) === '');

  // --- the country list holds places a store owner can live in, not uninhabited territories ---
  const codes = await country.evaluate((el) => [...el.options].map((o) => o.value));
  const uninhabited = ['AQ', 'BV', 'HM', 'TF', 'UM', 'GS', 'IO'].filter((code) => codes.includes(code));
  check('country list: no uninhabited territories', uninhabited.length === 0, uninhabited.join(', '));
  check('country list: ordinary countries are still there', ['UA', 'US', 'GB', 'DE', 'JP', 'BR'].every((code) => codes.includes(code)));

  // --- a long name must not widen the page: the success message prints it ---
  for (const longName of ['Wolfeschlegelsteinhausenbergerdorff Senior', 'A'.repeat(120)]) {
    await name.fill(longName);
    await email.fill('anna@example.com');
    await submit.click();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    check(`long name (${longName.length} characters): success shown, no sideways scroll`, (await success.isVisible()) && width <= 390, `document width ${width}`);
  }

  // --- ordinary addresses must still be accepted (guards against a pattern that is too strict) ---
  for (const good of ['anna@example.com', 'anna.maria+shop@example.co.uk', 'a@b.cd', 'анна@пример.рф']) {
    await name.fill('Anna');
    await email.fill(good);
    await submit.click();
    check(`valid email "${good}": accepted`, (await success.isVisible()) && !(await emailError.isVisible()));
  }

  check('no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
  check('no requests to other origins', foreignRequests.length === 0, foreignRequests.join(' | '));

  await page.screenshot({ path: process.env.SHOT || 'tests/mobile-390.png', fullPage: true });

  // --- other phone widths ---
  for (const width of [320, 360, 412]) {
    const narrow = await browser.newPage({ viewport: { width, height: 800 } });
    await narrow.goto(url, { waitUntil: 'load' });
    const docWidth = await narrow.evaluate(() => document.documentElement.scrollWidth);
    check(`no sideways scroll at ${width} px`, docWidth <= width, `document width ${docWidth}`);
    await narrow.close();
  }

  // --- scripts turned off: the visitor is told why sign-up does not work ---
  const noScriptContext = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const noScriptPage = await noScriptContext.newPage();
  await noScriptPage.goto(url, { waitUntil: 'load' });
  const note = noScriptPage.locator('#signup .noscript-note');
  const noteText = (await note.count()) === 1 ? (await note.textContent()) || '' : '';
  check('scripts off: a visible note in the sign-up block mentions JavaScript', /JavaScript/.test(noteText) && (await note.isVisible()), noteText.trim() || 'no note');
  await noScriptContext.close();

  await browser.close();

  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
