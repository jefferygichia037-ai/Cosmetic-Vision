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
// Body parsers. The product write routes accept inline base64 image data
// (~6.7 MB for a 5 MB raw file) and need a higher limit; everything else
// stays on a tight 200 KB default to limit DoS exposure on public endpoints.
const largeJson = express.json({ limit: "8mb" });
app.use(["/api/products", "/api/products/upload"], (req, res, next) => {
  if (req.method === "GET" || req.method === "DELETE") return next();
  largeJson(req, res, next);
});
app.use(express.json({ limit: "200kb" }));
app.use(express.urlencoded({ extended: true, limit: "200kb" }));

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
