import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { purchaseService } from '../src/services/purchase.service.js';
import { Supplier } from '../src/models/Supplier.js';
import { Product } from '../src/models/Product.js';
import { Category } from '../src/models/Category.js';
import { StockBatch } from '../src/models/StockBatch.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { User } from '../src/models/User.js';

let mongoServer;

describe('Purchase Return Service', () => {
  let testUser;
  let testSupplier;
  let testProduct;
  let variantId;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    testUser = await User.create({
      name: 'Owner User',
      phone: '9876543210',
      password: 'Password@123',
      role: 'owner',
    });

    testSupplier = await Supplier.create({
      name: 'Apex Wholesale',
      phone: '9876543211',
      address: 'Industrial Area',
    });

    const cat = await Category.create({ name: 'Supplements', description: 'Protein powders' });

    testProduct = await Product.create({
      name: 'Whey Nitro',
      brand: 'NitroTech',
      category: cat._id,
      hsn: '21069099',
      gstRate: 0,
      variants: [
        {
          flavour: 'Chocolate',
          size: '1kg',
          sku: 'NITRO-CHOC-1KG',
          mrp: 300000,
          sellingPrice: 270000,
          purchasePrice: 200000,
          minStockLevel: 2,
          stock: 0,
        },
      ],
    });
    variantId = testProduct.variants[0]._id;
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('inwards a purchase and returns partial items to supplier with stock deduction and due reduction', async () => {
    // 1. Create Purchase Inward: 10 items at 2000 INR each = 20,000 INR total, 5,000 paid, 15,000 due
    const purchase = await purchaseService.createPurchase(
      {
        supplierId: testSupplier._id,
        supplierInvoiceNo: 'INV-RET-001',
        invoiceDate: new Date(),
        items: [
          {
            productId: testProduct._id,
            variantId: variantId,
            qty: 10,
            unitCostPaise: 200000,
            batchNo: 'BATCH-RET-1',
            expiryDate: '12/2027',
            mfgDate: new Date('2026-01-01'),
          },
        ],
        paidPaise: 500000, // 5000 paid
        paymentMethod: 'cash',
      },
      testUser._id
    );

    expect(purchase.totalPaise).toBe(2000000);
    expect(purchase.duePaise).toBe(1500000);

    // Product stock should now be 10
    const prodAfterInward = await Product.findById(testProduct._id);
    expect(prodAfterInward.variants[0].stock).toBe(10);

    // Batch stock should be 10
    const batchAfterInward = await StockBatch.findOne({ batchNo: 'BATCH-RET-1' });
    expect(batchAfterInward.qtyLeft).toBe(10);

    // 2. Return 4 items back to supplier (excess stock / don't want)
    const lineItem = purchase.items[0];
    const returnResult = await purchaseService.returnPurchaseItems(
      purchase._id,
      {
        items: [
          {
            lineId: lineItem._id,
            qty: 4,
          },
        ],
        reason: 'excess_stock',
        settlementMode: 'deduct_due',
        note: 'Customer cancelled bulk order, returning excess to vendor',
      },
      testUser._id
    );

    expect(returnResult.returnedItemsCount).toBe(4);
    expect(returnResult.totalRefundPaise).toBe(800000); // 4 * 2000 INR = 8000 INR
    expect(returnResult.purchase.status).toBe('partially_returned');
    expect(returnResult.purchase.duePaise).toBe(700000); // 15000 - 8000 = 7000 INR due

    // 3. Verify stock batch deduction
    const batchAfterReturn = await StockBatch.findById(batchAfterInward._id);
    expect(batchAfterReturn.qtyLeft).toBe(6); // 10 - 4 = 6 left

    // 4. Verify product variant stock deduction
    const prodAfterReturn = await Product.findById(testProduct._id);
    expect(prodAfterReturn.variants[0].stock).toBe(6);

    // 5. Verify stock movement was recorded
    const movements = await StockMovement.find({
      batchId: batchAfterInward._id,
      type: 'purchase_return',
    });
    expect(movements.length).toBe(1);
    expect(movements[0].qty).toBe(-4);
    expect(movements[0].balanceAfter).toBe(6);
  });
});
