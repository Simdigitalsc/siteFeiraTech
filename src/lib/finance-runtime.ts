import "server-only";
import { db } from "./db";
import { requireAdmin } from "./auth";
import { FinanceService } from "./finance";
export const financeService = new FinanceService(db, requireAdmin);
