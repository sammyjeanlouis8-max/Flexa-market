import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import express from "express";
import { describe, expect, it } from "vitest";
import { serveAndroidAssetLinks } from "../lib/androidAssetLinks";

const marketplace = resolve(__dirname, "../../../marketplace");
const publicDir = resolve(marketplace, "public");
const payload = JSON.parse(readFileSync(resolve(publicDir, ".well-known/assetlinks.json"),"utf8"));

describe("Android App Links verification contract", () => {
  it("uses the app package and exact certificate fingerprints provided by Play Console for build 95", () => {
    expect(payload).toEqual([{
      relation:["delegate_permission/common.handle_all_urls"],
      target:{
        namespace:"android_app", package_name:"com.flexamarket.app",
        sha256_cert_fingerprints:[
          "75:53:F5:D1:22:68:B3:BB:5C:BE:A2:D6:18:59:60:A2:B2:05:82:26:FF:54:BC:C3:1D:37:3B:4A:F3:FA:24:1D",
          "6B:2D:E9:56:A8:E0:1A:B1:7E:79:69:84:8E:32:75:DE:09:00:2C:36:EC:DA:A7:B7:EC:B0:E8:69:AA:17:E7:1D",
          "D0:4E:D5:63:FC:47:AF:3C:74:9C:6A:14:63:9D:92:C3:16:B7:E9:2A:6B:4C:B3:91:21:33:3D:97:5F:F2:35:67"
        ]
      }
    }]);
  });
  it("configures nginx's exact URL to serve JSON or 404, not the SPA", () => {
    const nginx = readFileSync(resolve(marketplace,"nginx.seo.conf"),"utf8");
    expect(nginx).toMatch(/location = \/\.well-known\/assetlinks\.json\s*\{\s*types\s*\{\s*\}\s*default_type application\/json;[\s\S]*?try_files \$uri =404;/);
    expect(readFileSync(resolve(__dirname,"../app.ts"),"utf8"))
      .toContain('app.get("/.well-known/assetlinks.json", serveAndroidAssetLinks(publicDir))');
  });
  it.each([["flexamarket.com",publicDir,200],["www.flexamarket.com",publicDir,200],["flexamarket.com",resolve(publicDir,"not-present"),404]] as const)(
    "serves %s with status %s via loopback HTTP, no redirect or SPA fallback",async(host,dir,status)=>{
      const app=express();
      app.get("/.well-known/assetlinks.json",serveAndroidAssetLinks(dir));
      app.get("/{*rest}",(_req,res)=>res.type("html").send("<html>SPA</html>"));
      const server=app.listen(0,"127.0.0.1");await once(server,"listening");
      try{
        const addr=server.address();if(!addr||typeof addr==="string") throw new Error("No QA listener");
        const response=await fetch("http://127.0.0.1:"+addr.port+"/.well-known/assetlinks.json",{
          headers:{Host:host},redirect:"manual"
        });
        expect(response.status).toBe(status);
        expect(response.headers.get("content-type")).toMatch(/^application\/json/);
        expect(response.headers.get("location")).toBeNull();
        expect(await response.json()).toEqual(status===200?payload:{error:"Android association file unavailable"});
      } finally{ await new Promise<void>(resolve=>server.close(()=>resolve()));}
    }
  );
});
