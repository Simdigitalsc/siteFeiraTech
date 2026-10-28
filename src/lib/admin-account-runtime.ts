import "server-only";
import { db } from "./db";
import { requireAdmin } from "./auth";
import { AdminAccountService } from "./admin-account-service";
export const adminAccounts = new AdminAccountService(db, requireAdmin);
