import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('docs/screenshots/branding-logo');

test.beforeAll(() => {
  fs.mkdirSync(outDir, { recursive: true });
});

test.describe('Official Logo & Brand Identity Suite', () => {
  test('Logo displays on Login Page and inside Sidebar', async ({ page }, testInfo) => {
    const browserName = testInfo.project.name;
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Visit Login Page
    await page.goto('/login');
    await page.waitForSelector('img[alt*="CHHAVA Fitness"]');

    const loginLogo = page.locator('img[alt*="CHHAVA Fitness"]');
    await expect(loginLogo).toBeVisible();

    // Verify image loaded successfully
    const naturalWidth = await loginLogo.evaluate((img) => img.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);

    // Screenshot Login Page with Logo
    await page.screenshot({
      path: path.join(outDir, `login-page-with-logo-${browserName}.png`),
    });

    // 2. Perform Login
    await page.fill('input[type="tel"]', '9876543210');
    await page.fill('input[type="password"]', 'Owner@123');
    await page.click('button[type="submit"]');
    await page.waitForSelector('#app-sidebar', { timeout: 10000 });

    // 3. Verify Sidebar Logo
    const sidebarLogo = page.locator('#app-sidebar img[src*="chava-logo.jpg"]');
    await expect(sidebarLogo).toBeVisible();
    const sidebarLogoWidth = await sidebarLogo.evaluate((img) => img.naturalWidth);
    expect(sidebarLogoWidth).toBeGreaterThan(0);

    // Verify brand text
    await expect(page.locator('#app-sidebar').locator('text=Chhava')).toBeVisible();
    await expect(page.locator('#app-sidebar').locator('text=Fitness & Nutrition · Visapur')).toBeVisible();

    // Screenshot Dashboard Sidebar with Logo
    await page.screenshot({
      path: path.join(outDir, `sidebar-with-logo-${browserName}.png`),
    });
  });
});
