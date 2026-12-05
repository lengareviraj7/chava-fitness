import app from '../server/src/app.js';
import { connectDB } from '../server/src/config/db.js';

/**
 * Vercel serverless entrypoint bridging Express and MongoDB Atlas.
 */
export default async function handler(req, res) {
  await connectDB();
  return app(req, res);
}
