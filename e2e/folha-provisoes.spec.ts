import { test, expect } from '../playwright-fixture';

test('folha separa férias e 13º sem cobrar legado, com edição responsiva e escrita isolada', async ({ page }) => {
  const person = { id: 'synthetic-person', user_id: 'synthetic-owner', nome: 'Pessoa sintética', cargo: 'Produção', tipo_mao_obra: 'direta',
    salario_base: 2000, adicional: 0, desconto: 0, fgts_percent: 0, fgts_valor: 0, inss_percent: 0, inss_valor: 0,
    rat_percent: 0, rat_valor: 0, ferias_percent: 15, ferias_valor: 300, vale_transporte_percent: 0, vale_transporte_valor: 0,
    vale_alimentacao_percent: 0, vale_alimentacao_valor: 0, vale_refeicao_percent: 0, vale_refeicao_valor: 0,
    plano_saude_percent: 0, plano_saude_valor: 0, outros_percent: 0, outros_valor: 0, horas_por_dia: 8,
    dias_por_semana: 5, semanas_por_mes: 4, ativo: true, created_at: '' };
  const writes: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/folha_pagamento*', async route => {
    const request = route.request(); const url = new URL(request.url());
    expect(url.searchParams.get('user_id')).toBe('eq.synthetic-owner');
    if (request.method() === 'PATCH') {
      expect(url.searchParams.get('id')).toBe('eq.synthetic-person');
      const payload = request.postDataJSON(); writes.push(payload); Object.assign(person, payload);
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(request.method() === 'GET' ? [person] : null) });
  });
  await page.goto('/e2e/fixtures/folha-provisoes.html');
  await expect(page.getByRole('heading', { name: 'Folha de Pagamento', exact: true })).toHaveClass(/sr-only/);
  const lista = page.getByRole('list', { name: 'Funcionários' });
  await expect(lista.getByText('Pessoa sintética')).toBeVisible();
  await expect(lista.getByText('R$ 2.300,00', { exact: true })).toBeVisible();
  await expect(lista.getByRole('button', { name: 'Duplicar Pessoa sintética' })).toBeVisible();
  await expect(lista.getByRole('button', { name: 'Excluir Pessoa sintética' })).toBeVisible();
  await page.getByRole('button', { name: 'Editar Pessoa sintética', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('13º salário em percentual', { exact: true })).toHaveValue('0');
  await expect(dialog.getByText(/Cadastros antigos podem conter/)).toHaveCount(0);
  await expect(dialog.getByRole('heading', { name: 'Dados do funcionário' })).toBeVisible();
  await dialog.getByLabel('Férias em percentual', { exact: true }).fill('10');
  await dialog.getByLabel('13º salário em percentual', { exact: true }).fill('5');
  await expect(dialog.getByLabel('13º salário em reais', { exact: true })).toHaveValue(/^R\$\s100,00$/);
  await expect(dialog.getByText('R$ 2.300,00', { exact: true })).toBeVisible();
  const bounds = await dialog.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await expect(dialog.getByRole('button', { name: 'Atualizar', exact: true })).toBeInViewport();
  await dialog.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ ferias_percent: 10, ferias_valor: 200, decimo_terceiro_percent: 5,
    decimo_terceiro_valor: 100, custo_por_hora: 14.38, salario_base: 2000 });
});
