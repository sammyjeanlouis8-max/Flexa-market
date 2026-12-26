import { afterEach, expect, it, vi } from "vitest";
import { generateToken, isSessionRevoked, verifyToken } from "../lib/auth";
import { getOnlineUserCount, optionalAuth, requireAuth } from "../middlewares/auth";
afterEach(()=>vi.useRealTimers());
it("fresh login in the same second as full-millisecond revocation is usable, older token stays revoked",async()=>{
 vi.useFakeTimers();
 vi.setSystemTime(new Date("2026-12-25T11:00:00.100Z"));const old=generateToken(123);
 const cutoff=new Date("2026-12-25T11:00:00.400Z");
 vi.setSystemTime(new Date("2026-12-25T11:00:00.700Z"));const fresh=generateToken(123);
 const user={id:123,isBanned:false,tokenInvalidatedAt:cutoff};
 const oldRes={status:vi.fn().mockReturnThis(),json:vi.fn()};
 const newRes={status:vi.fn().mockReturnThis(),json:vi.fn()};
 const oldNext=vi.fn(),newNext=vi.fn();
 await requireAuth({headers:{authorization:"Bearer "+old},user,userId:123} as any,oldRes as any,oldNext);
 expect(oldRes.status).toHaveBeenCalledWith(401);
 await requireAuth({headers:{authorization:"Bearer "+fresh},user,userId:123} as any,newRes as any,newNext);
 expect(newNext).toHaveBeenCalledOnce();
});

it("fails closed at the same millisecond and accepts an explicit replacement session", () => {
  vi.useFakeTimers();
  const cutoff = new Date("2026-12-25T11:00:00.400Z");
  vi.setSystemTime(cutoff);
  const old = verifyToken(generateToken(123))!;
  const fresh = verifyToken(generateToken(123, cutoff))!;
  expect(isSessionRevoked(old, cutoff)).toBe(true);
  expect(isSessionRevoked(fresh, cutoff)).toBe(false);
  expect(isSessionRevoked({userId:123,iat: Math.floor(+cutoff / 1000)}, cutoff)).toBe(true);
  expect(isSessionRevoked({userId:123,iat: Math.floor(+cutoff / 1000) + 1}, cutoff)).toBe(false);
});

it("optional authentication applies the same precise cutoff", async () => {
  vi.useFakeTimers();
  const userId = 912345;
  vi.setSystemTime(new Date("2026-12-25T11:00:00.100Z"));
  const old = generateToken(userId);
  const cutoff = new Date("2026-12-25T11:00:00.200Z");
  vi.setSystemTime(new Date("2026-12-25T11:00:00.400Z"));
  const fresh = generateToken(userId);
  const user = {id:userId,isBanned:false,tokenInvalidatedAt:cutoff};
  // With a request-local cached identity, only a valid token marks presence.
  const initialCount = getOnlineUserCount();
  const next=vi.fn();
  await optionalAuth({headers:{authorization:"Bearer "+old},user,userId} as any,{} as any,next);
  expect(getOnlineUserCount()).toBe(initialCount);
  await optionalAuth({headers:{authorization:"Bearer "+fresh},user,userId} as any,{} as any,next);
  expect(getOnlineUserCount()).toBe(initialCount+1);
  expect(next).toHaveBeenCalledTimes(2);
});
