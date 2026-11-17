import express from "express";
import optionalAuthMiddleware from "../middleware/optionalAuthMiddleware.js";
import {
    getPlanById,
    getPlans,
    createPlan,
    updatePlan,
    deletePlan
} from "../controllers/planController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", optionalAuthMiddleware, getPlans);
router.get("/:id", optionalAuthMiddleware, getPlanById);

router.use(authMiddleware);

router.post("/", createPlan);
router.patch("/:id", updatePlan);
router.delete("/:id", deletePlan);

export default router;
