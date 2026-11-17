import { test } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { checkTermRevisions } from "./fixtures/term-revision-checks";
test("revisões auditadas do termo e do cronograma preservam venda, estoque e histórico", { timeout: 180000 }, async t => {
  const pg = new PGlite(), root = new URL("../prisma/migrations/", import.meta.url);
  for (const entry of (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) await pg.exec(await readFile(new URL(`${entry.name}/migration.sql`, root), "utf8"));
  const port = await new Promise<number>(resolve => { const probe = createServer(); probe.listen(0,"127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); }); });
  const socket = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port }); await socket.start();
  const db = new PrismaClient({ datasourceUrl: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?connection_limit=1&sslmode=disable` });
  t.after(async () => { await db.$disconnect(); await socket.stop(); await pg.close(); });
  await checkTermRevisions(t, db);
});
