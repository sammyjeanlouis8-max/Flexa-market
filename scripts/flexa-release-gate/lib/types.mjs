/**
 * Flexa Release Gate — shared types (plain JS for Node without build step).
 * @typedef {"PASS"|"FAIL"|"MANUAL_REVIEW"} GateStatus
 * @typedef {"critical"|"high"|"medium"|"low"|"info"} Severity
 *
 * @typedef {object} GateFinding
 * @property {string} id
 * @property {string} title
 * @property {GateStatus} status
 * @property {Severity} severity
 * @property {string} category
 * @property {string} evidence
 * @property {string[]} [files]
 * @property {string} [remediation]
 * @property {boolean} [blocksRelease] — default: FAIL always blocks; MANUAL_REVIEW blocks unless approved
 * @property {boolean} [manualApproved] — set via RELEASE_GATE_APPROVALS env (comma ids)
 */

export const STATUSES = Object.freeze(["PASS", "FAIL", "MANUAL_REVIEW"]);

/**
 * @param {GateFinding} f
 * @param {Set<string>} approvals
 */
export function findingBlocksRelease(f, approvals) {
  if (f.status === "FAIL") return f.blocksRelease !== false;
  if (f.status === "MANUAL_REVIEW") {
    if (f.blocksRelease === false) return false;
    if (approvals.has(f.id)) return false;
    // Only critical/high manual items block by default
    return f.severity === "critical" || f.severity === "high" || f.blocksRelease === true;
  }
  return false;
}
