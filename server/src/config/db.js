import mongoose from 'mongoose';
import { env } from './env.js';

let memoryServer = null;
let connectPromise = null;

export const connectDB = async (customUri) => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    try {
      let uri = customUri || env.MONGODB_URI;

      if (!uri && env.NODE_ENV !== 'production' && !process.env.VERCEL) {
        const { MongoMemoryServer } = await import('mongodb-memory-server');
        memoryServer = await MongoMemoryServer.create();
        uri = memoryServer.getUri();
        console.log('⚡ Using In-Memory MongoDB for local development:', uri);
      }

      if (!uri) {
        throw new Error('MONGODB_URI is required in production');
      }

      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
      });
      console.log(` Connected to MongoDB: ${mongoose.connection.host}`);
      return mongoose.connection;
    } catch (error) {
      console.error(' MongoDB connection failed:', error.message);
      if (env.NODE_ENV !== 'production' && !process.env.VERCEL && !memoryServer) {
        console.log('⚡ Falling back to embedded MongoMemoryServer...');
        const { MongoMemoryServer } = await import('mongodb-memory-server');
        memoryServer = await MongoMemoryServer.create();
        const fallbackUri = memoryServer.getUri();
        await mongoose.connect(fallbackUri);
        console.log(` Connected to In-Memory MongoDB: ${mongoose.connection.host}`);
        return mongoose.connection;
      }
      connectPromise = null;
      if (process.env.VERCEL) {
        throw error;
      }
      process.exit(1);
    }
  })();

  return connectPromise;
};

export const disconnectDB = async () => {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
  }
};
