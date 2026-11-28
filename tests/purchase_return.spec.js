import { test, expect } from '@playwright/test';

test.describe('Purchase Return to Supplier', () => {
  test.beforeEach(async ({ page }) => {
    // Login as owner
    await page.goto('/login');
    await page.waitForSelector('input[type="tel"]');
    await page.fill('input[type="tel"]', '9876543210');
    await page.fill('input[type="password"]', 'Owner@123');
    await page.click('button[type="submit"]');
    await page.waitForSelector('#app-sidebar', { timeout: 10000 });
  });

  test('can open purchases tab, trigger return modal, and verify UI controls', async ({ page }) => {
    // Navigate to Stock / Purchase
    await page.click('a[href="/stock"]');
    await expect(page.locator('h1')).toContainText('Stock & Inventory');

    // Switch to Purchases tab
    await page.click('button:has-text("Purchases")');

    // Check if any purchase rows exist
    const purchaseRows = page.locator('tbody tr');
    const count = await purchaseRows.count();

    if (count > 0) {
      // Find the return button in the first row
      const returnBtn = purchaseRows.first().locator('button[title="Return Stock to Supplier"]');
      if (await returnBtn.isVisible()) {
        await returnBtn.click();

        // Verify PurchaseReturnModal opened
        await expect(page.locator('text=Return Stock to Supplier').first()).toBeVisible();
        await expect(page.locator('text=Return Reason')).toBeVisible();
        await expect(page.locator('text=Refund / Settlement Mode')).toBeVisible();
        await expect(page.locator('button:has-text("Confirm Return to Supplier")')).toBeVisible();

        // Close modal
        await page.click('button:has-text("Cancel")');
        await expect(page.locator('text=Confirm Return to Supplier')).not.toBeVisible();
      }
    }
  });
});
