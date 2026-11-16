import express from "express";
import optionalAuthMiddleware from "../middleware/optionalAuthMiddleware.js";
import { getPlanById, getPlans } from "../controllers/planController.js";

const router = express.Router();

router.get("/", optionalAuthMiddleware, getPlans);
router.get("/:id", optionalAuthMiddleware, getPlanById);

export default router;
