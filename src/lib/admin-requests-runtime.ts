import "server-only";
import { db } from "./db";
import { requireAdmin } from "./auth";
import { AdminRequestsService } from "./admin-requests";
export const adminRequests = new AdminRequestsService(db, requireAdmin);
