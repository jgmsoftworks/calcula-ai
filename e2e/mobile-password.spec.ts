import { test, expect } from '../playwright-fixture';

test('login and password setup stay usable on a small screen with large text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });

  for (const url of ['/auth?mode=login', '/reset-password#setup=1']) {
    const setup = url.startsWith('/reset');
    await page.goto(url);
    await page.addStyleTag({ content: 'html { font-size: 150% !important } * { transition: none !important }' });
    const password = page.locator('#password');
    await expect(password).toBeVisible();
    await expect(password).toHaveAttribute('autocomplete', setup ? 'new-password' : 'current-password');
    if (setup) {
      await expect(password).toHaveAccessibleDescription(/8 caracteres/);
      await expect(page.locator('#confirmPassword')).toHaveAccessibleDescription(/mesma senha/);
    }

    for (const id of setup ? ['password', 'confirmPassword'] : ['password']) {
      const input = page.locator('#' + id);
      const toggle = page.locator('button[aria-controls="' + id + '"]');
      await expect(toggle).toHaveAccessibleName(/^Mostrar /);
      await expect(input).toHaveAttribute('type', 'password');
      await toggle.click();
      await expect(input).toHaveAttribute('type', 'text');
      await expect(toggle).toHaveAccessibleName(/^Ocultar /);
      await toggle.click();
      await expect(input).toHaveAttribute('type', 'password');
    }

    await page.evaluate(() => document.fonts.ready);
    const controls = page.locator('form button');
    const clipped = await controls.evaluateAll(buttons => buttons.filter(button =>
      button.clientWidth + 1 < button.scrollWidth || button.clientHeight + 1 < button.scrollHeight ||
      button.getBoundingClientRect().width < 44 || button.getBoundingClientRect().height < 44
    ).map(button => button.getAttribute('aria-label') || button.textContent));
    expect(clipped).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});
