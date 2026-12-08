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
  await expect(page.getByRole('heading', { name: /^Temos R\$/ })).toBeVisible(); // v3: abre em "Onde estamos"
  const next = page.getByRole('button', { name: 'Próximo slide' });
  while (await next.isEnabled()) await next.click();
  await expect(page.getByText(/^(\d+) \/ \1/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Saídas', exact: true })).toBeVisible(); // último: detalhe das saídas
});

test('apresentação v3: observação na revisão, drill-down de uma saída com fornecedor e volta pelo teclado', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  await page.goto('/apresentacoes');
  await page.getByLabel('Observação para Despesas Fixas').fill('Aluguel da sede');
  const show = page.getByRole('checkbox', { name: /Mostrar nome do fornecedor Fornecedor Teste/ });
  await expect(show).not.toBeChecked(); // sem cara de empresa: oculto por padrão
  await show.check();
  await page.getByRole('button', { name: 'Gerar apresentação' }).click();
  await page.waitForURL('**/apresentacao/*');
  await expect(page.getByText(/^1 \/ /)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Como foi o ano' }).or(page.getByRole('heading', { name: /^Temos R\$/ }))).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByRole('heading', { name: 'Saídas', exact: true })).toBeVisible();
  await expect(page.getByText('Aluguel da sede')).toBeVisible();
  await page.getByRole('button', { name: 'Detalhar Despesas Fixas' }).click();
  await expect(page.getByRole('heading', { name: 'Despesas Fixas' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Fornecedor Teste' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Saídas', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Detalhar Despesas Fixas' })).toBeFocused();
  await page.getByRole('link', { name: 'PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Saídas detalhadas' })).toBeVisible();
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
  await expect(page.getByLabel('Conta atual para Taxa de Inscrição (Entrada)')).toHaveValue('');
  await expect(page.getByLabel('Conta atual para Fundo de Saúde (Saída)')).toHaveValue('2.1.1.02.0002'); // nome idêntico ao plano atual
  await expect(page.getByText('Escolhida automaticamente: nome idêntico ao plano atual.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Só pendentes (1)' })).toBeVisible();

  await page.goto('/importar?month=2024-03');
  await page.locator('input[type=file][multiple]').setInputFiles(files);
  const go = page.getByRole('button', { name: 'Importar março de 2024' });
  await expect(go).toBeDisabled();
  await page.getByLabel('Conta atual para Taxa de Inscrição (Entrada)').selectOption('1.1.1.01.0001');
  await expect(go).toBeEnabled();
  await go.click();
  await expect(page.getByRole('status').filter({ hasText: /^Importado\./ })).toBeVisible();

  await page.goto('/configuracoes#contas-legado');
  await expect(page.getByLabel('Conta atual para Taxa de Inscrição (Entrada)')).toHaveValue('1.1.1.01.0001');
  await expect(page.getByText(/Aparece em mar\/24/).first()).toBeVisible();

  // plano do Real Valor: cola o JSON da API (com campos a descartar), lê e salva; a conta nova aparece nos seletores
  const tipos = { success: true, data: [{ id: 9, nucleo_id: 1, descricao: 'Conta Teste', tipo: 'saida', plano_conta: { id: 2, nome: 'Conta Teste Nova', classificacao: '2.1.1.03.0998' } }] };
  await page.locator('input[type=file][aria-label="Arquivo JSON da lista de tipos"]').setInputFiles({ name: 'tipos.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(tipos)) });
  await expect(page.getByText(/Lido: 1 contas e 1 descrições/)).toBeVisible();
  await expect(page.getByText('Acrescenta 1 conta e 1 descrição; atualiza 0 nomes.')).toBeVisible();
  await page.getByRole('button', { name: 'Salvar plano' }).click();
  await expect(page.getByText(/^Plano salvo: 6\d contas e 77 descrições\./)).toBeVisible(); // junta ao plano em uso
  await expect(page.getByLabel('Conta atual para Fundo de Saúde (Saída)').locator('option', { hasText: '2.1.1.03.0998 · Conta Teste Nova' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Plano anterior restaurado.')).toBeVisible();
  await expect(page.getByLabel('Conta atual para Fundo de Saúde (Saída)').locator('option', { hasText: '2.1.1.03.0998' })).toHaveCount(0);
});

// Grava direto no emulador (como dono), para o teste de sócios não depender de outro teste.
const FS = 'http://127.0.0.1:8180/v1/projects/demo-tesouraria/databases/(default)/documents';
type V = string | number | boolean | V[] | { [k: string]: V };
const enc = (v: V): unknown => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
async function put(path: string, obj: { [k: string]: V }) {
  const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields: (enc(obj) as { mapValue: { fields: unknown } }).mapValue.fields }) });
  if (!r.ok) throw new Error(`seed ${path}: ${r.status}`);
}

test('sócios: lista em atraso baixa o CSV e grava o registro de auditoria antes do download', async ({ page }) => {
  // dados próprios (nomes fictícios): um mês importado e mensalidades com 3 devedores e 1 em dia
  const M = '2026-08';
  await put(`months/${M}`, {
    month: M, balancete: { month: M, openingCents: 100000, lines: [], totalReceitasCents: 0, totalDespesasCents: 0, resultCents: 0, accounts: [{ name: 'Conta Teste', cents: 100000 }], totalAccountsCents: 100000 },
    receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: { 'gil-e2e': 15000, 'julia-e2e': 15000 },
    check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '2026-09-01T12:00:00Z', sourceHashes: {},
  });
  const item = (month: string, paid: boolean) => ({ month, charge: 'Mensalidade', origin: 'Mensal', installment: '1/1', cents: 15000, paidCents: paid ? 15000 : 0, openCents: paid ? 0 : 15000, status: paid ? 'Pago' : 'Em aberto' });
  const ms = ['2026-06', '2026-07', '2026-08'];
  for (const [slug, name, open] of [['gil-e2e', 'Gil E2E', ['2026-06']], ['hana-e2e', 'Hana E2E', ['2026-07', '2026-08']], ['ivo-e2e', 'Ivo E2E', ms], ['julia-e2e', 'Júlia E2E', []]] as const)
    await put(`dues/${slug}`, { name, items: ms.map(m => item(m, !(open as readonly string[]).includes(m))), updatedAt: '2026-09-01T12:00:00Z' });

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  await page.goto('/socios');
  await page.getByRole('button', { name: /^Em atraso/ }).click();
  const table = page.getByRole('table', { name: 'Lista de sócios' });
  await expect(table.getByRole('row')).toHaveCount(4); // cabeçalho + 3 devedores
  await expect(table.getByRole('link', { name: 'Júlia E2E' })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar lista em atraso' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^em-atraso-\d{4}-\d{2}\.csv$/);
  await expect(page.getByText(/download ficou registrado/)).toBeVisible();

  const r = await fetch(`${FS}/exportLog`, { headers: { Authorization: 'Bearer owner' } });
  const docs = ((await r.json()) as { documents?: { fields: Record<string, Record<string, string>> }[] }).documents ?? [];
  expect(docs.map(d => [d.fields.kind.stringValue, d.fields.rowCount.integerValue, d.fields.byEmail.stringValue, !!d.fields.at.timestampValue])).toEqual([['inadimplencia-csv', '3', EMAIL, true]]);
});

test('futuro: corte de 20% em Alimentação mostra dinheiro a mais no caixa; hoje e histórico abrem', async ({ page }) => {
  // mês fechado próprio com Alimentação (dados sintéticos); os demais meses vêm dos testes anteriores
  const M = '2026-09', L = (code: string, name: string, kind: string, cents: number) => ({ code, name, level: code.split('.').length, kind, cents });
  await put(`months/${M}`, {
    month: M, balancete: { month: M, openingCents: 500000, lines: [L('1.1.1.01', 'Receitas de Associados', 'receita', 900000), L('1.1.1.01.0001', 'Mensalidades', 'receita', 900000), L('2.1.1.03', 'Despesas Administrativas', 'despesa', 700000), L('2.1.1.03.0001', 'Energia Elétrica', 'despesa', 100000), L('2.1.1.03.0024', 'Alimentação', 'despesa', 600000)], totalReceitasCents: 900000, totalDespesasCents: 700000, resultCents: 200000, accounts: [{ name: 'Conta Teste', cents: 700000 }], totalAccountsCents: 700000 },
    receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {},
    check: { xlsxReceitasCents: 900000, xlsxDespesasCents: 700000, receitasMatch: true, despesasMatch: true }, importedAt: '2026-10-01T12:00:00Z', sourceHashes: {},
  });

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  await page.goto('/futuro');
  await page.getByRole('group', { name: 'Corte em Alimentação' }).getByRole('button', { name: '−20%' }).click();
  await expect(page.getByRole('status').filter({ hasText: /a mais no caixa/ })).toContainText(/\+R\$ [\d.]+,\d{2}/);
  await expect(page.getByRole('status').filter({ hasText: /a mais no caixa/ })).not.toContainText('+R$ 0,00');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quanto temos' })).toBeVisible();

  await page.getByRole('link', { name: 'Histórico' }).first().click();
  await expect(page.getByRole('heading', { name: 'Meses fortes e fracos' })).toBeVisible();
});

test('orçamento: abre com a sobra para obras', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');
  await page.getByRole('link', { name: 'Orçamento' }).first().click();
  await expect(page.getByRole('heading', { name: 'Orçamento', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Sobra para obras|Falta para fechar o mês/ })).toBeVisible({ timeout: 15000 }); // primeira abertura compila a página no Vite
});

test('futuro: abre com a frase-resumo ou o aviso de falta de dados', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');
  await page.getByRole('link', { name: 'Futuro' }).first().click();
  await expect(page.getByRole('heading', { name: 'Futuro', level: 1 })).toBeVisible();
  await expect(page.getByText(/livre para obra|para completar a reserva|Obra "|Ainda não dá para projetar/).first()).toBeVisible({ timeout: 15000 });
});

test('natureza: filtros do histórico vão para a URL e o seletor aparece em Configurações', async ({ page }) => {
  const M = '2026-08', L = (code: string, name: string, kind: string, cents: number) => ({ code, name, level: code.split('.').length, kind, cents });
  await put(`months/${M}`, {
    month: M, balancete: { month: M, openingCents: 500000, lines: [L('1.1.1.01', 'Receitas de Associados', 'receita', 900000), L('1.1.1.01.0001', 'Mensalidades', 'receita', 900000), L('2.1.1.03', 'Despesas Administrativas', 'despesa', 700000), L('2.1.1.03.0001', 'Energia Elétrica', 'despesa', 100000), L('2.1.1.03.0024', 'Alimentação', 'despesa', 600000)], totalReceitasCents: 900000, totalDespesasCents: 700000, resultCents: 200000, accounts: [{ name: 'Conta Teste', cents: 700000 }], totalAccountsCents: 700000 },
    receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {},
    check: { xlsxReceitasCents: 900000, xlsxDespesasCents: 700000, receitasMatch: true, despesasMatch: true }, importedAt: '2026-09-01T12:00:00Z', sourceHashes: {},
  });
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');

  await page.goto('/historico');
  await expect(page.getByText(/Média por mês/)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Imprevisto', exact: true }).click();
  await page.getByRole('button', { name: 'Planejado', exact: true }).click();
  await expect(page).toHaveURL(/n=fixo(,|%2C)recorrente/);
  await expect(page.getByText(/Média por mês/)).toBeVisible();
  for (const n of ['Fixo', 'Recorrente']) await page.getByRole('button', { name: n, exact: true }).click();
  await expect(page.getByText('Marque ao menos uma natureza.')).toBeVisible();

  await page.goto('/configuracoes');
  await expect(page.getByLabel('Natureza de Manutenção predial')).toBeVisible({ timeout: 15000 });
});

test('futuro meta: card de sobra normal mostra a frase da meta', async ({ page }) => {
  const M = '2026-08', L = (code: string, name: string, kind: string, cents: number) => ({ code, name, level: code.split('.').length, kind, cents });
  await put(`months/${M}`, {
    month: M, balancete: { month: M, openingCents: 500000, lines: [L('1.1.1.01', 'Receitas de Associados', 'receita', 900000), L('1.1.1.01.0001', 'Mensalidades', 'receita', 900000), L('2.1.1.03', 'Despesas Administrativas', 'despesa', 700000), L('2.1.1.03.0001', 'Energia Elétrica', 'despesa', 100000), L('2.1.1.03.0024', 'Alimentação', 'despesa', 600000)], totalReceitasCents: 900000, totalDespesasCents: 700000, resultCents: 200000, accounts: [{ name: 'Conta Teste', cents: 700000 }], totalAccountsCents: 700000 },
    receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {},
    check: { xlsxReceitasCents: 900000, xlsxDespesasCents: 700000, receitasMatch: true, despesasMatch: true }, importedAt: '2026-09-01T12:00:00Z', sourceHashes: {},
  });
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL('**/');
  await page.goto('/futuro');
  await expect(page.getByRole('heading', { name: 'Sobra normal e meta' })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/para a meta de R\$\s5\.000,00|acima da meta/).first()).toBeVisible();
  await expect(page.getByText(/Depois da reserva de imprevistos/)).toBeVisible();
});
