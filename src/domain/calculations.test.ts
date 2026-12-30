import { describe, expect, it } from 'vitest';
import {
  calculateInvoiceTotals,
  computeDashboardKPIs,
  deriveStockStatus,
  getAvailableStock,
} from './calculations';
import { createSeedData } from './seed';
import { validateBackupData } from './validation';

describe('LEO FireSafe domain calculations', () => {
  it('computes invoice totals with discount, extra charges and GST split accurately', () => {
    const totals = calculateInvoiceTotals(
      [{ id: '1', description: 'Visit', quantity: 2, rate: 10000, discountPercent: 10 }],
      18,
      500
    );
    expect(totals.subtotal).toBe(20000);
    expect(totals.discountTotal).toBe(2000);
    expect(totals.taxableAmount).toBe(18500);
    expect(totals.taxTotal).toBe(3330);
    expect(totals.cgst).toBe(1665);
    expect(totals.sgst).toBe(1665);
    expect(totals.grandTotal).toBe(21830);
  });

  it('prevents negative available stock and derives Low/Out of Stock status', () => {
    const seed = createSeedData();
    const outItem = seed.inventory.find((i) => i.sku === 'SKU-CAP-006')!;
    expect(getAvailableStock(outItem)).toBe(0);
    expect(deriveStockStatus(outItem)).toBe('Out of Stock');

    const lowItem = seed.inventory.find((i) => i.sku === 'SKU-SEAL-002')!;
    expect(getAvailableStock(lowItem)).toBe(12);
    expect(deriveStockStatus(lowItem)).toBe('Low Stock');
  });

  it('computes branch-scoped dashboard KPIs coherently', () => {
    const seed = createSeedData();
    const all = computeDashboardKPIs(seed, 'all');
    const chn = computeDashboardKPIs(seed, 'br-chn');
    expect(all.equipmentTotal).toBe(12);
    expect(all.equipmentOverdue).toBeGreaterThanOrEqual(2);
    expect(chn.equipmentTotal).toBeLessThan(all.equipmentTotal);
    expect(all.outstandingAmount).toBe(64960); // 15400 + 49560
  });

  it('rejects corrupt backup JSON safely', () => {
    expect(validateBackupData(null).ok).toBe(false);
    expect(validateBackupData({ settings: {} }).ok).toBe(false);
    const seed = createSeedData();
    expect(validateBackupData(seed).ok).toBe(true);
  });
});
