import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "../../..");

export function readText(rel) {
  const abs = path.join(REPO_ROOT, rel);
  if (!existsSync(abs)) return null;
  return readFileSync(abs, "utf8");
}

export function exists(rel) {
  return existsSync(path.join(REPO_ROOT, rel));
}

/** Walk files under relDir; skip node_modules, dist, .git, large binaries. */
export function walkFiles(relDir, { extensions = null, maxFiles = 8000 } = {}) {
  const root = path.join(REPO_ROOT, relDir);
  if (!existsSync(root)) return [];
  const out = [];
  const skip = new Set(["node_modules", "dist", ".git", "coverage", ".expo", "android", "ios"]);
  function walk(dir) {
    if (out.length >= maxFiles) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (skip.has(ent.name)) continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(abs);
        continue;
      }
      if (!ent.isFile()) continue;
      if (extensions) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!extensions.has(ext)) continue;
      }
      out.push(path.relative(REPO_ROOT, abs).split(path.sep).join("/"));
      if (out.length >= maxFiles) return;
    }
  }
  walk(root);
  return out;
}

export function fileSize(rel) {
  try {
    return statSync(path.join(REPO_ROOT, rel)).size;
  } catch {
    return 0;
  }
}
