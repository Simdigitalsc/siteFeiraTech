CREATE TYPE "AdminAuditAction" AS ENUM ('CREATE', 'UPDATE', 'ACTIVATE', 'DEACTIVATE', 'RESET_PASSWORD', 'CHANGE_PASSWORD');
ALTER TABLE "Admin" ADD COLUMN "credentialVersion" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "AdminAuditEvent" (
    "id" TEXT NOT NULL,
    "actorAdminId" TEXT NOT NULL,
    "targetAdminId" TEXT NOT NULL,
    "action" "AdminAuditAction" NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminAuditEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AdminAuditEvent_actorAdminId_fkey" FOREIGN KEY ("actorAdminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AdminAuditEvent_targetAdminId_fkey" FOREIGN KEY ("targetAdminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AdminAuditEvent_targetAdminId_createdAt_idx" ON "AdminAuditEvent"("targetAdminId", "createdAt");
CREATE INDEX "AdminAuditEvent_actorAdminId_createdAt_idx" ON "AdminAuditEvent"("actorAdminId", "createdAt");
CREATE FUNCTION protect_admin_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Admin audit events are append-only';
END;
$$;
CREATE TRIGGER admin_audit_append_only BEFORE UPDATE OR DELETE ON "AdminAuditEvent"
FOR EACH ROW EXECUTE FUNCTION protect_admin_audit();
CREATE TRIGGER admin_audit_no_truncate BEFORE TRUNCATE ON "AdminAuditEvent"
FOR EACH STATEMENT EXECUTE FUNCTION protect_admin_audit();
