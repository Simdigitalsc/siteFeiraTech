import "dotenv/config";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { FinanceService } from "../src/lib/finance";
async function main(){
  if(process.env.NODE_ENV==="production")throw new Error("Validação de homologação bloqueada em produção.");
  const db=new PrismaClient();
  try{
    const admin=await db.admin.findFirstOrThrow({where:{active:true},select:{id:true}});
    const service=new FinanceService(db,async()=>({ownerId:admin.id}));const before=await service.report({});const audits=await db.paymentReceiptEvent.count();
    const rollback=new Error("rollback intencional da validação financeira");
    try{await db.$transaction(async tx=>{
      const pending=await tx.paymentInstallment.findFirst({where:{status:"PENDING",sale:{status:"COMPLETED"}},orderBy:{id:"asc"}});
      if(!pending)throw new Error("Não há parcela pendente para este teste reversível.");
      await tx.$queryRaw`SELECT "id" FROM "PaymentInstallment" WHERE "id" = ${pending.id} FOR UPDATE`;
      const current=await tx.paymentInstallment.findUniqueOrThrow({where:{id:pending.id}});assert.equal(current.status,"PENDING");
      await tx.$queryRaw`SELECT set_config('app.receipt_admin', ${admin.id}, true)`;
      const paid=await tx.paymentInstallment.update({where:{id:pending.id},data:{status:"PAID",paidAt:new Date()}});assert.ok(paid.paidAt);assert.equal(await tx.paymentReceiptEvent.count(),audits+1);
      await tx.$queryRaw`SELECT set_config('app.receipt_reason', 'Validação reversível, sem baixa financeira permanente', true)`;
      const reversed=await tx.paymentInstallment.update({where:{id:pending.id},data:{status:"PENDING",paidAt:null}});assert.equal(reversed.paidAt,null);assert.equal(await tx.paymentReceiptEvent.count(),audits+2);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
      await tx.$executeRawUnsafe("SAVEPOINT audit_check");await assert.rejects(tx.paymentReceiptEvent.deleteMany({where:{installmentId:pending.id}}),/immutable/);await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT audit_check");
      throw rollback;
    });}catch(error){if(error!==rollback)throw error;}
    const after=await service.report({});assert.deepEqual(after.totals,before.totals);assert.equal(await db.paymentReceiptEvent.count(),audits);
    console.info("PostgreSQL real: recebimento, reversão, auditoria append-only e integridade aprovados. Transação revertida; indicadores e histórico preservados.");
  }finally{await db.$disconnect();}
}
void main().catch((error:unknown)=>{console.error(error instanceof Error?error.message:"Falha na validação financeira");process.exitCode=1;});
