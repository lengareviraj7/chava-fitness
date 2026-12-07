import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import supertest from 'supertest';
import app from '../src/app.js';
import { User } from '../src/models/User.js';
import { Category } from '../src/models/Category.js';
import { Supplier } from '../src/models/Supplier.js';

let mongod;
let ownerCookie;
let staffCookie;
let testCategoryId;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  await User.create({ name: 'Owner', phone: '9100000001', password: 'Owner@123', role: 'owner' });
  await User.create({ name: 'Staff', phone: '9100000002', password: 'Staff@123', role: 'staff' });

  const catDoc = await Category.create({ name: 'Whey Protein' });
  testCategoryId = catDoc._id.toString();

  const ownerLogin = await supertest(app)
    .post('/api/auth/login')
    .send({ phone: '9100000001', password: 'Owner@123' });
  ownerCookie = ownerLogin.headers['set-cookie'];

  const staffLogin = await supertest(app)
    .post('/api/auth/login')
    .send({ phone: '9100000002', password: 'Staff@123' });
  staffCookie = staffLogin.headers['set-cookie'];
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

const sampleProduct = () => ({
  name: 'Test Whey',
  brand: 'TestBrand',
  category: testCategoryId,
  hsn: '21069099',
  gstRate: 18,
  variants: [
    {
      flavour: 'Chocolate',
      size: '1 kg',
      sku: 'TW-CHO-1KG',
      mrp: 200000,
      sellingPrice: 180000,
      purchasePrice: 120000,
    },
  ],
});

