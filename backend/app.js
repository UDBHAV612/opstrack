import cors from 'cors';
import express from 'express';
import healthRouter from './routes/health.js';
import services from './routes/services.js';
import incidents from './routes/incidents.js';
import { handleError, notFound } from './middleware/errors.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use('/api', healthRouter);
app.use('/api/services', services);
app.use('/api/incidents', incidents);
app.use(notFound);
app.use(handleError);

export default app;
