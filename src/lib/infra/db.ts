import path from "node:path";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@/generated/prisma/client";

// One Prisma client. SQLite locally via libSQL adapter; the schema is
// Postgres-portable — production swaps the adapter + datasource provider.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function databaseUrl(): string {
  const env = process.env.DATABASE_URL;
  if (env && env.startsWith("file:") && !env.startsWith("file:/")) {
    // Resolve relative sqlite paths against the app root, not the CWD of
    // whichever process (seed, server, tests) happens to import us.
    return "file:" + path.join(/*turbopackIgnore: true*/ process.cwd(), env.slice("file:".length).replace(/^\.\//, ""));
  }
  return env ?? "file:" + path.join(/*turbopackIgnore: true*/ process.cwd(), "prisma", "dev.db");
}

export const db: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({ adapter: new PrismaLibSql({ url: databaseUrl() }) });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

export const TENANT_ID = "demo-shop";
export const BRANCH_ID = "main";
