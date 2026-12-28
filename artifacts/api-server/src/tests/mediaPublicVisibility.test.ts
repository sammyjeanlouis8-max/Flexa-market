import { beforeAll, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://user:pass@localhost:5432/flexa_test";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret-for-media-visibility";

vi.mock("../middlewares/auth", () => ({
  hasRole: () => false,
  requireAuth: (_req: any, _res: any, next: any) => next(),
  requireModerator: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(async () => []) })) })) })),
    insert: vi.fn(() => ({ values: vi.fn(() => ({ returning: vi.fn(async () => []) })) })),
    update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn(() => ({ returning: vi.fn(async () => []) })) })) })),
  },
  mediaReviewsTable: {},
  notificationsTable: {},
  usersTable: {},
}));

vi.mock("../lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock("../lib/mediaModeration", () => ({
  blurEvidenceApprox: vi.fn(),
  formatTimestamp: vi.fn(),
  moderateMediaFromUrl: vi.fn(),
  storeEvidenceImage: vi.fn(),
}));

describe("isMediaStatusPubliclyAllowed", () => {
  let isMediaStatusPubliclyAllowed: typeof import("../lib/mediaReviewService").isMediaStatusPubliclyAllowed;

  beforeAll(async () => {
    ({ isMediaStatusPubliclyAllowed } = await import("../lib/mediaReviewService"));
  });

  it("fails open for in-flight and approved statuses", () => {
    expect(isMediaStatusPubliclyAllowed(undefined)).toBe(true);
    expect(isMediaStatusPubliclyAllowed(null)).toBe(true);
    expect(isMediaStatusPubliclyAllowed("")).toBe(true);
    expect(isMediaStatusPubliclyAllowed("pending")).toBe(true);
    expect(isMediaStatusPubliclyAllowed("analyzing")).toBe(true);
    expect(isMediaStatusPubliclyAllowed("verifying")).toBe(true);
    expect(isMediaStatusPubliclyAllowed("approved")).toBe(true);
    expect(isMediaStatusPubliclyAllowed("APPROVED")).toBe(true);
  });

  it("hides only explicitly rejected media", () => {
    expect(isMediaStatusPubliclyAllowed("rejected")).toBe(false);
    expect(isMediaStatusPubliclyAllowed("REJECTED")).toBe(false);
  });
});
