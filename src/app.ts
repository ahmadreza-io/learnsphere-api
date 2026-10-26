import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

import { errorHandler } from "./shared/middleware/error-handler.js";
import { healthRouter } from "./modules/health/health.routes.js";

const app = express();

app.disable("x-powered-by");

app.use(helmet());
app.use(pinoHttp());
app.use(express.json({ limit: "1mb" }));

app.use("/health", healthRouter);

app.use((_req, res) => {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      msg: "Route not found",
    },
  });
});

app.use(errorHandler);

export { app };
