import { test, expect } from '../playwright-fixture';

test('visitors see the public home and can open login', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Um dos pilares da sua doceria.' })).toBeVisible();
  await expect(page.locator('form:not(#simulador form), input[type="file"], iframe')).toHaveCount(0);
  await expect(page.locator('.site-hero-mascots img')).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'Mascotes da Calcula Aí trabalhando na cozinha' })).toBeVisible();
  await expect(page.locator('.public-home')).toHaveCSS('font-family', /Montserrat/);
  await expect(page.locator('main video')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

  await page.getByRole('link', { name: 'O sistema', exact: true }).click();
  await expect(page).toHaveURL(/#produto$/);
  await expect(page.getByRole('heading', { name: 'Da ficha técnica ao preço de venda.' })).toBeInViewport();

  const resources = page.locator('#produto');
  await expect(resources.locator('article img')).toHaveCount(7);
  await resources.getByRole('button', { name: 'Mostrar Fichas técnicas' }).click();
  await resources.getByRole('button', { name: 'Próximo recurso' }).click();
  await expect(resources.locator('[aria-current=true]')).toHaveAccessibleName('Mostrar Custos da operação');
  await resources.getByRole('button', { name: 'Recurso anterior' }).click();
  await expect(resources.locator('[aria-current=true]')).toHaveAccessibleName('Mostrar Fichas técnicas');

  await page.getByRole('link', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/auth$/);
  await expect(page.locator('#email')).toBeVisible();
  await expect(page.locator('.auth-page')).toHaveCSS('font-family', /Montserrat/);
});

test('public simulator allocates monthly costs and keeps the result local', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Simular uma venda' }).click();
  const form = page.locator('#simulador');
  await form.getByLabel('Faturamento mensal').fill('30.000,00');
  await form.getByLabel('Impostos no mês').fill('1800');
  await form.getByLabel('Salários no mês').fill('6000');
  await form.getByLabel('Preço de venda por unidade').fill('20');
  const submit = form.getByRole('button', { name: 'Concluir simulação' });
  await submit.click();
  await expect(form.locator('output')).toHaveText('R$ 14,80');
  await form.getByLabel(/Ingredientes e embalagem/).fill('7,00');
  await expect(form.locator('output')).toHaveCount(0);
  await submit.click();
  await expect(form.locator('output')).toHaveText('R$ 7,80');
  await form.getByLabel('Faturamento mensal').fill('0');
  await submit.click();
  await expect(form.locator('output')).toHaveCount(0);
  await expect(page.locator('header a[href^="https://wa.me/"]')).toHaveCount(1);
  await expect(page.getByText(/7 dias|teste grátis/i)).toHaveCount(0);
});

test('hero uses the original robot scene for the viewport and respects reduced motion', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const mascots = page.getByRole('img', { name: 'Mascotes da Calcula Aí trabalhando na cozinha' });
  await mascots.scrollIntoViewIfNeeded();
  const variant = isMobile ? 'mobile' : 'desktop';
  await expect.poll(() => mascots.evaluate(image => (image as HTMLImageElement).currentSrc))
    .toContain(`hero-calculaai-${variant}-poster`);
  await expect.poll(() => mascots.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const opening = page.locator('.site-hero-layout');
  const [layout, title, scene] = await Promise.all([
    opening.boundingBox(),
    opening.getByRole('heading', { level: 1 }).boundingBox(),
    mascots.boundingBox(),
  ]);
  if (!layout || !title || !scene) throw new Error('The public opening did not render');
  if (isMobile) {
    expect(scene.y + scene.height).toBeLessThan(title.y);
  } else {
    expect(scene.x).toBeGreaterThan(title.x + title.width);
    expect(scene.width / layout.width).toBeGreaterThan(0.57);
  }
  const video = page.locator('main video');
  await expect(video).toHaveJSProperty('loop', true);
  await expect(page.locator('.segment-track')).toHaveCSS('animation-name', 'none');
  await expect(video).not.toHaveAttribute('src', /.+/);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(video).toHaveAttribute('src', new RegExp(`hero-calculaai-${variant}-loop`));
});

