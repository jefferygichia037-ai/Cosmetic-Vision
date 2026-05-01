import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
// 8 MB allows the admin to upload a single product image (max 5 MB raw,
// ~6.7 MB once base64-encoded) plus other JSON fields in the same request.
app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ extended: true, limit: "8mb" }));

// Note: uploaded product images are now served by the streaming route in
// `routes/products.ts` (`GET /api/uploads/products/:filename`) which reads
// from Object Storage. The old `express.static(UPLOADS_DIR, ...)` mount has
// been removed.

app.use("/api", router);

export default app;
