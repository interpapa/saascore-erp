import { test as base, expect, Page } from '@playwright/test';

export interface ObservabilityHandles {
  assertZeroErrors: () => void;
  allowStatus: (status: number) => void;
}

export function attachPageGuards(page: Page, label = 'main') {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const badResponses: string[] = [];
  const dialogs: string[] = [];
  const allowedStatuses = new Set<number>();

  page.on('pageerror', (err) => {
    pageErrors.push(`[${label} pageerror] ${err.message}`);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('favicon.ico')) {
        consoleErrors.push(`[${label} console.error] ${txt}`);
      }
    }
  });

  page.on('dialog', async (dialog) => {
    dialogs.push(`[${label} unexpected dialog ${dialog.type()}] ${dialog.message()}`);
    await dialog.dismiss().catch(() => {});
  });

  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (allowedStatuses.has(status)) return;
    if (status >= 500 || status === 401 || status === 403) {
      if (url.includes('localhost') || url.includes('127.0.0.1') || url.includes('vercel.app') || url.includes('supabase.co')) {
        badResponses.push(`[${label} HTTP ${status}] ${url}`);
      }
    }
  });

  page.on('requestfailed', (req) => {
    const errText = req.failure()?.errorText || '';
    if (errText === 'net::ERR_ABORTED') return;
    badResponses.push(`[${label} requestfailed ${errText}] ${req.url()}`);
  });

  return {
    allowStatus(status: number) {
      allowedStatuses.add(status);
    },
    assertZeroErrors() {
      expect(pageErrors, `Excepciones JS/Hydration detectadas en ${label}`).toEqual([]);
      expect(consoleErrors, `Errores console.error detectados en ${label}`).toEqual([]);
      expect(dialogs, `Alert/Confirm/XSS inesperado en ${label}`).toEqual([]);
      expect(badResponses, `Respuestas HTTP fallidas (401/403/500+) en ${label}`).toEqual([]);
    },
  };
}

export async function assertNoMobileHorizontalOverflow(page: Page, routeLabel: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `Overflow horizontal detectado en móvil para ${routeLabel}`).toBeLessThanOrEqual(2);
}

export const test = base.extend<{ guards: ObservabilityHandles }>({
  guards: async ({ page }, use, testInfo) => {
    const label = testInfo.project.name;
    const handle = attachPageGuards(page, label);
    await use(handle);
    handle.assertZeroErrors();
  },
});

export { expect };
