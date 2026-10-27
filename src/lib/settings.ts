import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { companyDefaults } from "@/lib/settings-defaults";

// Seleção pública explícita: não expor documento da empresa ou dados internos.
export const getPublicCompany = cache(async () => {
  try {
    return await db.settings.findUnique({
      where: { id: "fair" },
      select: { companyName: true, companyCity: true, companyState: true },
    }) ?? companyDefaults;
  } catch {
    return companyDefaults;
  }
});
