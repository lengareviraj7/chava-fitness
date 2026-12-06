import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { User } from '../src/models/User.js';
import { Category } from '../src/models/Category.js';
import { Product } from '../src/models/Product.js';
import { StockBatch } from '../src/models/StockBatch.js';
import { Customer } from '../src/models/Customer.js';
import { Bill } from '../src/models/Bill.js';
import { Payment } from '../src/models/Payment.js';
import { CreditNote } from '../src/models/CreditNote.js';
import { Supplier } from '../src/models/Supplier.js';
import { SupplierPayment } from '../src/models/SupplierPayment.js';
import { Purchase } from '../src/models/Purchase.js';
import { billingService } from '../src/services/billing/billing.service.js';
import { returnService } from '../src/services/billing/return.service.js';
import { dueService } from '../src/services/billing/due.service.js';
import { supplierService } from '../src/services/supplier.service.js';
import { purchaseService } from '../src/services/purchase.service.js';

let mongod;
let owner;
let staff;
let product;
let variant;
let customer;
let supplier;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([
    Bill.init(),
    CreditNote.init(),
    Payment.init(),
    SupplierPayment.init(),
    Purchase.init(),
  ]);

  owner = await User.create({
    name: 'Owner',
    phone: '9730989502',
    password: 'Owner@123',
    role: 'owner',
    pin: '1234',
  });
  staff = await User.create({
    name: 'Staff',
    phone: '9000000010',
    password: 'Staff@123',
    role: 'staff',
  });

  const cat = await Category.create({ name: 'Whey Protein' });
  product = await Product.create({
    name: 'Gold Whey Idem',
    brand: 'ON',
    category: cat._id,
    hsn: '21069099',
    gstRate: 0,
    variants: [
      {
        flavour: 'Chocolate',
        size: '1kg',
        sku: 'ON-IDEM-1KG',
        mrp: 500000,
        sellingPrice: 440000,
        purchasePrice: 350000,
        stock: 20,
      },
    ],
  });
  variant = product.variants[0];

  await StockBatch.create({
    productId: product._id,
    variantId: variant._id,
    batchNo: 'BATCH-IDEM-01',
    qtyReceived: 20,
    qtyLeft: 20,
    unitCostPaise: 350000,
  });

  customer = await Customer.create({
    name: 'Test Customer',
    phone: '9111111111',
    address: 'Visapur',
    dueBalancePaise: 0,
  });

  supplier = await supplierService.create({
    name: 'Primary Supplier',
    phone: '09222222222',
    address: 'Pune',
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('No Double-Entry & Idempotency Guarantees', () => {
  it('concurrent POS checkouts with the same idempotencyKey create exactly 1 bill and deduct stock once', async () => {
    const idemKey = 'pos-concurrent-test-1';
    const payload = {
      customerId: customer._id,
      items: [{ productId: product._id, variantId: variant._id, qty: 2 }],
      payments: [{ mode: 'cash', amountPaise: 400000 }],
      dueDate: new Date(Date.now() + 7 * 86400000),
      idempotencyKey: idemKey,
    };

    const results = await Promise.all(
      Array.from({ length: 5 }, () => billingService.checkout(payload, owner))
    );

    const billIds = new Set(results.map((r) => String(r.bill._id)));
    expect(billIds.size).toBe(1);

    const bills = await Bill.find({ idempotencyKey: idemKey });
    expect(bills).toHaveLength(1);

    const batch = await StockBatch.findOne({ batchNo: 'BATCH-IDEM-01' });
    expect(batch.qtyLeft).toBe(18); // Deducted only 2 units, NOT 10

    const refreshedCustomer = await Customer.findById(customer._id);
    expect(refreshedCustomer.dueBalancePaise).toBe(480000); // 880000 - 400000 = 480000 once
  });

  it('concurrent voidOrDeleteBill calls restore stock and customer due only once', async () => {
    const bill = await Bill.findOne({ idempotencyKey: 'pos-concurrent-test-1' });
    const outcomes = await Promise.allSettled([
      billingService.voidOrDeleteBill(bill._id, { reason: 'mistake', permanentDelete: false }, owner),
      billingService.voidOrDeleteBill(bill._id, { reason: 'mistake', permanentDelete: false }, owner),
      billingService.voidOrDeleteBill(bill._id, { reason: 'mistake', permanentDelete: false }, owner),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(2);

    const batch = await StockBatch.findOne({ batchNo: 'BATCH-IDEM-01' });
    expect(batch.qtyLeft).toBe(20); // Restored back to 20, NOT 24

    const refreshedCustomer = await Customer.findById(customer._id);
    expect(refreshedCustomer.dueBalancePaise).toBe(0);
  });

  it('allows staff return with owner PIN (owner.pin fix), prevents duplicate credit note, and uses partially_returned enum', async () => {
    const checkout = await billingService.checkout(
      {
        customerId: customer._id,
        items: [{ productId: product._id, variantId: variant._id, qty: 2 }],
        payments: [{ mode: 'cash', amountPaise: 100000 }],
        dueDate: new Date(Date.now() + 7 * 86400000),
        idempotencyKey: 'pos-for-return-1',
      },
      owner
    );
    const bill = checkout.bill;
    const lineId = bill.items[0].lineId;

    const retKey = 'ret-concurrent-1';
    const [cn1, cn2] = await Promise.all([
      returnService.createReturn({
        billId: bill._id,
        returnLines: [{ lineId, qty: 1, isDamaged: false }],
        settlement: { payouts: [] },
        reason: 'changed_mind',
        userId: staff._id,
        ownerPin: '1234',
        idempotencyKey: retKey,
      }),
      returnService.createReturn({
        billId: bill._id,
        returnLines: [{ lineId, qty: 1, isDamaged: false }],
        settlement: { payouts: [] },
        reason: 'changed_mind',
        userId: staff._id,
        ownerPin: '1234',
        idempotencyKey: retKey,
      }),
    ]);

    expect(String(cn1._id)).toBe(String(cn2._id));
    const notes = await CreditNote.find({ billId: bill._id });
    expect(notes).toHaveLength(1);

    const updatedBill = await Bill.findById(bill._id);
    expect(updatedBill.status).toBe('partially_returned');
    expect(updatedBill.items[0].returnedQty).toBe(1);

    const batch = await StockBatch.findOne({ batchNo: 'BATCH-IDEM-01' });
    expect(batch.qtyLeft).toBe(19); // 20 - 2 + 1 = 19
  });

  it('concurrent due collection with same idempotencyKey creates exactly 1 payment', async () => {
    const custBefore = await Customer.findById(customer._id);
    expect(custBefore.dueBalancePaise).toBeGreaterThan(0);

    const dueKey = 'due-concurrent-1';
    const [r1, r2, r3] = await Promise.all([
      dueService.collectDue({ customerId: customer._id, amountPaise: 20000, mode: 'cash', idempotencyKey: dueKey }, owner),
      dueService.collectDue({ customerId: customer._id, amountPaise: 20000, mode: 'cash', idempotencyKey: dueKey }, owner),
      dueService.collectDue({ customerId: customer._id, amountPaise: 20000, mode: 'cash', idempotencyKey: dueKey }, owner),
    ]);

    expect(String(r1.payment._id)).toBe(String(r2.payment._id));
    expect(String(r1.payment._id)).toBe(String(r3.payment._id));

    const custAfter = await Customer.findById(customer._id);
    expect(custAfter.dueBalancePaise).toBe(custBefore.dueBalancePaise - 20000);
  });

  it('normalizes supplier phone and rejects duplicate supplier mobile numbers', async () => {
    expect(supplier.phone).toBe('9222222222');
    await expect(
      supplierService.create({ name: 'Duplicate Supplier', phone: '+91 92222 22222' })
    ).rejects.toThrow(/already exists/i);
  });

  it('concurrent supplier payments with same idempotencyKey record only 1 payment', async () => {
    const purchase = await purchaseService.createPurchase(
      {
        supplierId: supplier._id,
        supplierInvoiceNo: 'INV-IDEM-001',
        invoiceDate: new Date().toISOString(),
        items: [
          {
            productId: product._id,
            variantId: variant._id,
            qty: 1,
            unitCostPaise: 300000,
            gstRate: 0,
            batchNo: 'BATCH-SUP-01',
            expiryDate: '12/2027',
          },
        ],
        paidPaise: 0,
        idempotencyKey: 'pur-idem-1',
      },
      owner._id
    );

    const supPayKey = 'sup-pay-concurrent-1';
    const [p1, p2] = await Promise.all([
      supplierService.recordPayment({
        supplierId: supplier._id,
        purchaseId: purchase._id,
        amountPaise: 100000,
        mode: 'cash',
        idempotencyKey: supPayKey,
        userId: owner._id,
      }),
      supplierService.recordPayment({
        supplierId: supplier._id,
        purchaseId: purchase._id,
        amountPaise: 100000,
        mode: 'cash',
        idempotencyKey: supPayKey,
        userId: owner._id,
      }),
    ]);

    expect(String(p1.payment._id)).toBe(String(p2.payment._id));
    const refreshedPurchase = await Purchase.findById(purchase._id);
    expect(refreshedPurchase.paidPaise).toBe(100000);
    expect(refreshedPurchase.duePaise).toBe(200000);
  });
});
