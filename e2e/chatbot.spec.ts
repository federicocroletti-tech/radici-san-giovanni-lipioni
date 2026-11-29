import { expect, test } from '@playwright/test';

test('chatbot keeps a usable conversation area on short mobile screens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 400 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  const suggestionsToggle = panel.getByRole('button', { name: 'Domande suggerite' });
  await expect(panel).toBeVisible();
  await expect(suggestionsToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel.locator('.quick-prompts')).toBeHidden();

  const layout = await panel.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const log = element.querySelector('.chat-log')!.getBoundingClientRect();
    return {
      withinViewport:
        bounds.left >= 0 &&
        bounds.top >= 0 &&
        bounds.right <= window.innerWidth &&
        bounds.bottom <= window.innerHeight,
      width: bounds.width,
      logHeight: log.height,
    };
  });
  expect(layout.withinViewport).toBe(true);
  expect(layout.width).toBeGreaterThanOrEqual(370);
  expect(layout.logHeight).toBeGreaterThanOrEqual(140);

  await suggestionsToggle.click();
  await expect(suggestionsToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.locator('.quick-prompts button').first()).toBeVisible();
});

test('chatbot panel has a wider desktop layout', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  await expect(panel).toBeVisible();
  await expect
    .poll(() => panel.evaluate((element) => element.getBoundingClientRect().width))
    .toBeGreaterThanOrEqual(470);
});

test('translated chatbot prompts fit a narrow mobile panel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.language-select').selectOption('fr');
  await page.setViewportSize({ width: 320, height: 400 });
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  const suggestionsToggle = panel.getByRole('button', { name: 'Questions suggérées' });
  await suggestionsToggle.click();
  await expect(suggestionsToggle).toHaveAttribute('aria-expanded', 'true');

  const overflow = await panel.locator('.quick-prompts .chip').evaluateAll((buttons) =>
    buttons
      .filter(
        (button) =>
          button.scrollWidth > button.clientWidth + 1 ||
          button.scrollHeight > button.clientHeight + 1,
      )
      .map((button) => ({
        text: button.textContent?.trim(),
        clientWidth: button.clientWidth,
        scrollWidth: button.scrollWidth,
        clientHeight: button.clientHeight,
        scrollHeight: button.scrollHeight,
      })),
  );
  expect(overflow).toEqual([]);
  const headerOverlaps = await panel.evaluate((element) => {
    const title = element.querySelector('h2')!.getBoundingClientRect();
    const newChat = element.querySelector('.chat-header-actions .text-button')!.getBoundingClientRect();
    return title.right > newChat.left && title.bottom > newChat.top;
  });
  expect(headerOverlaps).toBe(false);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
});

test('approved place answers show their registered supporting source @critical-flow:chatbot-sources', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  await panel
    .getByLabel('Scrivi la tua domanda')
    .fill('La scheda CEI identifica la Chiesa di Santa Maria delle Grazie come parrocchia?');
  await panel.getByRole('button', { name: 'Invia' }).click();

  await expect(panel.locator('[data-evidence-status="attributed"]')).toBeVisible();
  const citations = panel.locator('.chatbot-citations');
  await expect(citations).toBeVisible();
  await expect(
    citations.getByRole('link', {
      name: 'San Giovanni Lipioni (CH) | Chiesa di Santa Maria delle Grazie',
    }),
  ).toHaveAttribute(
    'href',
    'https://www.beweb.chiesacattolica.it/edificios/edificio/26939/San+Giovanni+Lipioni+%28CH%29+%7C+Chiesa+di+Santa+Maria+delle+Grazie',
  );
  await expect(citations).toContainText("La scheda CEI identifica l'edificio");
});

test('unapproved historical dates are not returned as facts', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  await panel
    .getByLabel('Scrivi la tua domanda')
    .fill('In quale secolo è stata costruita la Chiesa di Santa Maria delle Grazie?');
  await panel.getByRole('button', { name: 'Invia' }).click();

  await expect(panel.locator('[data-evidence-status="unknown"]')).toBeVisible();
  await expect(panel.locator('.chatbot-citations')).toHaveCount(0);
});

test('practical details without current sources are explicitly unavailable', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  await panel
    .getByLabel('Scrivi la tua domanda')
    .fill('Quali sono gli orari della Chiesa di Santa Maria delle Grazie?');
  await panel.getByRole('button', { name: 'Invia' }).click();

  await expect(panel.locator('[data-evidence-status="practical-unverified"]')).toBeVisible();
  await expect(panel.locator('.chatbot-citations')).toHaveCount(0);
});

test('offline project guidance is visibly marked as demo content', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  await panel.getByLabel('Scrivi la tua domanda').fill('Cosa offre il progetto Radici?');
  await panel.getByRole('button', { name: 'Invia' }).click();

  await expect(panel.locator('[data-evidence-status="demo"]')).toBeVisible();
  await expect(panel.locator('.chatbot-citations')).toHaveCount(0);
});

test('requests outside the guide domain are refused', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.chat-fab').click();

  const panel = page.locator('.chat-panel');
  await panel.getByLabel('Scrivi la tua domanda').fill('Qual è la capitale del Giappone?');
  await panel.getByRole('button', { name: 'Invia' }).click();

  await expect(panel.locator('[data-evidence-status="out-of-domain"]')).toBeVisible();
  await expect(panel.locator('.chatbot-citations')).toHaveCount(0);

  await panel.getByLabel('Scrivi la tua domanda').fill('Quali ristoranti consigli a Parigi?');
  await panel.getByRole('button', { name: 'Invia' }).click();
  await expect(panel.locator('[data-evidence-status="out-of-domain"]')).toHaveCount(2);
});

test('approved-source retrieval works in English and French', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Rifiuta opzionali' }).click();
  await page.locator('.chat-fab').click();
  await page.locator('.language-select').selectOption('en');

  let panel = page.locator('.chat-panel');
  await panel
    .getByLabel('Write your question')
    .fill('Is Santa Maria delle Grazie listed as a parish church?');
  await panel.getByRole('button', { name: 'Send' }).click();
  await expect(panel.locator('[data-evidence-status="attributed"]')).toBeVisible();
  await expect(panel.locator('.chatbot-citations')).toContainText('Conferenza Episcopale Italiana');

  await page.locator('.language-select').selectOption('fr');
  panel = page.locator('.chat-panel');
  await panel
    .getByLabel('Écris ta question')
    .fill('La fiche CEI classe-t-elle Santa Maria comme église paroissiale ?');
  await panel.getByRole('button', { name: 'Envoyer' }).click();
  await expect(panel.locator('[data-evidence-status="attributed"]')).toHaveCount(2);
  await expect(panel.locator('.chatbot-citations')).toHaveCount(2);
  await expect(panel.locator('.chatbot-citations').last()).toContainText(
    'Conferenza Episcopale Italiana',
  );
});
