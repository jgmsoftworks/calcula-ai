import { test, expect } from '../playwright-fixture';

const expenses = Array.from({ length: 14 }, (_, index) => ({
  id: 'synthetic-expense-' + index, nome: 'Despesa sintética ' + index,
  descricao: 'Descrição de teste', valor: 100 + index, categoria_id: null, ativo: true, created_at: '',
}));

test('despesas e markups mantêm seus controles acessíveis sem rolagem horizontal', async ({ page }, testInfo) => {
  const configs: Record<string, unknown> = {
    markups_blocos: [{ id: 'synthetic-retail', nome: 'Varejo sintético', gastoSobreFaturamento: 0, impostos: 0,
      taxasMeiosPagamento: 0, comissoesPlataformas: 0, outros: 0, valorEmReal: 0, lucroDesejado: 20, periodo: 'todos' }],
    faturamentos_historicos: [{ id: 'synthetic-revenue', mes: new Date().toISOString(), valor: 10000 }],
    'checkbox-states-synthetic-retail': { 'synthetic-expense-0': true },
  };
  const categoryWrites: string[] = [];
  await page.route('**/rest/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').pop();
    let data: unknown = [];
    if (table === 'get_my_access') data = { can_access: true, reason: 'active', server_now: new Date().toISOString(), access_mode: 'legacy', plan: 'Empresarial', trial_ends_at: null, subscription_status: 'active', is_admin: false, has_subscription: true };
    if (table === 'despesas_fixas') data = expenses;
    if (table === 'categorias_despesas_fixas' && request.method() !== 'GET') categoryWrites.push(request.method());
    if (table === 'categorias_despesas_fixas') data = [
      { id: 'synthetic-category-1', nome: 'Despesas administrativas e operacionais', descricao: 'Categoria de teste', ativo: true, created_at: '' },
      { id: 'synthetic-category-2', nome: 'Investimentos', descricao: null, ativo: true, created_at: '' },
    ];
    if (table === 'user_configurations') {
      const key = url.searchParams.get('type')?.replace(/^eq\./, '');
      data = request.method() === 'GET' ? (key && key in configs ? { configuration: configs[key] } : null) : null;
    }
    if (request.method() !== 'GET') data = table === 'get_my_access' ? data : null;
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
  await expect(retailCard.getByLabel('Lucro desejado', { exact: true })).toBeVisible();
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
});