describe('POST /api/products', () => {
  it('owner can create product', async () => {
    const res = await supertest(app)
      .post('/api/products')
      .set('Cookie', ownerCookie)
      .send(sampleProduct());
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it('staff cannot create product', async () => {
    const res = await supertest(app)
      .post('/api/products')
      .set('Cookie', staffCookie)
      .send(sampleProduct());
    expect(res.status).toBe(403);
  });
});

describe('GET /api/products — purchasePrice security', () => {
  it('owner sees purchasePrice in variants', async () => {
    const res = await supertest(app).get('/api/products').set('Cookie', ownerCookie);
    expect(res.status).toBe(200);
    const product = res.body.data.products.find((p) => p.name === 'Test Whey');
    expect(product).toBeDefined();
    expect(product.variants[0].purchasePrice).toBeDefined();
  });

  it('staff NEVER sees purchasePrice in variants', async () => {
    const res = await supertest(app).get('/api/products').set('Cookie', staffCookie);
    expect(res.status).toBe(200);
    for (const p of res.body.data.products) {
      for (const v of p.variants) {
        expect(v.purchasePrice).toBeUndefined();
      }
    }
  });

  it('unauthenticated user NEVER sees purchasePrice', async () => {
    const res = await supertest(app).get('/api/products');
    expect(res.status).toBe(200);
    for (const p of res.body.data.products) {
      for (const v of p.variants) {
        expect(v.purchasePrice).toBeUndefined();
      }
    }
  });
});

describe('Brands CRUD & Multi-Size Variants', () => {
  it('GET /api/products/brands returns wrapped brands list like categories', async () => {
    const res = await supertest(app).get('/api/products/brands');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.brands)).toBe(true);
    expect(res.body.data.brands.some((b) => b.name === 'TestBrand')).toBe(true);
  });

  it('owner can create, deduplicate case-insensitively, deactivate, and reactivate a brand; staff cannot', async () => {
    const staffTry = await supertest(app)
      .post('/api/products/brands')
      .set('Cookie', staffCookie)
      .send({ name: 'Optimum Nutrition' });
    expect(staffTry.status).toBe(403);

    const createRes = await supertest(app)
      .post('/api/products/brands')
      .set('Cookie', ownerCookie)
      .send({ name: 'Optimum Nutrition' });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.brand._id;

    const dupRes = await supertest(app)
      .post('/api/products/brands')
      .set('Cookie', ownerCookie)
      .send({ name: 'optimum nutrition' });
    expect(dupRes.status).toBe(409);

    const delRes = await supertest(app)
      .delete(`/api/products/brands/${createdId}`)
      .set('Cookie', ownerCookie);
    expect(delRes.status).toBe(200);

    const listAfterDel = await supertest(app).get('/api/products/brands');
    expect(listAfterDel.body.data.brands.some((b) => b._id === createdId)).toBe(false);

    const reactivateRes = await supertest(app)
      .post('/api/products/brands')
      .set('Cookie', ownerCookie)
      .send({ name: 'Optimum Nutrition' });
    expect(reactivateRes.status).toBe(201);
    expect(reactivateRes.body.data.brand._id).toBe(createdId);
  });

  it('creates one product with 500g, 1kg, and 2kg variants & distinct prices via inward purchase', async () => {
    const supplier = await Supplier.create({ name: 'Fit Hub', phone: '9876543219' });
    const tempProdId = 'temp_whey_multi';
    const v500 = 'var_500g';
    const v1k = 'var_1kg';
    const v2k = 'var_2kg';

    const res = await supertest(app)
      .post('/api/purchases')
      .set('Cookie', ownerCookie)
      .send({
        supplierId: supplier._id.toString(),
        supplierInvoiceNo: 'INV-MULTI-01',
        invoiceDate: '2026-12-07',
        idempotencyKey: 'idem-multi-size-01',
        newProducts: [
          {
            tempProductId: tempProdId,
            name: 'Gold Standard Whey',
            brand: 'Optimum Nutrition',
            categoryId: testCategoryId,
            gstRate: 18,
            trackExpiry: true,
            variants: [
              { tempVariantId: v500, size: '500g', mrpPaise: 180000, sellingPricePaise: 155000, purchasePricePaise: 120000 },
              { tempVariantId: v1k, size: '1kg', mrpPaise: 340000, sellingPricePaise: 290000, purchasePricePaise: 230000 },
              { tempVariantId: v2k, size: '2kg', mrpPaise: 640000, sellingPricePaise: 550000, purchasePricePaise: 440000 },
            ],
          },
        ],
        items: [
          { tempVariantId: v500, qty: 4, unitCostRupees: 1200, batchNo: 'GS-500', expiryMonth: '12/2027' },
          { tempVariantId: v1k, qty: 6, unitCostRupees: 2300, batchNo: 'GS-1K', expiryMonth: '12/2027' },
          { tempVariantId: v2k, qty: 2, unitCostRupees: 4400, batchNo: 'GS-2K', expiryMonth: '12/2027' },
        ],
      });

    expect(res.status).toBe(201);
    const prodsRes = await supertest(app)
      .get('/api/products?search=Gold%20Standard%20Whey')
      .set('Cookie', ownerCookie);
    expect(prodsRes.status).toBe(200);
    const createdProd = prodsRes.body.data.products.find((p) => p.name === 'Gold Standard Whey');
    expect(createdProd).toBeDefined();
    expect(createdProd.variants).toHaveLength(3);
    expect(createdProd.variants.map((v) => v.size)).toEqual(['500g', '1kg', '2kg']);
    expect(createdProd.variants.map((v) => v.purchasePrice)).toEqual([120000, 230000, 440000]);
    expect(createdProd.variants.map((v) => v.sellingPrice)).toEqual([155000, 290000, 550000]);
    expect(createdProd.variants.map((v) => v.mrp)).toEqual([180000, 340000, 640000]);
    expect(createdProd.variants.map((v) => v.stock)).toEqual([4, 6, 2]);
  });

  it('returns similar check fields cleanly', async () => {
    const res = await supertest(app)
      .get(`/api/products/similar?name=Gold%20Standard%20Whey&brand=Optimum%20Nutrition&categoryId=${testCategoryId}`)
      .set('Cookie', ownerCookie);
    expect(res.status).toBe(200);
    expect(res.body.data.isExactMatch).toBe(true);
    expect(res.body.data.exactMatch?.name).toBe('Gold Standard Whey');
  });
});
