import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;
const prisma = globalForPrisma.__zenitsuPrisma || new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__zenitsuPrisma = prisma;
}

export default prisma;
