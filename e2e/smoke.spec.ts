import { expect, test } from '@playwright/test';
import { EMAIL, OUT, PASSWORD } from './global-setup';

test('login, importa mês, painel mostra total e apresentação chega ao último slide', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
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

test('importar: extrato ilegível vira erro do mês e a planilha de Mensalidades mostra o resumo antes de confirmar', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  await page.goto('/importar');
  await page.locator('input[type=file]').setInputFiles(['balancete-2026-10.pdf', 'extrato-2026-10.ofx', 'mensalidades-2026.xlsx'].map(f => `${OUT}/${f}`));
  await expect(page.getByText('erro de leitura', { exact: true })).toBeVisible();
  await expect(page.getByText('Nada a importar: remova os arquivos com erro acima.')).toBeVisible();
  const dues = page.getByRole('region', { name: 'Mensalidades' });
  await expect(dues.getByText('ago/26 a out/26')).toBeVisible();
  await expect(dues.getByRole('button', { name: 'Importar mensalidades' })).toBeEnabled();
});

test('importar: cartão do mês recusa arquivo de outro tipo e aceita o certo', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  await page.goto('/importar');
  await page.getByRole('link', { name: /^outubro de 2026:/ }).click();
  await expect(page.getByRole('heading', { name: 'Outubro de 2026' })).toBeVisible();
  await page.getByLabel(/arquivo\s*: Despesas/).setInputFiles(`${OUT}/receitas-2026-10.xlsx`);
  await expect(page.getByRole('article', { name: 'Despesas: Arquivo recusado' })).toContainText('planilha de Receitas de out/26');
  await page.getByLabel(/arquivo\s*: Despesas/).setInputFiles(`${OUT}/despesas-2026-10.xlsx`);
  // mês já gravado: a planilha de Despesas entra sozinha; o resto vem do que está gravado
  await expect(page.getByRole('article', { name: 'Despesas: Arquivo selecionado' })).toBeVisible();
  await expect(page.getByText('1 arquivo selecionado')).toBeVisible();
  await page.getByRole('button', { name: 'Importar outubro de 2026' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Importado\./ })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Despesas: Importado' })).toBeVisible();
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page).toHaveURL(/month=2026-09/);
});

test('Real Valor antigo: conta sem conta atual bloqueia o mês; escolhida no próprio mês, importa', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  const files = ['balancete', 'entradas', 'saidas'].map(k => `${OUT}/legado-${k}-2024-03.pdf`);
  await page.goto('/importar');
  await page.locator('input[type=file]').setInputFiles(files);
  await expect(page.getByText(/1 nome do Real Valor antigo sem conta atual/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Importar mar/24' })).toBeDisabled();

  await page.goto('/configuracoes#contas-legado');
  await expect(page.getByLabel('Conta atual para Mensalidade (Entrada)')).toHaveValue('');
  await expect(page.getByLabel('Conta atual para Fundo de Saúde (Saída)')).toHaveValue('2.1.1.02.0002'); // nome idêntico ao plano atual
  await expect(page.getByText('Escolhida automaticamente: nome idêntico ao plano atual.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Só pendentes (1)' })).toBeVisible();

  await page.goto('/importar?month=2024-03');
  await page.locator('input[type=file][multiple]').setInputFiles(files);
  const go = page.getByRole('button', { name: 'Importar março de 2024' });
  await expect(go).toBeDisabled();
  await page.getByLabel('Conta atual para Mensalidade (Entrada)').selectOption('1.1.1.01.0001');
  await expect(go).toBeEnabled();
  await go.click();
  await expect(page.getByRole('status').filter({ hasText: /^Importado\./ })).toBeVisible();

  await page.goto('/configuracoes#contas-legado');
  await expect(page.getByLabel('Conta atual para Mensalidade (Entrada)')).toHaveValue('1.1.1.01.0001');
  await expect(page.getByText(/Aparece em mar\/24/).first()).toBeVisible();
});

test('sócios: exportar a inadimplência em CSV grava o registro de auditoria antes do download', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  // a página de sócios precisa de um mês importado (o primeiro teste importa out/2026) e da planilha de Mensalidades
  await page.goto('/importar');
  await page.locator('input[type=file]').setInputFiles(`${OUT}/mensalidades-2026.xlsx`);
  await page.getByRole('region', { name: 'Mensalidades' }).getByRole('button', { name: 'Importar mensalidades' }).click();
  await expect(page.getByText('Mensalidades importadas.')).toBeVisible();

  await page.goto('/socios?aba=inadimplencia');
  await expect(page.getByRole('table', { name: 'Devedores por faixa de atraso' }).getByRole('row')).toHaveCount(5); // cabeçalho + 4 devedores
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^inadimplencia-2026-10\.csv$/);
  await expect(page.getByText(/exportação ficou registrada/)).toBeVisible();

  const r = await fetch('http://127.0.0.1:8180/v1/projects/demo-tesouraria/databases/(default)/documents/exportLog', { headers: { Authorization: 'Bearer owner' } });
  const docs = ((await r.json()) as { documents?: { fields: Record<string, Record<string, string>> }[] }).documents ?? [];
  expect(docs.map(d => [d.fields.kind.stringValue, d.fields.rowCount.integerValue, d.fields.byEmail.stringValue, !!d.fields.at.timestampValue])).toEqual([['inadimplencia-csv', '4', EMAIL, true]]);
});
