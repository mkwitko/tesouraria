import { expect, test } from '@playwright/test';
import { EMAIL, OUT, PASSWORD } from './global-setup';

test('login, importa mês, painel mostra total e apresentação chega ao último slide', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  await page.goto('/importar');
  await page.locator('input[type=file]').setInputFiles(['balancete-2026-10.pdf', 'receitas-2026-10.xlsx', 'despesas-2026-10.xlsx'].map(f => `${OUT}/${f}`));
  await page.getByRole('button', { name: 'Importar 1 mês' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Importado\./ })).toBeVisible();

  await page.goto('/');
  await expect(page.getByText(/1\.230,00/).first()).toBeVisible();

  await page.goto('/apresentacoes');
  await page.getByRole('button', { name: 'Gerar apresentação' }).click();
  await page.waitForURL('**/apresentacao/*');
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Próximo slide' }).click();
  await expect(page.getByText('8 / 8')).toBeVisible();
});
