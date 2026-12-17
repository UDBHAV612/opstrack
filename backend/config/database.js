import mongoose from 'mongoose';

export function readConfig(env) {
  const uri = env.MONGODB_URI?.trim();
  if (!uri) throw new Error('MONGODB_URI is required');

  const port = Number(env.PORT?.trim() || 5001);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be an integer between 0 and 65535');
  }
  return { uri, port };
}

export function connectDatabase(uri) {
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
}
