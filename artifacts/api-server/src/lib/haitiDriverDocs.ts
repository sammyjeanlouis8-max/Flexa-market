// Policy helpers ship as plain .mjs — typed via assertion at this boundary.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error — no declaration file for marketplace-policy .mjs
import * as raw from "../../../../lib/marketplace-policy/haiti-driver-docs.mjs";

export type MissingDriverDoc = { code: string; field: string; label: string };

type HaitiDriverDocsModule = {
  findMissingDriverDocs(
    application: Record<string, unknown>,
    vehicleType?: string | null,
    lang?: string,
  ): MissingDriverDoc[];
  isUncertainDriverPhotoAssignment(application: Record<string, unknown>): boolean;
};

const mod = raw as HaitiDriverDocsModule;

export const findMissingDriverDocs = mod.findMissingDriverDocs;
export const isUncertainDriverPhotoAssignment = mod.isUncertainDriverPhotoAssignment;