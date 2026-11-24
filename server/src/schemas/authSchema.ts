import * as z from "zod";

const registerSchema = z.strictObject({
    name: z
        .string()
        .trim()
        .min(1, "Name is required")
        .max(30, "Name must not exceed 30 characters"),
    email: z.email().trim().toLowerCase(),
    password: z
        .string()
        .min(8, "Password must contain at least 8 characters")
        .refine((password) => Buffer.byteLength(password, "utf8") <= 72, {
            message: "Password must not exceed 72 bytes",
        }),
});

const loginSchema = z.strictObject({
    email: z.email("Enter a valid email address").trim().toLowerCase(),
    password: z.string("Password is required").min(1, "Password is required"),
});

export { registerSchema, loginSchema };
