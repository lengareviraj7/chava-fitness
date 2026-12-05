import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import supertest from 'supertest';
import app from '../src/app.js';
import { User } from '../src/models/User.js';

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  // Create owner and staff for tests
  await User.create({
    name: 'Test Owner',
    phone: '9000000001',
    password: 'TestOwner@123',
    role: 'owner',
  });
  await User.create({
    name: 'Test Staff',
    phone: '9000000002',
    password: 'TestStaff@123',
    role: 'staff',
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('POST /api/auth/login', () => {
  it('returns token on valid credentials', async () => {
    const res = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000001', password: 'TestOwner@123' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe('owner');
    // Cookie should be set
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('rejects wrong password', async () => {
    const res = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000001', password: 'wrongpass' });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('rejects non-existent user', async () => {
    const res = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '0000000000', password: 'anything' });
    expect(res.status).toBe(401);
  });

  it('rejects missing fields', async () => {
    const res = await supertest(app).post('/api/auth/login').send({ phone: '9000000001' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/auth/me', () => {
  it('returns user when authenticated', async () => {
    // Login to get cookie
    const login = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000001', password: 'TestOwner@123' });
    const cookie = login.headers['set-cookie'];

    const me = await supertest(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.data.user.phone).toBe('9000000001');
  });

  it('returns 401 without token', async () => {
    const res = await supertest(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/auth/password & /api/auth/account', () => {
  it('rejects unauthenticated requests', async () => {
    const pwRes = await supertest(app)
      .patch('/api/auth/password')
      .send({ currentPassword: 'TestOwner@123', newPassword: 'NewPassword@123' });
    expect(pwRes.status).toBe(401);

    const accRes = await supertest(app)
      .patch('/api/auth/account')
      .send({ phone: '9000000099', currentPassword: 'TestOwner@123' });
    expect(accRes.status).toBe(401);
  });

  it('rejects wrong current password when changing password or phone', async () => {
    const login = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000001', password: 'TestOwner@123' });
    const cookie = login.headers['set-cookie'];

    const pwRes = await supertest(app)
      .patch('/api/auth/password')
      .set('Cookie', cookie)
      .send({ currentPassword: 'WrongPassword', newPassword: 'NewPassword@123' });
    expect(pwRes.status).toBe(401);

    const accRes = await supertest(app)
      .patch('/api/auth/account')
      .set('Cookie', cookie)
      .send({ phone: '9000000099', currentPassword: 'WrongPassword' });
    expect(accRes.status).toBe(401);
  });

  it('rejects duplicate phone number when updating account', async () => {
    const login = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000001', password: 'TestOwner@123' });
    const cookie = login.headers['set-cookie'];

    const res = await supertest(app)
      .patch('/api/auth/account')
      .set('Cookie', cookie)
      .send({ phone: '9000000002', currentPassword: 'TestOwner@123' });
    expect(res.status).toBe(409);
  });

  it('allows user to change password and login phone number', async () => {
    const login = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000002', password: 'TestStaff@123' });
    let cookie = login.headers['set-cookie'];

    // Change password
    const pwRes = await supertest(app)
      .patch('/api/auth/password')
      .set('Cookie', cookie)
      .send({ currentPassword: 'TestStaff@123', newPassword: 'UpdatedStaff@456' });
    expect(pwRes.status).toBe(200);
    expect(pwRes.body.success).toBe(true);
    cookie = pwRes.headers['set-cookie'];

    // Old password rejected
    const oldLogin = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000002', password: 'TestStaff@123' });
    expect(oldLogin.status).toBe(401);

    // Change phone with new password
    const accRes = await supertest(app)
      .patch('/api/auth/account')
      .set('Cookie', cookie)
      .send({ name: 'Staff Renamed', phone: '9000000088', currentPassword: 'UpdatedStaff@456' });
    expect(accRes.status).toBe(200);
    expect(accRes.body.data.user.phone).toBe('9000000088');
    expect(accRes.body.data.user.name).toBe('Staff Renamed');

    // Old phone fails, new phone + new password succeeds
    const oldPhoneLogin = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000002', password: 'UpdatedStaff@456' });
    expect(oldPhoneLogin.status).toBe(401);

    const newLogin = await supertest(app)
      .post('/api/auth/login')
      .send({ phone: '9000000088', password: 'UpdatedStaff@456' });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.data.user.phone).toBe('9000000088');
  });
});
