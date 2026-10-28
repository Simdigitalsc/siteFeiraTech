import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { SaleService } from "../src/lib/sale-service";
import { LocalDocumentStorage } from "../src/lib/document-storage";
import { PurchaseTermRenderer } from "../src/lib/term-pdf";
import { FinanceService, financeFilters } from "../src/lib/finance";
import { financeCsv, financePdf } from "../src/lib/finance-export";
import { DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";

test("financeiro: planos, baixas, reversões, indicadores, filtros e exportações", {timeout:120000}, async t=>{
  const pg=new PGlite();const root=new URL("../prisma/migrations/",import.meta.url);
  for(const entry of (await readdir(root,{withFileTypes:true})).filter(e=>e.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name)))await pg.exec(await readFile(new URL(`${entry.name}/migration.sql`,root),"utf8"));
  const port=await new Promise<number>(resolve=>{const probe=createServer();probe.listen(0,"127.0.0.1",()=>{const address=probe.address();if(address&&typeof address==="object")probe.close(()=>resolve(address.port));});});
  const socket=new PGLiteSocketServer({db:pg,port,host:"127.0.0.1"});await socket.start();
  const db=new PrismaClient({datasourceUrl:`postgresql://postgres:postgres@127.0.0.1:${port}/postgres?connection_limit=1&sslmode=disable`});
  const directory=await mkdtemp(path.join(tmpdir(),"feiratech-finance-")),storage=new LocalDocumentStorage(directory);
  t.after(async()=>{await db.$disconnect();await socket.stop();await pg.close();for(const key of await readdir(directory))await storage.remove(key);await rmdir(directory);});
  const admin=await db.admin.create({data:{name:"Admin financeiro fictício",email:"finance@example.test",passwordHash:"fixture"}});
  const authorize=async()=>({ownerId:admin.id});const finance=new FinanceService(db,authorize);const sales=new SaleService(db,storage,new PurchaseTermRenderer(),authorize);
  await db.settings.create({data:{id:"fair",welcomeMessage:"Teste",pickupInstructions:"Teste"}});
  const buyers=await Promise.all([1,2].map(i=>db.collaborator.create({data:{fullName:`Comprador fictício ${i}`,cpf:`0000000000${i}`,email:`buyer${i}@example.test`,department:"TI",phone:"00000000000",passwordHash:"fixture"}})));
  const people=await Promise.all([3,4].map(i=>db.authorizedPerson.create({data:{name:`Pessoa fictícia ${i}`,cpf:`0000000000${i}`,role:"TI"}})));
  const products=await Promise.all((["MONITOR","CELLPHONE","DESKTOP"] as const).map(category=>db.product.create({data:{name:`Produto ${category}`,category,brand:"Marca",model:"Modelo",description:"Teste",price:600}})));
  async function create(index:number,total:string,balance:string,count:number,value:string,date:string,buyer=0){
    const unit=await db.equipmentUnit.create({data:{productId:products[index].id,assetNumber:`TEST-${date}-${total}`,accessories:"Cabo",condition:"Bom",operatingCondition:"Operante",knownDefects:"Riscos"}});
    const request=await db.purchaseRequest.create({data:{collaboratorId:buyers[buyer].id,status:"APPROVED",items:{create:{productId:products[index].id,quantity:1,unitPriceSnapshot:total}}},include:{items:true}});
    const review=await sales.prepare({requestItemId:request.items[0].id,saleDate:date,representativeId:people[0].id,witnessId:people[1].id,units:[{equipmentUnitId:unit.id,payment:{totalValue:total,installmentBalance:balance,installmentCount:count,installmentValue:value,firstInstallmentDate:count?"2027-01-31":"",paymentMethod:count?"PAYROLL_DEDUCTION":"PIX"}}]});
    return (await sales.confirm(review.id))[0];
  }
  const cash=await create(0,"180","0",0,"0","2026-10-28");const residual=await create(1,"100","100",3,"33.33","2026-10-29");
  await create(2,"600","600",3,"200","2026-11-02",1);const entry=await create(1,"180","100",3,"33.33","2026-11-03");const free=await create(0,"0","0",0,"0","2026-11-04");
  const frozen=await db.saleSnapshot.findMany({orderBy:{id:"asc"}});const docs=await db.saleDocument.findMany({orderBy:{id:"asc"}});const units=await db.equipmentUnit.findMany({orderBy:{id:"asc"}});
  await t.test("concluir venda nunca marca pagamento; integral, residual, entrada e meses corretos",async()=>{
    const installments=await finance.receipts(residual.id);
    assert.deepEqual(installments.map(p=>p.amount.toFixed(2)),["33.33","33.33","33.34"]);
    assert.deepEqual(installments.map(p=>p.dueDate.toISOString().slice(0,10)),["2027-01-31","2027-02-28","2027-03-31"]);
    assert.ok(installments.every(p=>p.status==="PENDING"&&p.paidAt===null));
    assert.equal((await finance.receipts(cash.id)).length,1);assert.equal((await finance.receipts(entry.id))[0].amount.toFixed(2),"80.00");
    const report=await finance.report({});assert.deepEqual(report.totals,{sold:"1060.00",received:"0.00",pending:"1060.00",equipment:5,buyers:2,average:"212.00"});
    assert.ok(report.rows.every(r=>r.financial==="OPEN"));
  });
  const pay=async(id:string,action:"PAY"|"REVERSE"="PAY",reason="")=>{const p=await db.paymentInstallment.findUniqueOrThrow({where:{id}});return finance.changeReceipt({id,version:p.updatedAt.toISOString(),action,confirmed:true,reason});};
  await t.test("baixa confirmada, reversão com motivo, auditoria e concorrência/estado obsoleto",async()=>{
    const [p]=await finance.receipts(cash.id);
    await assert.rejects(finance.changeReceipt({id:p.id,version:p.updatedAt.toISOString(),action:"PAY",confirmed:false}));
    await pay(p.id);assert.ok((await db.paymentInstallment.findUniqueOrThrow({where:{id:p.id}})).paidAt);
    const data=await finance.report({});assert.equal(data.totals.received,"180.00");assert.equal(data.rows.find(r=>r.id===cash.id)!.financial,"PAID");
    await assert.rejects(pay(p.id,"REVERSE"),/motivo/);await pay(p.id,"REVERSE","Baixa registrada na parcela incorreta");
    assert.equal((await finance.report({})).totals.received,"0.00");
    const events=await db.paymentReceiptEvent.findMany({where:{installmentId:p.id}});assert.equal(events.length,2);assert.equal(events[1].adminId,admin.id);
    await assert.rejects(db.paymentReceiptEvent.delete({where:{id:events[0].id}}),/immutable/);
    const results=await Promise.allSettled([pay(p.id),pay(p.id)]);assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    const [first]=await finance.receipts(residual.id);await pay(first.id);
    assert.equal((await finance.report({})).rows.find(r=>r.id===residual.id)!.financial,"PARTIAL");
  });
  await t.test("filtros afetam linhas, totais, categoria, produto, forma e situação",async()=>{
    assert.equal((await finance.report({start:"2026-10-28",end:"2026-10-29"})).totals.sold,"280.00");
    assert.equal((await finance.report({category:"CELLPHONE"})).totals.sold,"280.00");
    assert.equal((await finance.report({product:products[2].id})).totals.sold,"600.00");
    assert.equal((await finance.report({method:"PAYROLL_DEDUCTION"})).totals.sold,"880.00");
    assert.equal((await finance.report({financial:"PAID"})).rows.length,1);assert.equal((await finance.report({financial:"PARTIAL"})).rows.length,1);assert.equal((await finance.report({financial:"OPEN"})).rows.length,3);
    assert.equal((await finance.report({category:"MONITOR",method:"PAYROLL_DEDUCTION"})).rows.length,0);
    assert.throws(()=>financeFilters({start:"2026-11-01",end:"2026-01-01"}));assert.throws(()=>financeFilters({start:"2026-02-30"}));
    await db.product.update({where:{id:products[1].id},data:{category:"MONITOR",name:"Nome novo"}});
    assert.equal((await finance.report({category:"CELLPHONE"})).totals.sold,"280.00");
  });
  await t.test("agrupamentos por categoria/mês usam paidAt e vencimento, sem alterar fontes históricas",async()=>{
    const report=await finance.report({});assert.equal(report.totals.received,"213.33");assert.equal(report.totals.pending,"846.67");
    assert.equal(report.categories.find(p=>p.label==="CELLPHONE")!.quantity,2);assert.equal(report.forecast.find(p=>p.label==="2027-02")!.value,"266.66");assert.equal(report.receipts[0].value,"213.33");
    const [zero]=await finance.receipts(free.id);
    await db.$transaction(async tx=>{await tx.$queryRaw`SELECT set_config('app.receipt_admin', ${admin.id}, true)`;await tx.paymentInstallment.update({where:{id:zero.id},data:{status:"PAID",paidAt:new Date("2025-12-31T23:59:00Z")}});});
    assert.ok((await finance.report({})).receipts.some(p=>p.label==="2025-12"));
    assert.deepEqual(await db.saleSnapshot.findMany({orderBy:{id:"asc"}}),frozen);assert.deepEqual(await db.saleDocument.findMany({orderBy:{id:"asc"}}),docs);assert.deepEqual(await db.equipmentUnit.findMany({orderBy:{id:"asc"}}),units);
    await assert.rejects(db.paymentInstallment.update({where:{id:zero.id},data:{amount:10}}),/immutable/);
  });
  await t.test("CSV protege fórmulas e PDF tem indicadores, totais e detalhamento paginado",async()=>{
    const report=await finance.report({});const csv=financeCsv(report);assert.ok(csv.startsWith("\uFEFF"));assert.ok(csv.includes(cash.number.toString().padStart(6,"0")));assert.ok(csv.includes("Valor recebido"));
    const injected=financeCsv({...report,rows:[{...report.rows[0],collaborator:' =HYPERLINK("x")',product:'@SUM(A1)'}]});assert.ok(injected.includes('"\' =HYPERLINK'));assert.ok(injected.includes('"\'@SUM'));
    Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});const{getDocument}=await import("pdfjs-dist/legacy/build/pdf.mjs");
    const bytes=await financePdf({...report,rows:Array.from({length:45},(_,i)=>({...report.rows[i%report.rows.length],code:`FTV-${i+100}`}))});
    assert.equal(bytes.subarray(0,5).toString(),"%PDF-");const task=getDocument({data:new Uint8Array(bytes)}),pdf=await task.promise;
    try{assert.ok(pdf.numPages>=4);let text="";for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const content=await page.getTextContent();text+=content.items.map(p=>"str"in p?p.str:"").join(" ");}for(const label of["Resumo executivo","Valor vendido","Valor recebido","Valor a receber","Detalhamento das vendas","FTV-144"])assert.ok(text.includes(label),label);}finally{await task.destroy();}
  });
  await t.test("somente admin ativo pode consultar/alterar; auditoria não pode ser contornada",async()=>{
    const denied=new FinanceService(db,async()=>{throw new Error("Acesso negado");});await assert.rejects(denied.report({}),/Acesso negado/);await assert.rejects(denied.receipts(cash.id),/Acesso negado/);await assert.rejects(denied.changeReceipt({}),/Acesso negado/);
    const p=(await finance.receipts(entry.id))[0];await assert.rejects(db.paymentInstallment.update({where:{id:p.id},data:{status:"PAID",paidAt:new Date()}}),/active admin/);
    await db.admin.update({where:{id:admin.id},data:{active:false}});await assert.rejects(pay(p.id),/inativo/);
  });
});
