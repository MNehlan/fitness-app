import express from "express";
import optionalAuthMiddleware from "../middleware/optionalAuthMiddleware.js";
import {
    getPlanById,
    getPlanDay,
    replacePlanDayWorkout,
    getPlans,
    createPlan,
    updatePlan,
    deletePlan,
    copyPlan,
    addWorkoutsToPlan,
    updateScheduledWorkout,
    removeScheduledWorkout
} from "../controllers/planController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", optionalAuthMiddleware, getPlans);
router.get("/:id", optionalAuthMiddleware, getPlanById);
router.get("/:id/days/:dayNumber", optionalAuthMiddleware, getPlanDay);

router.use(authMiddleware);

router.post("/", createPlan);
router.patch("/:id", updatePlan);
router.delete("/:id", deletePlan);
router.post("/:id/copy", copyPlan);
router.post("/:id/workouts", addWorkoutsToPlan);
router.put("/:id/days/:dayNumber/workout", replacePlanDayWorkout);
router.patch("/:id/workouts/:planWorkoutId", updateScheduledWorkout);
router.delete("/:id/workouts/:planWorkoutId", removeScheduledWorkout);

export default router;
