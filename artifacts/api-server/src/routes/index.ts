import { Router, type IRouter } from "express";
import healthRouter from "./health";
import businessRouter from "./business";
import ordersRouter from "./orders";
// M-Pesa STK push has been removed from the storefront. The router file is
// kept on disk for reference but is intentionally NOT mounted: customers pay
// via Paybill manually and confirm by WhatsApp, so there is no callback to
// honour and no order status that should ever change automatically.
// import mpesaRouter from "./mpesa";
import adminRouter from "./admin";
import authRouter from "./auth";
import productsRouter from "./products";

const router: IRouter = Router();

router.use(healthRouter);
router.use(businessRouter);
router.use(ordersRouter);
// router.use(mpesaRouter); // disabled — see import above
router.use(adminRouter);
router.use(authRouter);
router.use(productsRouter);

export default router;
