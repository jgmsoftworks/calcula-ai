import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test, expect } from '../playwright-fixture';

const types = [{ id: 'cake', nome: 'Bolos' }, { id: 'filling', nome: 'Recheios' }];
const makeRecipe = (id: string, nome: string, index: number, isSub = false) => ({
  id, nome, numero_sequencial: index, user_id: '00000000-0000-4000-8000-000000000001',
  tipo_produto_id: isSub ? 'filling' : 'cake', tipo_produto: types[isSub ? 1 : 0],
  markup_id: isSub ? 'sub' : 'credit',
  markup: { id: isSub ? 'sub' : 'credit', nome: isSub ? 'Sub-receita' : 'Crédito', tipo: isSub ? 'sub_receita' : 'normal', margem_lucro: 7 },
  preco_venda: isSub ? 12 : 40, rendimento_valor: isSub ? 3 : 1, rendimento_unidade: 'un', status: 'finalizada',
  tempo_preparo_total: 30, tempo_preparo_mao_obra: 10,
  ingredientes: [{ quantidade: 1, produto: { custo_unitario: 10, unidade_uso: null, fator_conversao: null } }],
  embalagens: [], mao_obra: [{ valor_total: 2 }], sub_receitas: [],
});
const recipes = [
  { ...makeRecipe('recipe-1', 'Bolo gelado de abacaxi com coco e creme', 2), imagem_url: '/mock-receitas/bolo.svg' },
  { ...makeRecipe('recipe-2', 'Recheio de chocolate', 1, true), imagem_url: '/mock-receitas/indisponivel.svg' },
  { ...makeRecipe('recipe-3', 'Bolo sem preço', 3), preco_venda: 0, imagem_url: null,
    ingredientes: [{ quantidade: 1, produto: { custo_unitario: 0.5, unidade_uso: null, fator_conversao: null } }], mao_obra: [] },
  { ...makeRecipe('recipe-4', 'Bolo abaixo da meta', 4), preco_venda: 28 },
  { ...makeRecipe('recipe-5', 'Bolo com prejuízo', 5), preco_venda: 20 },
];

async function setupRecipes(page: Page) {
  let editorReads = 0;
  let catalogReads = 0;
  await page.route('**/mock-receitas/bolo.svg', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="60" fill="gold"/></svg>',
  }));
  await page.route('**/mock-receitas/indisponivel.svg', route => route.fulfill({ status: 404 }));
  await page.route('**/rest/v1/**', async route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    // This fixture represents a returning user. The home test exercises the first visit.
    if (table === 'user_configurations' && url.searchParams.get('type') === 'eq.calculeco_welcome_v1') {
      return route.fulfill({ json: { configuration: { seen: true } } });
    }
    let data: unknown = [];
    const headers: Record<string, string> = {
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'content-range',
    };
    if (table === 'get_my_access') data = { can_access: true, reason: 'active', server_now: new Date().toISOString(), access_mode: 'legacy', plan: 'Empresarial', trial_ends_at: null, subscription_status: 'active', grace_period_ends_at: null, access_blocked_at: null, is_admin: false, has_subscription: true };
    if (table === 'check_plan_limits') data = { allowed: true, reason: 'allowed', current_count: 5, max_allowed: -1, plan: 'enterprise' };
    if (table === 'tipos_produto') data = types;
    if (table === 'markups') {
      const normal = { id: 'credit', nome: 'Crédito', tipo: 'normal', margem_lucro: 7, markup_ideal: 2.4195, periodo: '12', gasto_sobre_faturamento: 39.97, encargos_sobre_venda: 11.7 };
      const sub = { ...normal, id: 'sub', tipo: 'sub_receita', nome: 'Sub-receita' };
      data = url.searchParams.get('tipo') === 'eq.sub_receita' ? [sub] : [normal, sub];
    }
    if (table === 'produtos') catalogReads++;
    if (table === 'user_configurations') data = [{ type: 'markup_crédito', configuration: { gastoSobreFaturamento: 39.97, impostos: 3.95, taxas: 3.89, outros: 3.86, valorEmReal: 0 } }];
    if (table === 'receitas') {
      const search = url.searchParams.get('nome')?.replace(/^ilike\.%|%$/g, '').toLowerCase();
      const tipo = url.searchParams.get('tipo_produto_id')?.replace('eq.', '');
      const markup = url.searchParams.get('markup_id');
      const result = recipes.filter(r => (!search || r.nome.toLowerCase().includes(search)) && (!tipo || r.tipo_produto_id === tipo) && (!markup || markup !== 'in.(sub)' || r.markup_id === 'sub'));
      if (url.searchParams.has('id')) {
        editorReads++;
        data = recipes.find(r => r.id === url.searchParams.get('id')?.replace('eq.', '')) ?? null;
      } else {
        data = result;
        headers['content-range'] = result.length ? `0-${result.length - 1}/${result.length}` : '*/0';
      }
    }
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(data) });
  });
  return { editorReads: () => editorReads, catalogReads: () => catalogReads };
}

