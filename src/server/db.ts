import { PrismaPg } from "@prisma/adapter-pg";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import { PrismaClient } from "~Prisma/client";
import { env } from "~/env";

// One small pool per server instance. On Vercel, suspended function instances
// otherwise keep idle sockets open until Postgres runs out of slots
// ("too many clients already"). attachDatabasePool keeps the instance awake
// just long enough for idleTimeoutMillis to close released connections, so the
// timeout stays short. It is a no-op outside Vercel.
const createPrismaClient = () => {
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 5_000,
  });
  attachDatabasePool(pool);

  return new PrismaClient({
    adapter: new PrismaPg(pool),
    log:
      env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });
};

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined;
};

export const db = globalForPrisma.prisma ?? createPrismaClient();

if (env.NODE_ENV !== "production") globalForPrisma.prisma = db;
