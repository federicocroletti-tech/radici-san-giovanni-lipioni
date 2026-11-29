import { expect, test } from '@playwright/test';

test('visitor can keep a private suggestion draft offline and restore it in the same tab', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await page.goto('/suggerimenti');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await page
    .getByLabel('Il tuo suggerimento')
    .fill('A clearer description of the village guide would help.');
  await page.getByRole('button', { name: 'Salva bozza' }).click();
  await expect(page.locator('.success-message')).toContainText(
    'Bozza salvata solo in questa scheda',
  );

  await context.setOffline(true);
  await expect(
    page.getByText('Sei offline. La bozza resta disponibile in questa scheda.'),
  ).toBeVisible();
  await expect(page.getByLabel('Il tuo suggerimento')).toHaveValue(
    'A clearer description of the village guide would help.',
  );
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByLabel('Il tuo suggerimento')).toHaveValue(
    'A clearer description of the village guide would help.',
  );
  await expect(
    page.getByRole('link', { name: 'Apri il modulo ufficiale per idee e proposte' }),
  ).toHaveAttribute('href', 'https://www.comune.sangiovannilipioni.ch.it/it/new-issue');

  await page.getByRole('button', { name: 'Elimina la bozza da questa scheda' }).click();
  await expect(page.getByLabel('Il tuo suggerimento')).toHaveValue('');
});

test('suggestion form validates length and recovers when session storage is unavailable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'radici-visitor-suggestion-draft-v1') {
        throw new DOMException('Storage is full', 'QuotaExceededError');
      }
      originalSetItem.call(this, key, value);
    };
  });
  await page.goto('/suggerimenti');

  const message = page.getByLabel('Il tuo suggerimento');
  await page.getByRole('button', { name: 'Salva bozza' }).click();
  await expect(page.getByRole('alert')).toContainText('Scrivi un suggerimento');

  await message.fill('This suggestion is long enough to pass validation.');
  await page.getByRole('button', { name: 'Salva bozza' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Non è stato possibile salvare la bozza in questa scheda.',
  );
  await expect(message).toHaveValue('This suggestion is long enough to pass validation.');
});

test('suggestion page is localized in Italian, English and French', async ({ page }) => {
  await page.goto('/suggerimenti');

  for (const [language, heading] of [
    ['it', 'Suggerisci un miglioramento'],
    ['en', 'Suggest an improvement'],
    ['fr', 'Proposer une amélioration'],
  ]) {
    const languageSelect = page.locator('.language-select');
    if ((await languageSelect.inputValue()) !== language) {
      await languageSelect.selectOption(language);
    }
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  }
});
