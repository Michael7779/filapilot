import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const CONNECT_TIMEOUT_MS = 10_000;
const DEFAULT_POOL_SIZE = 10;

// Ein Client fuer die angegebene Datenbank. Die Poolgroesse laesst sich wie bisher ueber "?connection_limit=" in der Adresse setzen.
export function createPrismaClient(databaseUrl: string): PrismaClient {
  const limit = Number(new URL(databaseUrl).searchParams.get("connection_limit"));
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      max: limit > 0 ? limit : DEFAULT_POOL_SIZE,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS
    })
  });
}
