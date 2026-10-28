import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { PrismaClient } from "@prisma/client";
import { checkAdminAccounts } from "./fixtures/admin-account-checks";
import { checkAdminAccountHttp } from "./fixtures/admin-account-http-checks";
test("administradores no PostgreSQL nativo, schema descartável e conexões concorrentes", { timeout: 180000 }, async t => {
  const schema = `admincheck_${randomUUID().replaceAll("-", "")}`;
  assert.match(schema, /^admincheck_[a-f0-9]{32}$/);
  const root = new PrismaClient();
  const url = new URL(process.env.DATABASE_URL!); url.searchParams.set("schema", schema);
  await root.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const db = new PrismaClient({ datasourceUrl: url.toString() });
  let server: ChildProcess | undefined;
  t.after(async () => {
    if (server && server.exitCode === null) await new Promise<void>(resolve => { server!.once("exit", () => resolve()); server!.kill(); });
    await db.$disconnect(); await root.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`); await root.$disconnect();
  });
  const version = await root.$queryRaw<{ version: string }[]>`SELECT version()`; assert.match(version[0].version, /^PostgreSQL/);
  const child = spawn(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: url.toString() }, stdio: ["ignore", "pipe", "pipe"] });
  let output = ""; child.stdout.on("data", d => { output += d.toString(); }); child.stderr.on("data", d => { output += d.toString(); });
  await new Promise<void>((resolve, reject) => { child.once("error", reject); child.once("exit", code => code === 0 ? resolve() : reject(new Error(output))); });
  console.info(`${version[0].version.split(" on ")[0]}; nove migrations aplicadas em schema exclusivo de teste.`);
  await checkAdminAccounts(t, db, url.toString());
  await t.test("Server Actions e sete rotas administrativas no PostgreSQL nativo", async () => {
    const admin = await db.admin.findFirstOrThrow({ where: { active: true } });
    const collaborator = await db.collaborator.create({ data: { fullName: "Colaborador teste nativo", cpf: "12345678909", email: "collaborator-native@example.test", phone: "48999999999", department: "Teste", passwordHash: "fixture-unused-password" } });
    const adminToken = randomBytes(32).toString("hex"), collaboratorToken = randomBytes(32).toString("hex");
    for (const [role, ownerId, token] of [["ADMIN", admin.id, adminToken], ["COLLABORATOR", collaborator.id, collaboratorToken]] as const) await db.session.create({ data: { role, ...(role === "ADMIN" ? { adminId: ownerId } : { collaboratorId: ownerId }), tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 600000) } });
    const port = await new Promise<number>((resolve, reject) => {
      const probe = createServer(); probe.once("error", reject); probe.listen(0, "127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); });
    });
    const base = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env: { ...process.env, DATABASE_URL: url.toString(), APP_URL: base, NODE_ENV: "production", SESSION_COOKIE_SECURE: "false" }, stdio: ["ignore", "pipe", "pipe"] });
    let logs = ""; server.stdout!.on("data", d => { logs += d.toString(); }); server.stderr!.on("data", d => { logs += d.toString(); });
    await new Promise<void>((resolve, reject) => {
      const timer = setInterval(() => { if (logs.includes("Ready")) { clearTimeout(deadline); clearInterval(timer); resolve(); } }, 100);
      const deadline = setTimeout(() => { clearInterval(timer); reject(new Error("Servidor HTTP nativo não iniciou.")); }, 20000);
      server!.once("exit", () => { clearTimeout(deadline); clearInterval(timer); reject(new Error("Servidor HTTP nativo encerrou antes da validação.")); });
    });
    await checkAdminAccountHttp(db, base, admin.id, `ft_admin=${adminToken}`, `ft_collaborator=${collaboratorToken}`);
  });
});
