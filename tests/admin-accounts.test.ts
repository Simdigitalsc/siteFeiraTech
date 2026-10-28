import { test } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { checkAdminAccounts } from "./fixtures/admin-account-checks";
test("administradores: serviço, autorização e auditoria no PostgreSQL isolado PGlite", { timeout: 120000 }, async t => {
  const pg = new PGlite();
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  for (const item of (await readdir(migrations, { withFileTypes: true })).filter(d => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) await pg.exec(await readFile(new URL(`${item.name}/migration.sql`, migrations), "utf8"));
  const port = await new Promise<number>((resolve, reject) => {
    const server = createServer(); server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { const value = server.address(); if (value && typeof value === "object") server.close(() => resolve(value.port)); });
  });
  const socket = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1" }); await socket.start();
  const db = new PrismaClient({ datasourceUrl: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?connection_limit=1&sslmode=disable` });
  t.after(async () => { await db.$disconnect(); await socket.stop(); await pg.close(); });
  await checkAdminAccounts(t, db);
});
