import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rmdir } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { AdminService } from "../src/lib/admin-service";
import { LocalImageStorage, prepareProductImage } from "../src/lib/image-storage";
import { verifyPassword } from "../src/lib/password";
import { unitSchema, productSchema, listParams } from "../src/lib/admin-validation";
import { authenticateCredentials } from "../src/lib/auth-credentials";

test("CRUDs administrativos via Prisma e PostgreSQL isolado (PGlite socket somente nos testes)", { timeout: 120000 }, async (t) => {
  const pg = new PGlite();
  const root = new URL("../prisma/migrations/", import.meta.url);
  for (const dir of (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) await pg.exec(await readFile(new URL(`${dir.name}/migration.sql`, root), "utf8"));
  const port = await new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); });
  });
  const socket = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1" });
  await socket.start();
  const db = new PrismaClient({ datasourceUrl: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?connection_limit=1&sslmode=disable` });
  const directory = await mkdtemp(path.join(tmpdir(), "feiratech-images-"));
  const storage = new LocalImageStorage(directory);
  t.after(async () => {
    await db.$disconnect(); await socket.stop(); await pg.close();
    for (const key of await readdir(directory)) await storage.remove(key);
    await rmdir(directory);
  });
  const service = new AdminService(db, storage, async () => ({ role: "ADMIN" }));
  const productInput = { name: "Monitor Exemplo", category: "MONITOR", brand: "Marca", model: "Modelo", price: "120,50", description: "Descrição", specifications: '{"Tela":"22 polegadas"}', active: true };
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#0855e7" } }).png().toBuffer();
  const imageFile = () => new File([new Uint8Array(png)], "equipamento.png", { type: "image/png" });

  await t.test("todas as gravações rejeitam acesso sem autorização antes de acessar o banco", async () => {
    const denied = new AdminService(db, storage, async () => { throw new Error("Acesso negado"); });
    const calls = [() => denied.saveProduct({}, [], []), () => denied.setActive("product", "x", {}), () => denied.deleteProduct("x"), () => denied.saveUnit({}), () => denied.deleteUnit("x"), () => denied.saveCollaborator({}), () => denied.savePerson({}), () => denied.deletePersonOrCollaborator("person", "x"), () => denied.resetPassword("x", {})];
    for (const call of calls) await assert.rejects(call, /Acesso negado/);
    assert.equal(await db.product.count(), 0);
  });
  const product = await service.saveProduct(productInput, [{ uploadIndex: 0, alt: "Frente" }, { uploadIndex: 1, alt: "Traseira" }], [imageFile(), imageFile()]);
  await t.test("cria produto, reprocessa imagens e salva arquivos fora do banco", async () => {
    const saved = await db.product.findUniqueOrThrow({ where: { id: product.id }, include: { images: { orderBy: { position: "asc" } } } });
    assert.equal(saved.price.toFixed(2), "120.50");
    assert.deepEqual(saved.specifications, { Tela: "22 polegadas" });
    assert.equal(saved.images.length, 2);
    const data = await storage.read(saved.images[0].storageKey!);
    assert.equal((await sharp(data).metadata()).format, "webp");
    assert.ok(saved.images[0].url.startsWith("/media/products/"));
    assert.equal(productSchema.safeParse({ ...productInput, stock: 5 }).success, false);
    assert.equal(productSchema.safeParse({ ...productInput, price: "-1" }).success, false);
    assert.equal(productSchema.safeParse({ ...productInput, specifications: "[]" }).success, false);
  });
  await t.test("edita produto, reorganiza/prioriza/remove imagens e bloqueia edição obsoleta", async () => {
    const before = await db.product.findUniqueOrThrow({ where: { id: product.id }, include: { images: { orderBy: { position: "asc" } } } });
    const record = { id: before.id, version: before.updatedAt.toISOString() };
    await service.saveProduct({ ...productInput, name: "Monitor Editado", price: "150.00" }, [{ id: before.images[1].id, alt: "Nova capa" }, { id: before.images[0].id, alt: "Segunda" }], [], record);
    const reordered = await db.product.findUniqueOrThrow({ where: { id: product.id }, include: { images: { orderBy: { position: "asc" } } } });
    assert.equal(reordered.images[0].id, before.images[1].id);
    assert.equal(reordered.name, "Monitor Editado");
    await assert.rejects(service.saveProduct(productInput, [], [], record), /alterado por outra pessoa/);
    await service.saveProduct(productInput, [{ id: reordered.images[0].id, alt: "Capa" }], [], { id: reordered.id, version: reordered.updatedAt.toISOString() });
    assert.equal(await db.productImage.count({ where: { productId: product.id } }), 1);
    await assert.rejects(storage.read(before.images[0].storageKey!));
    const latest = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    await assert.rejects(service.saveProduct(productInput, [{ id: "imagem-de-outro-produto", alt: "Inválida" }], [], { id: latest.id, version: latest.updatedAt.toISOString() }), /não pertence/);
  });
  await t.test("valida conteúdo, tamanho, limite de imagens e chaves de armazenamento", async () => {
    await assert.rejects(prepareProductImage(new File(["<svg/>"], "foto.svg", { type: "image/svg+xml" })), /Envie apenas/);
    await assert.rejects(prepareProductImage(new File(["não é PNG"], "foto.png", { type: "image/png" })), /Imagem inválida/);
    await assert.rejects(prepareProductImage({ type: "image/png", size: 6 * 1024 * 1024, arrayBuffer: async () => { throw new Error("Não deve ler arquivo grande"); } }), /até 5 MB/);
    await assert.rejects(service.saveProduct(productInput, Array.from({ length: 9 }, (_, uploadIndex) => ({ uploadIndex, alt: "Imagem" })), Array.from({ length: 9 }, imageFile)));
    await assert.rejects(async () => storage.read("../../.env"), /Chave de imagem inválida/);
  });

  const unitInput = { productId: product.id, serialNumber: "SERIAL-ONLY", assetNumber: "", accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos", status: "AVAILABLE" };
  const unit = await service.saveUnit(unitInput);
  await t.test("unidade aceita um identificador e estoque é derivado, inclusive esgotamento", async () => {
    const saved = await db.equipmentUnit.findUniqueOrThrow({ where: { id: unit.id } });
    assert.equal(saved.assetNumber, null);
    assert.equal(await db.equipmentUnit.count({ where: { productId: product.id, status: "AVAILABLE" } }), 1);
    for (const status of ["SOLD", "RESERVED"]) assert.equal(unitSchema.safeParse({ ...unitInput, status }).success, false);
    await assert.rejects(service.saveUnit({ ...unitInput, serialNumber: "", assetNumber: " " }));
    await assert.rejects(service.saveUnit(unitInput), /Unique constraint|unique constraint/i);
    await service.saveUnit({ ...unitInput, status: "INACTIVE" }, { id: saved.id, version: saved.updatedAt.toISOString() });
    assert.equal(await db.equipmentUnit.count({ where: { productId: product.id, status: "AVAILABLE" } }), 0);
    assert.ok(await db.product.findFirst({ where: { id: product.id, units: { none: { status: "AVAILABLE" } } } }));
    await assert.rejects(service.deleteProduct(product.id), /possui unidades físicas/);
    await db.equipmentUnit.update({ where: { id: unit.id }, data: { status: "RESERVED" } });
    const reserved = await db.equipmentUnit.findUniqueOrThrow({ where: { id: unit.id } });
    await assert.rejects(service.saveUnit(unitInput, { id: unit.id, version: reserved.updatedAt.toISOString() }), /vendidas ou reservadas/);
    await assert.rejects(service.deleteUnit(unit.id), /vendida, reservada/);
    await assert.rejects(db.equipmentUnit.update({ where: { id: unit.id }, data: { status: "SOLD" } }));
    await assert.rejects(service.deleteUnit(unit.id), /vendida, reservada/);
  });

  const collaboratorInput = { fullName: "Pessoa Fictícia", cpf: "000.000.001-91", email: " PESSOA@EXAMPLE.TEST ", department: "", phone: "", active: true, password: "Senha-inicial-teste-2026!" };
  const collaborator = await service.saveCollaborator(collaboratorInput);
  await t.test("colaborador normaliza dados, rejeita duplicados e nunca retorna hash", async () => {
    assert.equal(collaborator.cpf, "00000000191");
    assert.equal(collaborator.email, "pessoa@example.test");
    assert.equal("passwordHash" in collaborator, false);
    await assert.rejects(service.saveCollaborator({ ...collaboratorInput, email: "outra@example.test" }), /unique constraint/i);
    await assert.rejects(service.saveCollaborator({ ...collaboratorInput, cpf: "00000000272" }), /unique constraint/i);
    await assert.rejects(service.saveCollaborator({ ...collaboratorInput, passwordHash: "injetado" }));
  });
  await t.test("edição e inativação preservam senha e revogam sessões", async () => {
    await db.session.create({ data: { tokenHash: "a".repeat(64), role: "COLLABORATOR", collaboratorId: collaborator.id, expiresAt: new Date(Date.now() + 60000) } });
    const previous = await db.collaborator.findUniqueOrThrow({ where: { id: collaborator.id } });
    await service.saveCollaborator({ fullName: "Pessoa Fictícia Editada", cpf: previous.cpf, email: previous.email, department: "TI", phone: "", active: false }, { id: previous.id, version: previous.updatedAt.toISOString() });
    const inactive = await db.collaborator.findUniqueOrThrow({ where: { id: previous.id } });
    assert.equal(inactive.active, false);
    assert.equal(inactive.passwordHash, previous.passwordHash);
    assert.equal(await db.session.count({ where: { collaboratorId: previous.id } }), 0);
    assert.equal(await authenticateCredentials(db, "COLLABORATOR", previous.email, collaboratorInput.password), null);
    await service.setActive("collaborator", previous.id, { active: true });
    assert.equal((await authenticateCredentials(db, "COLLABORATOR", previous.email, collaboratorInput.password))?.id, previous.id);
  });
  await t.test("redefinição de senha gera hash novo e revoga todas as sessões", async () => {
    await db.session.create({ data: { tokenHash: "b".repeat(64), role: "COLLABORATOR", collaboratorId: collaborator.id, expiresAt: new Date(Date.now() + 60000) } });
    await service.resetPassword(collaborator.id, { password: "Nova-senha-teste-2026!" });
    const saved = await db.collaborator.findUniqueOrThrow({ where: { id: collaborator.id } });
    assert.equal(await verifyPassword("Nova-senha-teste-2026!", saved.passwordHash), true);
    assert.equal(await verifyPassword(collaboratorInput.password, saved.passwordHash), false);
    assert.equal(await authenticateCredentials(db, "COLLABORATOR", saved.email, collaboratorInput.password), null);
    assert.equal((await authenticateCredentials(db, "COLLABORATOR", saved.email, "Nova-senha-teste-2026!"))?.id, collaborator.id);
    assert.equal(await db.session.count({ where: { collaboratorId: collaborator.id } }), 0);
    await assert.rejects(service.resetPassword(collaborator.id, { password: "curta" }));
  });

  const person = await service.savePerson({ name: "Pessoa Autorizada Exemplo", cpf: "000.000.002-72", role: "Analista", active: true });
  await t.test("pessoa autorizada pode ser criada, editada, ativada e desativada sem papel fixo", async () => {
    const saved = await db.authorizedPerson.findUniqueOrThrow({ where: { id: person.id } });
    assert.equal(saved.cpf, "00000000272");
    await service.savePerson({ name: saved.name, cpf: saved.cpf, role: "Coordenador", active: true }, { id: saved.id, version: saved.updatedAt.toISOString() });
    await service.setActive("person", person.id, { active: false });
    assert.equal((await db.authorizedPerson.findUniqueOrThrow({ where: { id: person.id } })).active, false);
    await service.setActive("person", person.id, { active: true });
  });
  await t.test("bloqueia exclusão com histórico e permite excluir cadastros sem dependências", async () => {
    await db.sale.create({ data: { collaboratorId: collaborator.id, equipmentUnitId: unit.id, representativeId: person.id, witness1Id: person.id, totalValue: 120, installmentBalance: 0, installmentCount: 0, installmentValue: 0, paymentMethod: "PIX" } });
    await assert.rejects(service.deletePersonOrCollaborator("collaborator", collaborator.id), /possui vendas ou solicitações/);
    await assert.rejects(service.deletePersonOrCollaborator("person", person.id), /vinculada a uma venda ou termo/);
    const unused = await service.saveProduct({ ...productInput, category: "CELLPHONE" }, [{ uploadIndex: 0, alt: "Foto" }], [imageFile()]);
    const image = await db.productImage.findFirstOrThrow({ where: { productId: unused.id } });
    await service.deleteProduct(unused.id);
    assert.equal(await db.product.count({ where: { id: unused.id } }), 0);
    await assert.rejects(storage.read(image.storageKey!));
    const emptyUnit = await service.saveUnit({ ...unitInput, serialNumber: "SAFE-DELETE" });
    await service.deleteUnit(emptyUnit.id);
    assert.equal(await db.equipmentUnit.count({ where: { id: emptyUnit.id } }), 0);
    const unusedPerson = await service.savePerson({ name: "Outra Pessoa Fictícia", cpf: "00000000353", role: "Analista", active: true });
    await service.deletePersonOrCollaborator("person", unusedPerson.id);
    const unusedCollaborator = await service.saveCollaborator({ ...collaboratorInput, cpf: "00000000353", email: "outra@example.test" });
    await service.deletePersonOrCollaborator("collaborator", unusedCollaborator.id);
    assert.equal(await db.collaborator.count({ where: { id: unusedCollaborator.id } }), 0);
    assert.equal(listParams({ page: "-1", q: "  exemplo  " }).page, 1);
  });
});
