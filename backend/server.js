import 'dotenv/config';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from './app.js';
import { connectDatabase, readConfig } from './config/database.js';
import { recoverPendingIncidents } from './services/incident-creation.js';

let config;
let server;
let recoveryTimer;
let recovery;
let stopping = false;

try {
  config = readConfig(process.env);
  try {
    await connectDatabase(config.uri);
  } catch {
    throw new Error('Could not connect to MongoDB');
  }
  await recoverPendingIncidents();
  server = app.listen(config.port, '127.0.0.1');
  await once(server, 'listening');
  console.log(`Express server listening on port ${server.address().port}`);
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  recoveryTimer = setInterval(() => {
    if (recovery) return;
    recovery = recoverPendingIncidents()
      .catch(() => console.error('Could not recover pending incidents'))
      .finally(() => { recovery = undefined; });
  }, 5000);
} catch (error) {
  console.error(`Express server failed to start: ${error.message}`);
  process.exitCode = 1;
  await disconnectDatabase();
}

async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(recoveryTimer);
  await Promise.all([new Promise(resolve => server.close(resolve)), recovery]);
  await disconnectDatabase();
}

async function disconnectDatabase() {
  try {
    await mongoose.disconnect();
  } catch {
    console.error('Could not close the MongoDB connection');
    process.exitCode = 1;
  }
}
