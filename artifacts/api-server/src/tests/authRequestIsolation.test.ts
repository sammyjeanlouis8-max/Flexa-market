import { afterEach, expect, it, vi } from "vitest";
import { db } from "@workspace/db";
import { loadAuthUser } from "../middlewares/auth";

afterEach(() => { vi.restoreAllMocks(); });

it("reads updated access on the next request for the same identity", async () => {
  const where = vi.fn()
    .mockResolvedValueOnce([{ id: 71, isBanned: false, isAdmin: true }])
    .mockResolvedValueOnce([{ id: 71, isBanned: true, isAdmin: false }]);
  vi.spyOn(db, "select").mockReturnValue({
    from: () => ({ where }),
  } as unknown as ReturnType<typeof db.select>);
  expect(await loadAuthUser(71)).toMatchObject({ isBanned: false, isAdmin: true });
  expect(await loadAuthUser(71)).toMatchObject({ isBanned: true, isAdmin: false });
});
