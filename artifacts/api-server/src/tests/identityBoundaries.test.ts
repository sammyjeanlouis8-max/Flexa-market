import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validPrivateEndpoint } from "../lib/evidenceKeys";
import {
  deleteWasabiObject,
  getWasabiObject,
  getWasabiPresignedUrl,
  putWasabiObject,
} from "../lib/s3";
import {
  deleteMusicFile,
  getPublicUrl,
  getSignedStreamUrl,
  getStreamUrl,
} from "../lib/wasabi";

describe("private evidence namespace", () => {
  it("requires the exact regional HTTPS endpoint", () => {
    expect(
      validPrivateEndpoint("https://s3.us-east-1.wasabisys.com", "us-east-1"),
    ).toBe(true);
    for (const endpoint of [
      "http://s3.us-east-1.wasabisys.com",
      "https://s3.us-east-1.wasabisys.com.invalid",
      "https://s3.us-west-1.wasabisys.com",
      "https://example.invalid/",
      "https://user@s3.us-east-1.wasabisys.com",
    ])
      expect(validPrivateEndpoint(endpoint, "us-east-1")).toBe(false);
  });
  it.each([
    "kyc/file.jpg",
    "seller-idv/1/id/file.jpg",
    "beauty-idv/2/file.jpg",
    "restaurant-idv/3/file.jpg",
    "services-idv/4/file.jpg",
    "driver-docs/5/file.jpg",
    "uploads/../kyc/file.jpg",
    "kyc%252Ffile.jpg",
  ])("blocks generic media operations for %s", async (key) => {
    expect(() => getPublicUrl(key)).toThrow("Private evidence");
    for (const action of [
      getStreamUrl,
      getSignedStreamUrl,
      deleteMusicFile,
      getWasabiPresignedUrl,
      getWasabiObject,
      deleteWasabiObject,
    ])
      await expect(action(key)).rejects.toThrow("Private evidence");
    await expect(
      putWasabiObject(key, Buffer.alloc(1), "image/jpeg", 1),
    ).rejects.toThrow("Private evidence");
  });
});
describe("release restrictions", () => {
  it.each(["deploy", "eas-update-preview", "eas-update-production"])(
    "only allows explicit dispatch for %s",
    (name) => {
      const text = readFileSync(
        new URL(
          "../../../../.github/workflows/" + name + ".yml",
          import.meta.url,
        ),
        "utf8",
      );
      const triggers = text.split("\non:\n")[1].split(/\n[^\s#]/)[0];
      expect(triggers.match(/^ {2}[^ #].*:/gm)).toEqual([
        "  workflow_dispatch:",
      ]);
      expect(text).toContain("github.ref == 'refs/heads/main'");
      if (name === "deploy") {
        expect(text).toMatch(/dry_run:.*?default: true/s);
        expect(text).toContain("inputs.dry_run == false");
      }
      if (name === "eas-update-preview") {
        expect(text).toMatch(/publish_preview:.*?default: false/s);
        expect(text).toContain("inputs.publish_preview == true");
        expect(text).toContain("needs: quality");
      }
    },
  );
});

import { databaseTransport } from "../../../../lib/db/src/transport";

describe("shared PostgreSQL trust", () => {
  it("keeps local database support and requires authenticated TLS remotely", () => {
    expect(
      databaseTransport("postgres://user@127.0.0.1:5432/test?sslmode=disable")
        .ssl,
    ).toBe(false);
    expect(
      databaseTransport("postgresql://localhost/dev?sslmode=require", "").ssl,
    ).toEqual({ rejectUnauthorized: true });
    const transport = databaseTransport(
      "postgres://user:password@db.ondigitalocean.com/main?sslmode=require&application_name=identity",
      "first\\nsecond",
    );
    expect(transport.ssl).toEqual({
      rejectUnauthorized: true,
      ca: "first\nsecond",
    });
    expect(transport.connectionString).not.toContain("sslmode");
    expect(transport.connectionString).toContain("application_name=identity");
    expect(databaseTransport("postgres://remote.example/main", "").ssl).toEqual(
      { rejectUnauthorized: true },
    );
  });
  it.each([
    "sslmode=disable",
    "ssl=no-verify",
    "ssl=false",
    "sslmode=require&sslmode=disable",
    "sslrootcert=other",
    "host=localhost",
  ])("rejects connection string overrides %s", (option) => {
    expect(() =>
      databaseTransport("postgres://user@db.example/main?" + option),
    ).toThrow(/PostgreSQL/);
  });
  it("refuses a host override on local connections and redacts malformed URLs", () => {
    expect(() =>
      databaseTransport("postgres://127.0.0.1/local?host=remote.example"),
    ).toThrow(/PostgreSQL/);
    expect(() => databaseTransport("private-value")).toThrow(
      "Invalid PostgreSQL connection configuration",
    );
  });
});
