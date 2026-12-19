import { env } from "./env.js";
import { createPrismaClient } from "./prismaClient.js";

export const prisma = createPrismaClient(env.DATABASE_URL);