test('public plans show the catalog period and link to Stripe with campaign attribution', async ({ page }) => {
  await page.route('**/rest/v1/planos?**', route => route.fulfill({
    json: [{
      id: 'fixture-lite',
      slug: 'lite',
      nome_publico: 'Iniciante',
      preco_centavos: 990,
      preco_anual_centavos: 5988,
      moeda: 'brl',
      limites: { produtos: 30, receitas: 5, markups: 1, movimentacoes: -1, pdf_exports: 0 },
      features: [],
    }],
  }));

  await page.goto('/?utm_campaign=teste-home#planos');
  const plans = page.getByRole('region', { name: 'O plano certo para o seu momento.' });
  await expect(plans.getByRole('heading', { name: 'Iniciante' })).toBeVisible();
  await expect(plans.getByText('R$ 4,99', { exact: true })).toBeVisible();
  await expect(plans.getByText('R$ 58,92', { exact: true })).toBeVisible();
  await plans.getByRole('button', { name: 'Mensal', exact: true }).click();
  await expect(plans.getByText('R$ 9,90', { exact: true })).toBeVisible();
  await expect(plans.getByRole('link', { name: 'Assinar Iniciante' })).toHaveAttribute('href', 'https://buy.stripe.com/00wbJ051ydakb4X1m17IY00?utm_campaign=teste-home');
  await plans.getByRole('button', { name: 'Anual', exact: true }).click();
  await expect(plans.getByText('R$ 59,88 cobrados por ano', { exact: true })).toBeVisible();

  const link = plans.getByRole('link', { name: 'Assinar Iniciante' });
  await expect(link).toHaveAttribute('href', 'https://buy.stripe.com/8x25kCalSeeo3Cv8Ot7IY09?utm_campaign=teste-home');
  await expect(plans.getByText(/Suporte da plataforma|7 dias/i)).toHaveCount(0);
});

test('login renders, preserves input and toggles password visibility on desktop/mobile', async ({ page }) => {
  const crashes: string[] = [];
  page.on('pageerror', error => crashes.push(error.message));
  await page.goto('/auth?mode=login');
  const email = page.locator('#email');
  const password = page.locator('#password');
  await expect(email).toBeVisible();
  await email.fill('fixture@example.invalid');
  await password.fill('fixture-only-password');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar senha', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(email).toHaveValue('fixture@example.invalid');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(crashes).toEqual([]);
});

test('protected recipe editor redirects an anonymous browser to login', async ({ page }) => {
  await page.goto('/receitas/nova');
  await expect(page).toHaveURL(/\/auth(?:\?|$)/);
  await expect(page.locator('#email')).toBeVisible();
});

test('unknown route offers a working return to the application', async ({ page }) => {
  await page.goto('/e2e-route-that-does-not-exist');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar ao Dashboard' }).click();
  await expect(page).toHaveURL(/\/auth(?:\?|$)/);
});

test('old signup link opens plans without a cookie prompt and preferences are optional and editable', async ({ page }) => {
  await page.goto('/auth?mode=signup&trial=1');
  await expect(page).toHaveURL(/\/#planos$/);
  await expect(page.locator('#signupEmail')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const manage = page.getByRole('button', { name: 'Gerenciar cookies', exact: true });
  await manage.click();
  const dialog = page.getByRole('dialog', { name: 'Preferências de cookies' });
  const analytics = dialog.getByRole('switch', { name: 'Cookies de análise' });
  const marketing = dialog.getByRole('switch', { name: 'Cookies de marketing' });
  await expect(analytics).not.toBeChecked();
  await expect(marketing).not.toBeChecked();
  await analytics.click();
  await page.keyboard.press('Escape');
  await manage.click();
  await expect(analytics).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Recusar opcionais' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page).toHaveURL(/\/#planos$/);
  await expect(page.locator('#signupEmail')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
