import { z } from "zod";

export const partnerSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome."),
  specialty: z.string().trim().nullable().optional(),
  cro: z.string().trim().nullable().optional(),
  default_clinic_pct: z.number().min(0).max(100),
  active: z.boolean().optional(),
});
