import express from "express";
import { login, demoLogin, register, logout, getCurrentUser } from "../controllers/authController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import demoLoginRateLimit from "../middleware/demoLoginRateLimit.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/demo-login", demoLoginRateLimit, demoLogin);
router.post("/logout", logout);
router.get("/me", authMiddleware, getCurrentUser);

export default router;
