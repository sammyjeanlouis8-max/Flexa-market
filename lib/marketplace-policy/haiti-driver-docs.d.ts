declare module "*haiti-driver-docs.mjs" {
  export function findMissingDriverDocs(
    application: Record<string, unknown>,
    vehicleType?: string | null,
  ): string[];
  export function isUncertainDriverPhotoAssignment(
    application: Record<string, unknown>,
  ): boolean;
}

declare module "../../../../lib/marketplace-policy/haiti-driver-docs.mjs" {
  export function findMissingDriverDocs(
    application: Record<string, unknown>,
    vehicleType?: string | null,
  ): string[];
  export function isUncertainDriverPhotoAssignment(
    application: Record<string, unknown>,
  ): boolean;
}
