import "server-only";
import { db } from "./db";
import { requireCollaborator } from "./auth";
import { PurchaseService } from "./purchase-service";

export const purchaseService = new PurchaseService(db, () => requireCollaborator());
