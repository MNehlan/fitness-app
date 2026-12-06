import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

// Routes
import exerciseRouters from "./routes/exerciseRoutes.js";
import workoutRoutes from "./routes/workoutRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import planRoutes from "./routes/planRoutes.js";

//error middleware
import errorMiddleware from "./middleware/errorMiddleware.js";
import AppError from "./utils/AppError.js";
import { env } from "./config/env.js";
import originMiddleware from "./middleware/originMiddleware.js";

const app = express();

// Global middleware
app.use(
    cors({
        origin: env.CLIENT_URL,
        credentials: true,
    }),
);
app.use(express.json());
app.use(cookieParser());
app.use(originMiddleware);

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/exercises", exerciseRouters);
app.use("/api/workouts", workoutRoutes);
app.use("/api/plans", planRoutes);

// Handle unknown routes
app.use((req, _res, next) => {
    next(new AppError(`Couldn't find ${req.originalUrl} route`, 404));
});

app.use(errorMiddleware);

export default app;
