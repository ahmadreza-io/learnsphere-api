import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import { pinoHttp } from 'pino-http';
import cookieParser from 'cookie-parser';
import { authRouter } from './modules/auth/auth.routes.js';
import { courseRouter } from './modules/courses/courses.routes.js';
import { enrollmentRouter } from './modules/enrollments/enrollments.route.js';
import { adminRouter } from '@/modules/admin/admin.routes.js';

import { errorHandler } from './shared/middleware/error-handler.js';
import { NotFoundError } from './shared/errors/app.error.js';

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  })
);

app.use(
  pinoHttp({
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'res.header'],
      censor: '[REDACTED]',
    },
  })
);
app.use(express.json({ limit: '1mb' }));

app.use(cookieParser());

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/courses', courseRouter);
app.use('/api/v1/enrollments', enrollmentRouter);
app.use('/api/v1/admin', adminRouter);

// unknown routes
app.use((req, res, next) => {
  next(new NotFoundError('Route not found'));
});

// Global Error handler
app.use(errorHandler);

export { app };
