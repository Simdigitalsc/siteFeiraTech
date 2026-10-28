import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { checkSettings } from "./fixtures/settings-checks";
import { checkSettingsHttp } from "./fixtures/settings-http-checks";
test("configurações no PostgreSQL nativo e Server Action real", { timeout: 180000 }, async t => {
  const schema = `settingscheck_${randomUUID().replaceAll("-", "")}`; assert.match(schema, /^settingscheck_[a-f0-9]{32}$/);
  const root = new PrismaClient(); const url = new URL(process.env.DATABASE_URL!); url.searchParams.set("schema", schema);
  await root.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`); const db = new PrismaClient({ datasourceUrl: url.toString() }); let server: ChildProcess | undefined;
  t.after(async () => { if (server && server.exitCode === null) await new Promise<void>(resolve => { server!.once("exit", () => resolve()); server!.kill(); }); await db.$disconnect(); await root.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`); await root.$disconnect(); });
  const migration = spawn(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: url.toString() }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; migration.stdout.on("data", d => { log += d.toString(); }); migration.stderr.on("data", d => { log += d.toString(); });
  await new Promise<void>((resolve, reject) => { migration.once("error", reject); migration.once("exit", code => code === 0 ? resolve() : reject(new Error(log))); });
  const version = await db.$queryRaw<{ version: string }[]>`SELECT version()`; console.info(version[0].version.split(" on ")[0]);
  const fixtures = await checkSettings(t, db);
  await t.test("formulário completo, persistência e permissões via HTTP no PostgreSQL real", async () => {
    // Simula primeiro acesso sem Settings, exclusivamente neste schema descartável.
    await db.settings.delete({ where: { id: "fair" } });
    const adminToken = randomBytes(32).toString("hex"), collaboratorToken = randomBytes(32).toString("hex");
    for (const [role, id, token] of [["ADMIN", fixtures.admin.id, adminToken], ["COLLABORATOR", fixtures.collaborator.id, collaboratorToken]] as const) await db.session.create({ data: { role, ...(role === "ADMIN" ? { adminId: id } : { collaboratorId: id }), tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 600000) } });
    const port = await new Promise<number>((resolve, reject) => { const probe = createServer(); probe.once("error", reject); probe.listen(0, "127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); }); });
    const base = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env: { ...process.env, DATABASE_URL: url.toString(), APP_URL: base, NODE_ENV: "production", SESSION_COOKIE_SECURE: "false" }, stdio: ["ignore", "pipe", "pipe"] });
    let output = ""; server.stdout!.on("data", d => { output += d.toString(); }); server.stderr!.on("data", d => { output += d.toString(); });
    await new Promise<void>((resolve, reject) => { const timer = setInterval(() => { if (output.includes("Ready")) { clearTimeout(deadline); clearInterval(timer); resolve(); } }, 100); const deadline = setTimeout(() => { clearInterval(timer); reject(new Error("Servidor HTTP não iniciou.")); }, 20000); server!.once("exit", () => { clearTimeout(deadline); clearInterval(timer); reject(new Error("Servidor HTTP encerrou.")); }); });
    await checkSettingsHttp(db, base, `ft_admin=${adminToken}`, `ft_collaborator=${collaboratorToken}`, fixtures.collaborator.id);
  });
});
