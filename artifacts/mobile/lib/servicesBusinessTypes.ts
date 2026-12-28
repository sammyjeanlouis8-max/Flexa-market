/**
 * Canonical Flexa Services business types (not Séduire Beauty).
 * Keep in sync with api-server SERVICES_BUSINESS_TYPES.
 */

export const SERVICES_BUSINESS_TYPES = [
  "service_company",
  "independent_professional",
  "mobile_service_provider",
  "repair_maintenance_shop",
  "digital_agency",
  "freelancer",
] as const;

export type ServicesBusinessTypeId = (typeof SERVICES_BUSINESS_TYPES)[number];

export const SERVICES_BUSINESS_TYPE_DEFS: Array<{
  id: ServicesBusinessTypeId;
  labelKey: string;
  icon: "briefcase" | "user" | "truck" | "tool" | "monitor" | "edit-3";
}> = [
  { id: "service_company", labelKey: "services_typeServiceCompany", icon: "briefcase" },
  { id: "independent_professional", labelKey: "services_typeIndependentProfessional", icon: "user" },
  { id: "mobile_service_provider", labelKey: "services_typeMobileServiceProvider", icon: "truck" },
  { id: "repair_maintenance_shop", labelKey: "services_typeRepairMaintenanceShop", icon: "tool" },
  { id: "digital_agency", labelKey: "services_typeDigitalAgency", icon: "monitor" },
  { id: "freelancer", labelKey: "services_typeFreelancer", icon: "edit-3" },
];

/** Delivery methods — separate from business type. */
export const SERVICES_DELIVERY_METHODS = [
  "at_business",
  "at_customer",
  "remote",
  "multiple",
] as const;

export type ServicesDeliveryMethod = (typeof SERVICES_DELIVERY_METHODS)[number];

export const SERVICES_DELIVERY_METHOD_DEFS: Array<{
  id: ServicesDeliveryMethod;
  labelKey: string;
}> = [
  { id: "at_business", labelKey: "services_deliveryAtBusiness" },
  { id: "at_customer", labelKey: "services_deliveryAtCustomer" },
  { id: "remote", labelKey: "services_deliveryRemote" },
  { id: "multiple", labelKey: "services_deliveryMultiple" },
];

/** Beauty-only types that must never be accepted by Flexa Services. */
export const SERVICES_FORBIDDEN_BEAUTY_TYPES = new Set([
  "barbershop",
  "independent_barber",
  "mobile_barber",
  "services_studio",
  "beauty_studio",
  "independent_beauty",
  "mobile_beauty",
  "mobile-beauty",
]);

export function isForbiddenBeautyBusinessType(raw: string | null | undefined): boolean {
  const v = String(raw || "").toLowerCase().replace(/[\s-]+/g, "_");
  return SERVICES_FORBIDDEN_BEAUTY_TYPES.has(v);
}
