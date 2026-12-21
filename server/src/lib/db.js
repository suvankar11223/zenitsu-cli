import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../../generated/prisma/client";

const globalForPrisma = globalThis;
const databaseUrl = process.env.DATABASE_URL || "file:./prisma/dev.db";

const prisma = globalForPrisma.__zenitsuPrisma || new PrismaClient({
  adapter: new PrismaBetterSqlite3(
    { url: databaseUrl },
    { timestampFormat: "unixepoch-ms" }
  ),
});

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__zenitsuPrisma = prisma;
}

export default prisma;
