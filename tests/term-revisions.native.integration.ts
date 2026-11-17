import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { PrismaClient } from "@prisma/client";
import { checkTermRevisions } from "./fixtures/term-revision-checks";
import { TermRevisionService } from "../src/lib/term-revision-service";
import { FinanceService } from "../src/lib/finance";

test("revisão de termo no PostgreSQL nativo, concorrência financeira e HTTP", { timeout: 240000 }, async t => {
  const schema = `revisioncheck_${randomUUID().replaceAll("-", "")}`; assert.match(schema, /^revisioncheck_[a-f0-9]{32}$/);
  const root = new PrismaClient(), url = new URL(process.env.DATABASE_URL!); url.searchParams.set("schema", schema); url.searchParams.set("connection_limit", "5");
  await root.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const db = new PrismaClient({ datasourceUrl: url.toString() }), second = new PrismaClient({ datasourceUrl: url.toString() }); let server: ChildProcess | undefined;
  t.after(async () => { if (server && server.exitCode === null) await new Promise<void>(resolve => { server!.once("exit", () => resolve()); server!.kill(); }); await second.$disconnect(); await db.$disconnect(); await root.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`); await root.$disconnect(); });
  async function command(args: string[]) {
    const child = spawn(process.execPath, ["node_modules/prisma/build/index.js", ...args], { env: { ...process.env, DATABASE_URL: url.toString() }, stdio: ["ignore", "pipe", "pipe"] });
    let output = ""; child.stdout.on("data", data => { output += data.toString(); }); child.stderr.on("data", data => { output += data.toString(); });
    await new Promise<void>((resolve,reject) => { child.once("error",reject); child.once("exit", code => code === 0 ? resolve() : reject(new Error(output))); });
  }
  await command(["migrate","deploy"]);
  await t.test("migration aplica sem drift e pode ser executada novamente", async () => { await command(["migrate","deploy"]); await command(["migrate","diff","--from-schema-datasource","prisma/schema.prisma","--to-schema-datamodel","prisma/schema.prisma","--exit-code"]); });
  const f = await checkTermRevisions(t,db);
  const otherService = new TermRevisionService(second, f.storage, f.renderer, async () => ({ ownerId: f.admin.id }));
  await t.test("duas revisões simultâneas não sobrescrevem termo nem criam versões duplicadas", async () => {
    const fresh = await f.fixture(), id = fresh.sales[0].id;
    const a = await f.inputFor(id), b = await f.inputFor(id);
    const results = await Promise.allSettled([f.service.revise(a), otherService.revise(b)]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    const failure = results.find(result => result.status === "rejected"); assert.ok(failure?.status === "rejected"); assert.match(failure.reason.message, /outro administrador/);
    assert.equal(await db.termRevision.count({ where: { saleId: id } }),1);
    assert.equal(await db.saleDocument.count({ where: { saleId: id } }),2);
  });
  await t.test("repetição concorrente da mesma operação retorna a mesma revisão", async () => {
    const fresh = await f.fixture(), input = await f.inputFor(fresh.sales[0].id);
    const [a,b] = await Promise.all([f.service.revise(input), otherService.revise(input)]); assert.deepEqual(a,b);
    assert.equal(await db.termRevision.count({ where: { saleId: fresh.sales[0].id } }),1);
  });
  await t.test("recebimento e alteração de parcelas concorrentes não perdem dinheiro ou auditoria", async () => {
    const fresh = await f.fixture(), id = fresh.sales[0].id, input = await f.inputFor(id), row = (await f.finance.receipts(id))[0];
    const finance = new FinanceService(second, async () => ({ ownerId: f.admin.id }));
    const results = await Promise.allSettled([
      f.service.revise({ ...input, payment: { ...input.payment!, installmentCount: 3, installmentValue: "40" } }),
      finance.changeReceipt({ id: row.id, version: row.updatedAt.toISOString(), action: "PAY", confirmed: true, reason: "" }),
    ]);
    assert.equal(results.filter(result => result.status === "fulfilled").length,1);
    const active = await f.finance.receipts(id), revisions = await db.termRevision.count({ where: { saleId: id } });
    if (revisions) { assert.equal(active.length,3); assert.equal(active.filter(row => row.status === "PAID").length,0); }
    else { assert.equal(active.length,2); assert.equal(active.filter(row => row.status === "PAID").length,1); }
    const report = await f.finance.report({}); const sale = report.rows.find(row => row.id === id)!;
    assert.equal(sale.value,"120.00"); assert.equal(sale.received, revisions ? "0.00" : "60.00");
    const failure = results.find(result => result.status === "rejected"); assert.ok(failure?.status === "rejected"); assert.match(failure.reason.message,/recebidas|substituído/);
  });
  await t.test("tela administrativa, emissão por Server Action e PDFs privados via HTTP", async () => {
    const adminToken = randomBytes(32).toString("hex"), buyerToken = randomBytes(32).toString("hex"), otherToken = randomBytes(32).toString("hex");
    for (const [role,id,token] of [["ADMIN",f.admin.id,adminToken],["COLLABORATOR",f.collaborator.id,buyerToken],["COLLABORATOR",f.other.id,otherToken]] as const) await db.session.create({ data: { role, ...(role === "ADMIN" ? { adminId: id } : { collaboratorId: id }), tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now()+600000) } });
    const port = await new Promise<number>(resolve => { const probe = createServer(); probe.listen(0,"127.0.0.1", () => { const address=probe.address(); if(address && typeof address==="object")probe.close(()=>resolve(address.port)); }); });
    const base=`http://127.0.0.1:${port}`, cookie=`ft_admin=${adminToken}`;
    server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{env:{...process.env,DATABASE_URL:url.toString(),APP_URL:base,NODE_ENV:"production",SESSION_COOKIE_SECURE:"false",DOCUMENT_STORAGE_PATH:f.directory},stdio:["ignore","pipe","pipe"]});
    let output="";server.stdout!.on("data",data=>{output+=data.toString();});server.stderr!.on("data",data=>{output+=data.toString();});
    await new Promise<void>((resolve,reject)=>{const timer=setInterval(()=>{if(output.includes("Ready")){clearTimeout(deadline);clearInterval(timer);resolve();}},100);const deadline=setTimeout(()=>{clearInterval(timer);reject(new Error(output));},25000);});
    const fresh=await f.fixture(), id=fresh.sales[0].id, route=`/admin/vendas/${id}/termo`;
    const html=await(await fetch(base+route,{headers:{Cookie:cookie}})).text();
    assert.ok(html.replace(/<!--[\s\S]*?-->/g, "").includes("Responsáveis da versão 2"));assert.ok(html.includes("Condições de pagamento"));assert.ok(!html.includes("passwordHash"));
    const formHtml=(html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g)??[]).find(form=>form.includes('name="operationId"'));assert.ok(formHtml);
    const total=(formHtml.match(/<input\b[^>]*>/g)??[]).find(field=>field.includes('name="totalValue"'));assert.ok(total && /readonly/i.test(total));
    const form=new FormData(), decode=(value:string)=>value.replace(/&quot;/g,'"').replace(/&#x27;/g,"'").replace(/&amp;/g,"&");
    for(const field of formHtml.match(/<input\b[^>]*>/g)??[]){const name=field.match(/\bname="([^"]*)"/)?.[1];if(name)form.set(decode(name),decode(field.match(/\bvalue="([^"]*)"/)?.[1]??""));}
    Object.entries({representativeId:f.people[2].id,witnessId:f.people[1].id,totalValue:"120.00",installmentBalance:"120.00",installmentCount:"3",installmentValue:"40.00",firstInstallmentDate:"2027-02-01",paymentMethod:"BOLETO",reason:"Correção administrativa HTTP para nova emissão",acknowledged:"on"}).forEach(([key,value])=>form.set(key,value));
    for(const headers of [new Headers(),new Headers({Cookie:`ft_collaborator=${buyerToken}`})]){
      assert.equal((await fetch(base+route,{headers,redirect:"manual"})).status,307);
      const response=await fetch(base+route,{method:"POST",body:form,headers:new Headers([...headers.entries(),["Origin",base]]),redirect:"manual"});assert.ok([303,307].includes(response.status));
    }
    assert.equal(await db.termRevision.count({where:{saleId:id}}),0);
    const response=await fetch(base+route,{method:"POST",body:form,headers:{Cookie:cookie,Origin:base},redirect:"manual"});assert.equal(response.status,303,await response.text());
    assert.equal((await fetch(base+route,{method:"POST",body:form,headers:{Cookie:cookie,Origin:base},redirect:"manual"})).status,303);
    assert.equal(await db.termRevision.count({where:{saleId:id}}),1);
    const doc=await db.saleDocument.findFirstOrThrow({where:{saleId:id,termRevisionId:{not:null}}});
    for(const[value,status]of[[cookie,200],[`ft_collaborator=${buyerToken}`,200],[`ft_collaborator=${otherToken}`,404],["",404]]as const){const pdf=await fetch(`${base}/documentos/${doc.id}`,{headers:{Cookie:value}});assert.equal(pdf.status,status);if(status===200)assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString(),"%PDF-");}
    for(const page of [`/admin/vendas/${id}`,"/minha-conta"]){const result=await(await fetch(base+page,{headers:{Cookie:page==="/minha-conta"?`ft_collaborator=${buyerToken}`:cookie}})).text();assert.ok(result.includes(`/documentos/${doc.id}`));assert.ok(!result.includes(doc.storageKey));assert.ok(result.includes("v2")||result.includes("versão 2"));assert.ok(!result.includes("Não foi possível carregar esta página"));}
    assert.ok((await(await fetch(base+`/admin/vendas?method=BOLETO`,{headers:{Cookie:cookie}})).text()).includes(`/admin/vendas/${id}`));
    assert.equal((await f.finance.receipts(id)).length,3);
  });
});
