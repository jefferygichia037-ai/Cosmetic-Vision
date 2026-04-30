import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { UPLOADS_DIR } from "./lib/products";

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

// Serve uploaded product images (long-lived cache OK; filenames are unique per upload)
app.use(
  "/api/uploads/products",
  express.static(UPLOADS_DIR, {
    maxAge: "30d",
    fallthrough: true,
    index: false,
  }),
);

app.use("/api", router);

export default app;
