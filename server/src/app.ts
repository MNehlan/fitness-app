import express from "express";
import cors from "cors";

// Routes
import exerciseRouters from "./routes/exerciseRoutes.js";
import workoutRoutes from "./routes/workoutRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import planRoutes from "./routes/planRoutes.js";

//error middleware
import errorHandler from "./middleware/errorHandler.js";
import AppError from "./utils/AppError.js";
import { env } from "./config/env.js";

const app = express();

// Global middleware
app.use(
    cors({
        origin: env.CLIENT_URL,
    }),
);
app.use(express.json());

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/exercises", exerciseRouters);
app.use("/api/workouts", workoutRoutes);
app.use("/api/plans", planRoutes);

// Handle unknown routes
app.use((req, _res, next) => {
    next(new AppError(`Couldn't find ${req.originalUrl} route`, 404));
});

// Error-handling middleware must come after routes
app.use(errorHandler);

export default app;
