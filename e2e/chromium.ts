/**
 * Starts Chromium, Google Chrome or Microsoft Edge with an unpacked extension. Chrome and Edge
 * ignore `--load-extension` since version 137, so the extension is loaded through the DevTools
 * protocol instead, which works in every Chromium from version 126 on.
 * https://chromedevtools.github.io/devtools-protocol/tot/Extensions/#method-loadUnpacked
 */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';

type Options = NonNullable<Parameters<typeof chromium.launchPersistentContext>[1]>;

export const { CHROMIUM_PATH = '/usr/bin/chromium', COVERAGE } = process.env;

export async function launchWithExtension(
  profile: string,
  extension: string,
  options: Options = {},
): Promise<BrowserContext> {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: CHROMIUM_PATH,
    headless: false,
    ...options,
    // Playwright turns extensions off unless told otherwise.
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--headless=new', '--enable-unsafe-extension-debugging', ...(options.args ?? [])],
  });
  try {
    const devtools = await context.browser()!.newBrowserCDPSession();
    await devtools.send('Extensions.loadUnpacked', { path: extension });
  } catch (error) {
    await context.close();
    throw error;
  }
  if (COVERAGE) await recordCoverage(context, COVERAGE);
  return context;
}

/**
 * Keeps what the extension's pages run, for scripts/browser-coverage.mjs. Coverage has to be
 * collected before a page closes, so closing pages and the browser waits for it.
 */
async function recordCoverage(context: BrowserContext, folder: string) {
  await mkdir(folder, { recursive: true });
  const open = new Set<Page>();
  const save = async (page: Page) => {
    if (!open.delete(page)) return;
    const entries = await page.coverage.stopJSCoverage().catch(() => []);
    const ours = entries.filter(({ url }) => url.startsWith('chrome-extension://'));
    if (ours.length) await writeFile(join(folder, `${randomUUID()}.json`), JSON.stringify(ours));
  };
  const newPage = context.newPage.bind(context);
  context.newPage = async () => {
    const page = await newPage();
    // Before the first navigation, so that boot.js is measured too.
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
    open.add(page);
    const close = page.close.bind(page);
    page.close = async (options) => {
      await save(page);
      return close(options);
    };
    return page;
  };
  const closeContext = context.close.bind(context);
  context.close = async (options) => {
    await Promise.all([...open].map(save));
    return closeContext(options);
  };
}
