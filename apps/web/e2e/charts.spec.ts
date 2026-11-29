import { expect, test } from './fixtures';

test.use({ viewport: { width: 360, height: 780 }, hasTouch: true });

const charts = [
  {
    path: './engineering/experiments/',
    label: 'Step through the looks',
    value: /participants/,
  },
  {
    path: './engineering/reliability/#simulated',
    label: 'Step through the hours',
    value: /left/,
  },
] as const;

for (const { path, label, value } of charts) {
  test(`${label} with keyboard, mouse and touch at 360px`, async ({ page }) => {
    await page.goto(path);
    const slider = page.getByRole('slider', { name: label, exact: true });
    const figure = page.locator('figure').filter({ has: slider });
    const plot = figure.locator('svg');
    const tooltip = figure.locator('svg + div');
    await expect(slider).toHaveAttribute('aria-valuetext', value);
    const initial = await slider.getAttribute('aria-valuetext');

    await slider.press('ArrowLeft');
    await expect(slider).toBeFocused();
    await expect(slider).toHaveAttribute('aria-valuetext', value);
    await expect(slider).not.toHaveAttribute('aria-valuetext', initial!);
    const selected = await slider.getAttribute('aria-valuetext');
    await plot.hover({ position: { x: 60, y: 30 } });
    await page.mouse.move(0, 0);
    await expect(slider).toBeFocused();
    await expect(slider).toHaveAttribute('aria-valuetext', selected!);
    await expect(tooltip).toBeVisible();
    await slider.press('Escape');
    await expect(tooltip).toBeHidden();
    await expect(slider).toBeFocused();
    await expect(slider).toHaveAttribute('aria-valuetext', selected!);

    await slider.press('End');
    await expect(slider).toHaveAttribute('aria-valuetext', initial!);
    await expect(tooltip).toBeVisible();
    await plot.tap({ position: { x: 60, y: 30 } });
    await expect(slider).not.toHaveAttribute('aria-valuetext', initial!);
    await expect(tooltip).toBeVisible();
    await plot.tap({ position: { x: 60, y: 30 } });
    await expect(slider).toHaveAttribute('aria-valuetext', initial!);
    await expect(tooltip).toBeHidden();

    await expect(plot).toHaveCSS('touch-action', 'pan-y pinch-zoom');
    const { x, width } = (await plot.boundingBox())!;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(360);
  });
}
