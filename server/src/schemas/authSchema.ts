import * as z from "zod";

const registerSchema = z.strictObject({
    name: z.string().trim().min(1).max(30),
    email: z.email().trim().toLowerCase(),
    password: z
        .string()
        .min(8)
        .refine((password) => Buffer.byteLength(password, "utf8") <= 72, {
            message: "Password must not exceed 72 bytes",
        }),
});

const loginSchema = z.strictObject({
    email: z.email().trim().toLowerCase(),
    password: z.string(),
});

export { registerSchema, loginSchema };
