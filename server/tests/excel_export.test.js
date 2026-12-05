import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';
import ExcelJS from 'exceljs';

import app from '../src/app.js';
import { User } from '../src/models/User.js';
import { Category } from '../src/models/Category.js';
import { Product } from '../src/models/Product.js';
import { StockBatch } from '../src/models/StockBatch.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { Customer } from '../src/models/Customer.js';
import { CustomerLedger } from '../src/models/CustomerLedger.js';
import { Bill } from '../src/models/Bill.js';
import { Payment } from '../src/models/Payment.js';
import { Supplier } from '../src/models/Supplier.js';
import { Purchase } from '../src/models/Purchase.js';
import { SupplierPayment } from '../src/models/SupplierPayment.js';
import { CashEntry } from '../src/models/CashEntry.js';

let mongod;
let ownerCookie;
let staffCookie;

function parseBinaryResponse(res, callback) {
  res.setEncoding('binary');
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  res.on('end', () => {
    callback(null, Buffer.from(data, 'binary'));
  });
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  const owner = await User.create({
    name: 'Excel Owner',
    phone: '9811111111',
    password: 'Password@123',
    role: 'owner',
  });
  await User.create({
    name: 'Excel Staff',
    phone: '9822222222',
    password: 'Password@123',
    role: 'staff',
  });

  const cat = await Category.create({ name: 'Whey Protein' });
  const product = await Product.create({
    name: 'Gold Standard Whey',
    brand: 'Optimum Nutrition',
    category: cat._id,
    hsn: '21069099',
    gstRate: 18,
    variants: [
      {
        flavour: 'Double Rich Chocolate',
        size: '2kg',
        sku: 'ON-GSW-2KG',
        mrp: 650000,
        sellingPrice: 590000,
        purchasePrice: 440000,
        stock: 12,
      },
    ],
  });
  const variantId = product.variants[0]._id;

  const supplier = await Supplier.create({
    name: 'FitSupply Distributors',
    phone: '9833333333',
    gstin: '27AAACF1234K1Z1',
    address: 'Pune',
  });

  const batch = await StockBatch.create({
    productId: product._id,
    variantId,
    batchNo: 'BATCH-XLS-01',
    qtyReceived: 15,
    qtyLeft: 12,
    unitCostPaise: 440000,
    expiryDate: new Date('2027-08-31'),
  });

  const purchase = await Purchase.create({
    purchaseNo: 'PO/2627/0001',
    supplierId: supplier._id,
    supplierInvoiceNo: 'SUP-INV-99',
    invoiceDate: new Date(),
    items: [
      {
        productId: product._id,
        variantId,
        nameSnapshot: 'Gold Standard Whey',
        flavour: 'Double Rich Chocolate',
        size: '2kg',
        qty: 15,
        unitCostPaise: 440000,
        gstRate: 18,
        batchNo: 'BATCH-XLS-01',
        batchId: batch._id,
        lineTaxablePaise: 5593220,
        lineGstPaise: 1006780,
        lineTotalPaise: 6600000,
      },
    ],
    subtotalPaise: 5593220,
    gstPaise: 1006780,
    totalPaise: 6600000,
    paidPaise: 4000000,
    duePaise: 2600000,
    paymentStatus: 'partial',
    createdBy: owner._id,
  });

  await SupplierPayment.create({
    supplierId: supplier._id,
    purchaseId: purchase._id,
    amountPaise: 4000000,
    mode: 'bank',
    refNo: 'NEFT12345',
    createdBy: owner._id,
  });

  await StockMovement.create({
    productId: product._id,
    variantId,
    batchId: batch._id,
    qty: 15,
    type: 'purchase',
    reason: 'initial',
    refType: 'Purchase',
    refId: purchase._id,
    balanceAfter: 15,
    createdBy: owner._id,
  });

  const customer = await Customer.create({
    name: 'Rohan Deshmukh',
    phone: '9844444444',
    address: 'Visapur',
    dueBalancePaise: 190000,
  });

  const bill = await Bill.create({
    billNo: 'CFC/2627/00001',
    fy: '2627',
    customerId: customer._id,
    customerSnapshot: { name: customer.name, phone: customer.phone, state: 'Maharashtra' },
    items: [
      {
        lineId: 'line-xls-1',
        productId: product._id,
        variantId,
        nameSnapshot: 'Gold Standard Whey',
        brand: 'Optimum Nutrition',
        flavour: 'Double Rich Chocolate',
        size: '2kg',
        qty: 1,
        mrpPaise: 650000,
        unitPricePaise: 590000,
        netPaise: 590000,
        taxablePaise: 500000,
        cgstPaise: 45000,
        sgstPaise: 45000,
        gstRate: 18,
        costTotalPaise: 440000,
      },
    ],
    subtotalPaise: 590000,
    taxablePaise: 500000,
    cgstPaise: 45000,
    sgstPaise: 45000,
    grandTotalPaise: 590000,
    paidPaise: 400000,
    duePaise: 190000,
    paymentSummary: [{ mode: 'upi', amountPaise: 400000 }],
    staffId: owner._id,
    staffNameSnapshot: owner.name,
  });

  await Payment.create({
    billId: bill._id,
    customerId: customer._id,
    mode: 'upi',
    amountPaise: 400000,
    type: 'sale',
  });

  await CustomerLedger.create({
    customerId: customer._id,
    type: 'bill_due',
    amountPaise: 190000,
    balanceAfterPaise: 190000,
    refType: 'bill',
    refId: bill._id,
    note: 'Due on CFC/2627/00001',
    createdBy: owner._id,
  });

  await CashEntry.create({
    date: '2026-12-05',
    type: 'expense',
    amountPaise: 50000,
    note: 'Courier charges',
    createdBy: owner._id,
  });

  const ownerLogin = await supertest(app)
    .post('/api/auth/login')
    .send({ phone: '9811111111', password: 'Password@123' });
  ownerCookie = ownerLogin.headers['set-cookie'];

  const staffLogin = await supertest(app)
    .post('/api/auth/login')
    .send({ phone: '9822222222', password: 'Password@123' });
  staffCookie = staffLogin.headers['set-cookie'];
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('One-Click All-Reports Excel Export', () => {
  it('requires authentication', async () => {
    const res = await supertest(app).get('/api/reports/export-excel');
    expect(res.status).toBe(401);
  });

  it('exports a complete multi-sheet .xlsx workbook for Owner with stock, customer ledger, bills, purchases, and P&L', async () => {
    const res = await supertest(app)
      .get('/api/reports/export-excel?preset=all_time')
      .set('Cookie', ownerCookie)
      .buffer(true)
      .parse(parseBinaryResponse);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="Chava_Fitness_All_Reports_.*\.xlsx"/);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body);

    const sheetNames = workbook.worksheets.map((ws) => ws.name);
    expect(sheetNames).toEqual([
      'Summary & KPIs',
      'Products & Stock',
      'Stock Batches',
      'Stock Movements',
      'Customers',
      'Customer Ledger',
      'Dues Aging',
      'Bills (Sales)',
      'Bill Items',
      'Returns & Credit Notes',
      'Payments',
      'GSTR-1 Register',
      'Fast-Slow Moving',
      'Cash Register',
      'Day Close',
      'Profit & Loss',
      'Purchases',
      'Suppliers',
      'Supplier Payments',
    ]);

    // Verify Products & Stock contains our SKU and owner cost columns
    const stockSheet = workbook.getWorksheet('Products & Stock');
    const stockHeaders = stockSheet.getRow(1).values;
    expect(stockHeaders).toContain('Purchase Price (₹)');
    expect(stockHeaders).toContain('Stock Cost Value (₹)');
    expect(stockSheet.getRow(2).values).toContain('ON-GSW-2KG');

    // Verify Customer Ledger contains our customer and ledger note
    const ledgerSheet = workbook.getWorksheet('Customer Ledger');
    expect(ledgerSheet.getRow(2).values).toContain('Rohan Deshmukh');
    expect(ledgerSheet.getRow(2).values).toContain('Due on CFC/2627/00001');

    // Verify Bills & Purchases
    const billsSheet = workbook.getWorksheet('Bills (Sales)');
    expect(billsSheet.getRow(2).values).toContain('CFC/2627/00001');

    const purchasesSheet = workbook.getWorksheet('Purchases');
    expect(purchasesSheet.getRow(2).values).toContain('PO/2627/0001');
  });

  it('omits owner-only sheets and cost/profit columns for Staff sessions', async () => {
    const res = await supertest(app)
      .get('/api/reports/export-excel?preset=all_time')
      .set('Cookie', staffCookie)
      .buffer(true)
      .parse(parseBinaryResponse);

    expect(res.status).toBe(200);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body);

    const sheetNames = workbook.worksheets.map((ws) => ws.name);
    expect(sheetNames).not.toContain('Profit & Loss');
    expect(sheetNames).not.toContain('Purchases');
    expect(sheetNames).not.toContain('Suppliers');
    expect(sheetNames).not.toContain('Supplier Payments');
    expect(sheetNames).toContain('Products & Stock');
    expect(sheetNames).toContain('Customer Ledger');

    const stockHeaders = workbook.getWorksheet('Products & Stock').getRow(1).values;
    expect(stockHeaders).not.toContain('Purchase Price (₹)');
    expect(stockHeaders).not.toContain('Stock Cost Value (₹)');

    const billHeaders = workbook.getWorksheet('Bills (Sales)').getRow(1).values;
    expect(billHeaders).not.toContain('COGS (₹)');
    expect(billHeaders).not.toContain('Gross Margin (₹)');
  });
});
