import { expect, it, vi } from "vitest";
import { requireSuperAdmin } from "../middlewares/auth";
import beauty from "../routes/beauty";
import reviews from "../routes/modulePublicationReviews";

for (const [router, path] of [
  [beauty, "/beauty/admin/services"],
  [reviews, "/admin/module-reviews/:module/items"],
] as const) {
  for (const action of ["reject-all", "delete-all"]) {
    const route = path + "/" + action;
    it(route + " requires Super Admin and refuses unrestricted or unjustified operations", async () => {
      const stack = router.stack.find(layer => layer.route?.path === route)!.route!.stack;
      expect(stack.slice(0,-1).some(layer => layer.handle === requireSuperAdmin)).toBe(true);
      const scope = action === "reject-all" ? "under_review" : "rejected";
      for (const body of [{reason:"test"}, {scope:"all", reason:"test"}, {scope:"approved", reason:"test"}, {scope, reason:"  "}]) {
        const res = {status:vi.fn().mockReturnThis(), json:vi.fn()};
        await (stack.at(-1)!.handle as any)({params:{module:"wholesale"},body},res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({error:expect.stringContaining(scope)});
      }
    });
  }
}
