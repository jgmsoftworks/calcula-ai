import { test, expect } from '../playwright-fixture';

test('visitors see the public home and can open login', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Precificação de alimentos. Saiba quanto sobra.' })).toBeVisible();
  await expect(page.locator('form, input[type="file"], iframe')).toHaveCount(0);
  await expect(page.locator('main img')).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'Mascotes da Calcula Aí trabalhando na cozinha' })).toBeVisible();
  await expect(page.locator('main video')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

  await page.getByRole('link', { name: 'O sistema', exact: true }).click();
  await expect(page).toHaveURL(/#produto$/);
  await expect(page.getByRole('heading', { name: 'Ficha técnica, custos e preços conectados.' })).toBeInViewport();

  await page.getByRole('link', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/auth$/);
  await expect(page.locator('#email')).toBeVisible();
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
  await expect(video).not.toHaveAttribute('src', /.+/);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(video).toHaveAttribute('src', new RegExp(`hero-calculaai-${variant}-loop`));
});

test('public plans show the catalog period and preserve trial attribution', async ({ page }) => {
  await page.route('**/rest/v1/planos?**', route => route.fulfill({
    json: [{
      id: 'fixture-lite',
      slug: 'lite',
      nome_publico: 'Iniciante',
      preco_centavos: 990,
      preco_anual_centavos: 9590,
      moeda: 'brl',
      limites: { produtos: 30, receitas: 5, markups: 1, movimentacoes: -1, pdf_exports: 0 },
      features: ['Suporte da plataforma'],
    }],
  }));

  await page.goto('/?utm_campaign=teste-home#planos');
  const plans = page.getByRole('region', { name: 'O plano certo para o seu momento.' });
  await expect(plans.getByRole('heading', { name: 'Iniciante' })).toBeVisible();
  await expect(plans.getByText('R$ 9,90', { exact: true })).toBeVisible();
  await plans.getByRole('button', { name: 'Anual', exact: true }).click();
  await expect(plans.getByText('R$ 95,90', { exact: true })).toBeVisible();

  await plans.getByRole('link', { name: 'Experimentar por 7 dias' }).click();
  await expect(page.locator('#signupEmail')).toBeVisible();
  const query = new URL(page.url()).searchParams;
  expect(query.get('plan')).toBe('lite');
  expect(query.get('billing')).toBe('yearly');
  expect(query.get('utm_campaign')).toBe('teste-home');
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

test('signup opens without a cookie prompt and preferences are optional and editable', async ({ page }) => {
  await page.goto('/auth?mode=signup&trial=1');
  await expect(page.locator('#signupEmail')).toBeVisible();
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
  await expect(page.locator('#signupEmail')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
