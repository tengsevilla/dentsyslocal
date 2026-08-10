/**
 * Clinic details for printed paperwork.
 *
 * Frontend constants on purpose — there is no clinic-settings table and adding
 * one for three strings would mean a schema change, a migration and an admin
 * screen for something that changes roughly never. Edit here and rebuild.
 */
export const CLINIC = {
  name: "Dentsys Dental Clinic",
  addressLines: ["Roxas City, Capiz", "Philippines"],
  phone: "",
} as const;
