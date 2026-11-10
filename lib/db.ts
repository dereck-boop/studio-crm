import { PrismaClient } from "@prisma/client";
import { withConnectTimeout } from "./dbRetry";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// A longer connect timeout than Prisma's 5s default, so a sleeping Neon database has time to wake.
export const db = globalForPrisma.prisma ?? new PrismaClient({ datasourceUrl: withConnectTimeout(process.env.DATABASE_URL) });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
