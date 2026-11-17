import "server-only";
import { db } from "./db";
import { getSession, requireAdmin } from "./auth";
import { SaleService } from "./sale-service";
import { SaleQueries, PrivateDocuments } from "./sale-queries";
import { LocalDocumentStorage } from "./document-storage";
import { PurchaseTermRenderer } from "./term-pdf";
import { OrderSaleService } from "./order-sale-service";
import { TermRevisionService } from "./term-revision-service";

const storage = new LocalDocumentStorage();
export const saleService = new SaleService(db, storage, new PurchaseTermRenderer(), requireAdmin);
export const orderSaleService = new OrderSaleService(db, storage, new PurchaseTermRenderer(), requireAdmin);
export const termRevisionService = new TermRevisionService(db, storage, new PurchaseTermRenderer(), requireAdmin);
export const saleQueries = new SaleQueries(db, requireAdmin);
export const privateDocuments = new PrivateDocuments(db, storage, async () => {
  const admin = await getSession("ADMIN"); if (admin) return { role: "ADMIN", ownerId: admin.ownerId };
  const collaborator = await getSession("COLLABORATOR"); return collaborator ? { role: "COLLABORATOR", ownerId: collaborator.ownerId } : null;
});
