import "server-only";
import { AdminService } from "./admin-service";
import { db } from "./db";
import { requireAdmin } from "./auth";
import { LocalImageStorage } from "./image-storage";

export const imageStorage = new LocalImageStorage();
export const adminService = new AdminService(db, imageStorage, requireAdmin);