test('downloads a recipe PDF without a product photo or company logo', async ({ page }) => {
  await setupRecipes(page);
  const recipe = recipes[2];
  let exportCount = 0;
  await page.route('**/rest/v1/rpc/consume_pdf_export', route => {
    exportCount++;
    return route.fulfill({ json: { allowed: true } });
  });
  await page.route('**/rest/v1/profiles?*', route => route.fulfill({ json: { nome_fantasia: 'Doceria Primavera', logo_empresa_url: null } }));
  await page.route('**/rest/v1/receitas?*', route => {
    if (new URL(route.request().url()).searchParams.get('id') !== `eq.${recipe.id}`) return route.fallback();
    return route.fulfill({ json: { ...recipe, tipos_produto: types[0],
      receita_ingredientes: [{ quantidade: 100, produtos: { nome: 'Farinha', unidade_uso: 'g' } }],
      receita_sub_receitas: [], receita_embalagens: [] } });
  });
  await page.route('**/rest/v1/receita_passos_preparo?*', route => route.fulfill({ json: [{ ordem: 1, descricao: 'Peneire a farinha.' }] }));
  await page.goto('/e2e/fixtures/movement-design.html?recipes');
  // The export hook also checks the user directly with the SDK, outside AuthContext.
  await page.evaluate(async id => {
    const path = '/src/integrations/supabase/client.ts';
    const { supabase } = await import(path);
    supabase.auth.getUser = async () => ({ data: { user: { id } }, error: null });
  }, recipe.user_id);
  const downloading = page.waitForEvent('download');
  await page.locator(`[data-recipe-id="${recipe.id}"]`).getByRole('button', { name: 'Baixar PDF' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^ficha-tecnica-bolo-sem-preço-\d{4}-\d{2}-\d{2}\.pdf$/);
  const pdf = await readFile(await download.path(), 'latin1');
  expect(pdf).toMatch(/^%PDF-/);
  expect(pdf).toMatch(/\/Type\s*\/Page\b/);
  expect(pdf).toMatch(/%%EOF\s*$/);
  expect(exportCount).toBe(1);
});

test('recipe list keeps pricing and recipe actions visible, filters work without horizontal overflow', async ({ page }, testInfo) => {
  const { editorReads, catalogReads } = await setupRecipes(page);
  if (testInfo.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/e2e/fixtures/movement-design.html?recipes');
  const toolbar = page.getByRole('group', { name: 'Buscar, filtrar e gerenciar receitas' });
  const search = toolbar.getByRole('textbox');
  const add = toolbar.getByRole('button', { name: 'Nova Receita', exact: true });
  await expect(search).toBeVisible();
  await expect(add).toBeVisible();
  const cake = page.getByRole('heading', { name: recipes[0].nome });
  const filling = page.getByRole('heading', { name: recipes[1].nome });
  await expect(cake).toBeVisible();
  await expect(filling).toBeVisible();
  const subRow = page.locator('[data-recipe-id="recipe-2"]');
  await expect(subRow.getByText('R$ 4,00', {exact: true})).toBeVisible();
  await expect(subRow.getByText('R$ 12,00', {exact: true})).toBeVisible();
  await expect(subRow.getByText('Rendimento', { exact: true })).toBeVisible();
  await expect(subRow.getByText('3 un', { exact: true })).toBeVisible();
  await expect(page.getByText('5 receitas', { exact: true })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Exportar Excel' })).toBeEnabled();
  await expect(page.getByText('CMV máximo', { exact: true })).toHaveCount(0);
  await expect(page.getByText('41,33%', { exact: true })).toHaveCount(0);
  const healthy = page.locator('[data-recipe-id="recipe-1"] [data-cmv-status="on-target"]');
  await expect(healthy.getByText('30,0%', { exact: true })).not.toHaveClass(/text-destructive/);
  const belowTarget = page.locator('[data-recipe-id="recipe-4"] [data-cmv-status="below-target"]');
  await expect(belowTarget.getByText('42,9%', { exact: true })).toHaveClass(/text-destructive/);
  await expect(belowTarget.getByText('Abaixo da meta', { exact: true })).toBeVisible();
  const loss = page.locator('[data-recipe-id="recipe-5"] [data-cmv-status="loss"]');
  await expect(loss.getByText('60,0%', { exact: true })).toHaveClass(/text-destructive/);
  await expect(loss.getByText('Prejuízo', { exact: true })).toBeVisible();
  // All recipe details are immediately visible, without expanding a row.
  const firstCard = page.locator('[data-recipe-id="recipe-1"]');
  for (const label of ['Rendimento', 'Tempo M.O.', 'Ingredientes', 'Sub-receitas', 'Embalagens', 'Custo total', 'Mão de obra', 'Matéria-prima', 'Embalagem', 'Sub-receitas (custo)']) {
    await expect(firstCard.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(firstCard.locator('dl')).toHaveCount(2);
  const timeLabel = firstCard.getByText('Tempo', { exact: true });
  const timeValue = firstCard.getByText('30 min', { exact: true });
  await expect(timeValue).toBeVisible();
  expect((await timeValue.boundingBox())!.y).toBeGreaterThan((await timeLabel.boundingBox())!.y);
  const costLabel = firstCard.getByText('Matéria-prima', { exact: true });
  const costValue = firstCard.getByText('R$ 10,00', { exact: true });
  await expect(costValue).toBeVisible();
  expect((await costValue.boundingBox())!.y).toBeGreaterThan((await costLabel.boundingBox())!.y);
  await expect(firstCard.getByText('10 min', { exact: true })).toBeVisible();
  await expect(firstCard.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();
  await expect(healthy.getByText('30,0%', { exact: true })).toHaveCSS('font-size', testInfo.project.name === 'desktop' ? '20px' : '18px');
  await expect(firstCard.getByText('R$ 2,00', { exact: true })).toBeVisible();
  await expect(firstCard.getByRole('button', { name: /Detalhes de/ })).toHaveCount(0);
  await expect(page.getByText('Sem preço definido', { exact: true })).toBeVisible();
  await expect(page.getByText('>100%', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(5);
  if (testInfo.project.name === 'desktop') {
    const searchBox = (await search.boundingBox())!;
    const addBox = (await add.boundingBox())!;
    expect(Math.abs(searchBox.y - addBox.y)).toBeLessThan(3);
    expect(addBox.x).toBeGreaterThan(searchBox.x + searchBox.width);
    expect((await filling.boundingBox())!.y).toBeGreaterThan((await cake.boundingBox())!.y);
    expect((await firstCard.boundingBox())!.height).toBeLessThan(360);
    const firstDetail = (await firstCard.getByText('Rendimento', { exact: true }).boundingBox())!;
    const lastDetail = (await firstCard.getByText('Embalagens', { exact: true }).boundingBox())!;
    const cardBounds = (await firstCard.boundingBox())!;
    expect(lastDetail.x - firstDetail.x).toBeGreaterThan(cardBounds.width * 0.65);
    expect(Math.abs(lastDetail.y - firstDetail.y)).toBeLessThan(3);
    const total = (await firstCard.getByText('Custo total', { exact: true }).boundingBox())!;
    const subCost = (await firstCard.getByText('Sub-receitas (custo)', { exact: true }).boundingBox())!;
    expect(subCost.x - total.x).toBeGreaterThan(cardBounds.width * 0.65);
    await expect(cake).toHaveCSS('font-size', '18px');
    await expect(firstCard).toHaveCSS('padding-top', '24px');
  }
  expect(await page.evaluate(() => {
    const main = document.querySelector('main')!;
    return main.scrollWidth <= main.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  })).toBeTruthy();
  await page.screenshot({ path: testInfo.outputPath('recipe-list.png'), animations: 'disabled' });
  const photo = firstCard.getByAltText(recipes[0].nome, { exact: true });
  await expect(photo).toHaveAttribute('loading', 'lazy');
  await expect(photo).toHaveJSProperty('naturalWidth', 160);
  await firstCard.getByRole('button', { name: `Ampliar foto de ${recipes[0].nome}` }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('img')).toHaveAttribute('src', '/mock-receitas/bolo.svg');
  await expect(dialog.locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(editorReads()).toBe(0);
  for (const [recipe, action] of [[recipes[1], 'Trocar foto'], [recipes[2], 'Adicionar foto']] as const) {
    const card = page.locator(`[data-recipe-id="${recipe.id}"]`);
    await expect(card.getByRole('button', { name: `${action} de ${recipe.nome}` })).toBeVisible();
    await expect(card.locator('img')).toHaveCount(0);
  }
  const totalCost = page.locator('[data-recipe-id="recipe-3"] .recipe-costs > div').filter({ hasText: 'Custo total' });
  await expect(totalCost.locator('dd')).toHaveText('R$ 0,50');
  await expect(totalCost.locator('dd ~ *')).toHaveCount(0);
  await search.fill('Recheio');
  await expect(cake).toHaveCount(0);
  await expect(filling).toBeVisible();
  await search.clear();
  await expect(cake).toBeVisible();
  await toolbar.getByRole('combobox', { name: 'Filtrar por tipo de produto' }).click();
  await page.getByRole('option', { name: 'Bolos', exact: true }).click();
  await expect(cake).toBeVisible();
  await expect(filling).toHaveCount(0);
  const beforeCatalog = catalogReads();
  await page.getByRole('button', { name: 'Editar', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Editar Receita', exact: true })).toBeVisible();
  expect(editorReads()).toBe(1);
  expect(catalogReads()).toBe(beforeCatalog);
  if (testInfo.project.name === 'desktop') {
    await page.getByRole('tab', { name: /Precificação/ }).click();
  } else {
    await page.getByLabel('Etapa da receita').click();
    await page.getByRole('option', { name: /6 Precificação/ }).click();
  }
  await expect(page.getByText('41,33%', { exact: true })).toBeVisible();
  await expect(page.getByText('Equilíbrio: 48,33%', { exact: true })).toBeVisible();
  expect(catalogReads()).toBe(beforeCatalog);
  const assertNoOverflow = async () => {
    expect(await page.evaluate(() => {
      const main = document.querySelector('main')!;
      return main.scrollWidth <= main.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
    })).toBeTruthy();
  };
  await assertNoOverflow();
  await page.screenshot({ path: testInfo.outputPath('recipe-edit-pricing.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(add).toBeVisible();
  await page.getByRole('button', { name: `Adicionar foto de ${recipes[2].nome}` }).click();
  await expect(page.getByPlaceholder('Nome da receita', { exact: true })).toHaveValue(recipes[2].nome);
  await expect(page.getByText('Clique para adicionar', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await add.click();
  await expect(page.getByRole('heading', { name: 'Nova Receita', exact: true })).toBeVisible();
  const name = page.getByPlaceholder('Nome da receita', { exact: true });
  await expect(name).toBeVisible();
  await name.fill('Receita de teste de navegação');
  await expect(page.getByLabel('Código PDV', { exact: true })).toBeVisible();
  await assertNoOverflow();
  await page.screenshot({ path: testInfo.outputPath('recipe-new-general.png'), animations: 'disabled' });

  const next = page.getByRole('button', { name: 'Próximo', exact: true });
  const steps = [
    ['2 Ingredientes', () => page.getByPlaceholder('Buscar ingredientes...')],
    ['3 Sub-receitas', () => page.getByText('Nenhuma sub-receita adicionada', { exact: true })],
    ['4 Embalagens', () => page.getByPlaceholder('Buscar embalagens...')],
    ['5 Projeção', () => page.getByLabel('Tipo de Produto *', { exact: true })],
    ['6 Precificação', () => page.getByLabel('Preço de Venda (un.)', { exact: true })],
  ] as const;
  for (const [label, field] of steps) {
    await next.click();
    await expect(field()).toBeVisible();
    if (testInfo.project.name === 'desktop') {
      await expect(page.getByRole('tab', { name: label, exact: true })).toHaveAttribute('aria-selected', 'true');
    } else {
      await expect(page.getByLabel('Etapa da receita')).toContainText(label);
    }
    await assertNoOverflow();
  }
  await expect(page.getByLabel('Peso Unitário (g)', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar', exact: true })).toBeVisible();
  if (testInfo.project.name === 'desktop') {
    await page.getByRole('tab', { name: '1 Geral', exact: true }).click();
  } else {
    await page.getByLabel('Etapa da receita').click();
    await page.getByRole('option', { name: '1 Geral', exact: true }).click();
  }
  await expect(name).toHaveValue('Receita de teste de navegação');
});
