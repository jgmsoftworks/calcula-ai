import { test, expect } from '../playwright-fixture';

const expenses = Array.from({ length: 14 }, (_, index) => ({
  id: 'synthetic-expense-' + index, nome: 'Despesa sintética ' + index,
  descricao: 'Descrição de teste', valor: index === 0 ? 5343 : 100 + index, categoria_id: null, ativo: true, created_at: '',
}));

test('despesas e markups mantêm seus controles acessíveis sem rolagem horizontal', async ({ page }, testInfo) => {
  const configs: Record<string, unknown> = {
    markups_blocos: [{ id: 'synthetic-retail', nome: 'Varejo sintético', gastoSobreFaturamento: 0, impostos: 0,
      taxasMeiosPagamento: 0, comissoesPlataformas: 0, outros: 0, valorEmReal: 0, lucroDesejado: 15, periodo: 'todos' },
      { id: 'synthetic-fixed', nome: 'Taxa fixa sintética', gastoSobreFaturamento: 0, impostos: 0,
        taxasMeiosPagamento: 0, comissoesPlataformas: 0, outros: 0, valorEmReal: 0, lucroDesejado: 15, periodo: 'todos' }],
    faturamentos_historicos: [{ id: 'synthetic-revenue', mes: new Date().toISOString(), valor: 10000 }],
    'checkbox-states-synthetic-retail': { 'synthetic-expense-0': true, 'tax-1': true, 'fee-1': true, 'other-1': true },
    'checkbox-states-synthetic-fixed': { 'synthetic-expense-0': true, 'tax-1': true, 'fee-1': true, 'other-1': true, 'fixed-1': true },
  };
  const categoryWrites: string[] = [];
  const markupDeletes: string[] = [];
  const markupRenames: Array<{ id: string | null; nome: string }> = [];
  const databaseMarkups = [
    { id: 'database-retail', nome: 'Varejo sintético' },
    { id: 'database-fixed', nome: 'Taxa fixa sintética' },
    { id: 'database-unloaded', nome: 'Markup não carregado' },
  ];
  await page.route('**/rest/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').pop();
    // This fixture represents a returning user. The home test exercises the first visit.
    if (table === 'user_configurations' && url.searchParams.get('type') === 'eq.calculeco_welcome_v1') {
      return route.fulfill({ json: { configuration: { seen: true } } });
    }
    let data: unknown = [];
    if (table === 'get_my_access') data = { can_access: true, reason: 'active', server_now: new Date().toISOString(), access_mode: 'legacy', plan: 'Empresarial', trial_ends_at: null, subscription_status: 'active', is_admin: false, has_subscription: true };
    if (table === 'despesas_fixas') data = expenses;
    if (table === 'encargos_venda') data = [
      { id: 'tax-1', nome: 'Imposto sintético', valor_percentual: 3.95, valor_fixo: 0, ativo: true },
      { id: 'fee-1', nome: 'Taxa sintética', valor_percentual: 3.89, valor_fixo: 0, ativo: true },
      { id: 'other-1', nome: 'Outro sintético', valor_percentual: 3.86, valor_fixo: 0, ativo: true },
      { id: 'fixed-1', nome: 'Taxa fixa sintética', valor_percentual: 0, valor_fixo: 2, ativo: true },
    ];
    if (table === 'categorias_despesas_fixas' && request.method() !== 'GET') categoryWrites.push(request.method());
    if (table === 'categorias_despesas_fixas') data = [
      { id: 'synthetic-category-1', nome: 'Despesas administrativas e operacionais', descricao: 'Categoria de teste', ativo: true, created_at: '' },
      { id: 'synthetic-category-2', nome: 'Investimentos', descricao: null, ativo: true, created_at: '' },
    ];
    if (table === 'markups') {
      const nome = url.searchParams.get('nome')?.replace(/^eq\./, '');
      const id = url.searchParams.get('id')?.replace(/^eq\./, '') ?? null;
      if (request.method() === 'GET') data = databaseMarkups.filter(m => !nome || m.nome === nome);
      if (request.method() === 'DELETE') {
        markupDeletes.push(id ?? 'unscoped');
        expect(url.searchParams.get('user_id')).toMatch(/^eq\./);
        data = databaseMarkups.filter(m => m.id === id);
      }
      if (request.method() === 'PATCH') {
        const payload = request.postDataJSON();
        const nome = payload.nome;
        // Updates of calculated fields are separate from an explicit rename.
        if (Object.keys(payload).length === 1 && typeof nome === 'string') markupRenames.push({ id, nome });
        const row = databaseMarkups.find(m => m.id === id);
        if (row) row.nome = nome;
        data = row ? [row] : [];
      }
    }
    if (table === 'receitas' && request.method() === 'PATCH') throw new Error('Receitas não devem ser desvinculadas por uma chamada separada.');
    if (table === 'user_configurations') {
      const key = url.searchParams.get('type')?.replace(/^eq\./, '');
      data = request.method() === 'GET' ? (key && key in configs ? { configuration: configs[key] } : null) : null;
    }
    if (request.method() !== 'GET' && table !== 'get_my_access' && !(table === 'markups' && ['PATCH', 'DELETE'].includes(request.method()))) data = null;
    await route.fulfill({ status: 200, json: data });
  });

  await page.goto('/e2e/fixtures/movement-design.html?expenses=1');
  await expect(page.getByRole('heading', { name: 'Despesas Fixas', exact: true })).toHaveClass(/sr-only/);
  await page.getByRole('button', { name: 'Editar Despesa sintética 0', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Nome da despesa')).toHaveValue('Despesa sintética 0');
  await expect(dialog.getByRole('button', { name: 'Nova categoria' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Atualizar', exact: true })).toBeInViewport();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('expense-dialog.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();

  await page.getByRole('button', { name: 'Categorias', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Gerenciar Categorias' });
  const search = dialog.getByRole('textbox', { name: 'Buscar categoria' });
  await expect(search).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Adicionar Categoria', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('list', { name: 'Categorias cadastradas' }).getByRole('listitem')).toHaveCount(2);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('expense-categories.png'), animations: 'disabled' });
  await search.fill('categoria inexistente');
  await expect(dialog.getByText('Nenhuma categoria encontrada')).toBeVisible();
  await expect(search).toHaveValue('categoria inexistente');
  await dialog.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(dialog.getByRole('list', { name: 'Categorias cadastradas' }).getByRole('listitem')).toHaveCount(2);
  const category = dialog.getByRole('listitem').filter({ hasText: 'Investimentos' });
  await category.getByRole('button', { name: 'Editar Investimentos', exact: true }).click();
  const categoryList = dialog.getByRole('list', { name: 'Categorias cadastradas' });
  await expect(categoryList.getByLabel('Nome da categoria', { exact: true })).toHaveValue('Investimentos');
  await categoryList.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(category.getByRole('button', { name: 'Editar Investimentos', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(categoryWrites).toEqual([]);

  await page.goto('/e2e/fixtures/movement-design.html?markups=1');
  await expect(page.getByRole('heading', { name: 'Configuração de Markups', exact: true })).toHaveClass(/sr-only/);
  const subrecipeCard = page.getByRole('region', { name: 'Subreceita', exact: true });
  const retailCard = page.getByRole('region', { name: 'Varejo sintético', exact: true });
  await expect(subrecipeCard).toBeVisible();
  await expect(retailCard).toBeVisible();
  await expect(subrecipeCard.getByRole('button')).toHaveCount(0);
  await expect(subrecipeCard.getByRole('textbox')).toHaveCount(0);
  await expect(subrecipeCard.getByRole('combobox')).toHaveCount(0);
  const desiredProfit = retailCard.getByLabel('Lucro desejado', { exact: true });
  const cmv = retailCard.getByRole('group', { name: 'CMV máximo', exact: true });
  await expect(desiredProfit).toBeVisible();
  await expect(cmv).toContainText('19,87%');
  await expect(retailCard.getByText('5,0327', { exact: true })).toBeVisible();
  await expect(cmv.getByText('Antes da taxa fixa')).toHaveCount(0);
  await expect(subrecipeCard.getByRole('group', { name: 'CMV máximo', exact: true })).toHaveCount(0);
  const fixedCmv = page.getByRole('region', { name: 'Taxa fixa sintética', exact: true }).getByRole('group', { name: 'CMV máximo', exact: true });
  await expect(fixedCmv).toContainText('19,87%');
  await expect(fixedCmv.getByText('Antes da taxa fixa')).toBeVisible();
  const configure = retailCard.getByRole('button', { name: 'Configurar', exact: true });
  await expect(configure).toHaveText('');
  await expect(configure).toHaveCSS('border-top-width', '0px');
  await expect(desiredProfit).toHaveCSS('font-size', await cmv.getByText('19,87%', { exact: true }).evaluate(el => getComputedStyle(el).fontSize));
  await expect(desiredProfit).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(desiredProfit).toHaveCSS('border-top-width', '0px');
  // Tailwind's shadow-none can compute as layers with zero-size transparent shadows.
  await expect(desiredProfit).toHaveCSS('box-shadow', /^(none|rgba\(0, 0, 0, 0\) 0px 0px 0px 0px(?:, rgba\(0, 0, 0, 0\) 0px 0px 0px 0px)*)$/);
  if (page.viewportSize()!.width >= 1280) {
    const period = await retailCard.getByRole('combobox', { name: 'Período:' }).boundingBox();
    const gear = await configure.boundingBox();
    expect(Math.abs(period!.y - gear!.y)).toBeLessThan(8);
  }
  await desiredProfit.click();
  await expect(desiredProfit).toHaveValue('15');
  await expect(desiredProfit).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(desiredProfit).toHaveCSS('text-decoration-line', 'underline');
  await desiredProfit.fill('10');
  await expect(desiredProfit).toHaveValue('10');
  await expect(cmv).toContainText('24,87%');
  await desiredProfit.blur();
  await expect(desiredProfit).toHaveValue('10,00%');
  await expect(cmv).toContainText('24,87%');
  await expect(fixedCmv).toContainText('19,87%');
  await expect.poll(async () => {
    const sub = await subrecipeCard.boundingBox();
    const retail = await retailCard.boundingBox();
    return !!sub && !!retail && Math.abs(sub.x - retail.x) <= 1
      && Math.abs(sub.width - retail.width) <= 1 && retail.y >= sub.y + sub.height - 1;
  }).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('markups.png'), fullPage: true, animations: 'disabled' });
  await retailCard.getByRole('button', { name: 'Configurar', exact: true }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Despesa sintética 0', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Considerar' }).first()).toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Salvar Configurações' })).toBeInViewport();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('markup-cost-dialog.png'), animations: 'disabled' });
  await dialog.getByRole('tab', { name: 'Folha de Pagamento' }).click();
  await expect(dialog.getByText('Nenhum funcionário cadastrado')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // An absent local card is not consent to delete a database row.
  expect(markupDeletes).toEqual([]);
  const fixedCard = page.getByRole('region', { name: 'Taxa fixa sintética', exact: true });
  const deleteTrigger = fixedCard.getByRole('button', { name: 'Excluir Taxa fixa sintética', exact: true });
  await deleteTrigger.click();
  const confirmation = page.getByRole('alertdialog', { name: 'Excluir Taxa fixa sintética?' });
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByText(/receitas vinculadas a ele perderão o markup/)).toBeVisible();
  expect(markupDeletes).toEqual([]);
  await confirmation.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(fixedCard).toBeVisible();
  expect(markupDeletes).toEqual([]);

  await deleteTrigger.click();
  await confirmation.getByRole('button', { name: 'Excluir markup', exact: true }).click();
  await expect(fixedCard).toHaveCount(0);
  expect(markupDeletes).toEqual(['database-fixed']);
  await expect(retailCard).toBeVisible();

  await retailCard.getByRole('button', { name: 'Editar nome de Varejo sintético' }).click();
  dialog = page.getByRole('dialog', { name: 'Editar Nome do Bloco' });
  await dialog.getByLabel('Nome do bloco').fill('Varejo renomeado');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Varejo renomeado', exact: true })).toBeVisible();
  expect(markupRenames).toEqual([{ id: 'database-retail', nome: 'Varejo renomeado' }]);
  expect(markupDeletes).toEqual(['database-fixed']);
});
