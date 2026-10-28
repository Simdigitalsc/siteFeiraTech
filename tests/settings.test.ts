import { test } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { checkSettings } from "./fixtures/settings-checks";
test("configurações gerais: persistência, permissões e feira ativa", { timeout: 120000 }, async t => {
  const pg = new PGlite(), root = new URL("../prisma/migrations/", import.meta.url);
  for (const dir of (await readdir(root, { withFileTypes: true })).filter(d => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) await pg.exec(await readFile(new URL(`${dir.name}/migration.sql`, root), "utf8"));
  const port = await new Promise<number>((resolve, reject) => { const probe = createServer(); probe.once("error", reject); probe.listen(0, "127.0.0.1", () => { const value = probe.address(); if (value && typeof value === "object") probe.close(() => resolve(value.port)); }); });
  const socket = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1" }); await socket.start();
  const db = new PrismaClient({ datasourceUrl: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?connection_limit=1&sslmode=disable` });
  t.after(async () => { await db.$disconnect(); await socket.stop(); await pg.close(); });
  await checkSettings(t, db);
});
