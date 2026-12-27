import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { EXCEPTIONS, FORBIDDEN, IGNORED_PATHS } from "../../scripts/forbidden-patterns.js";

const ROOT = new URL("../../", import.meta.url).pathname;
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  const rel = relative(ROOT, path).replaceAll("\\", "/");
  if (IGNORED_PATHS.some((re) => re.test(rel + (statSync(path).isDirectory() ? "/" : "")))) return [];
  return statSync(path).isDirectory() ? walk(path) : [rel];
});

describe("aucune donnée réelle dans le dépôt", () => {
  it("les motifs interdits (NAS, téléphone, courriel réel, clé secrète) n'apparaissent nulle part", () => {
    const hits = [];
    for (const rel of walk(ROOT)) {
      let text;
      try { text = readFileSync(join(ROOT, rel), "utf8"); } catch { continue; }
      for (const { name, re } of FORBIDDEN) {
        if (EXCEPTIONS.some((e) => (!e.name || e.name === name) && e.path.test(rel))) continue;
        const m = re.exec(text);
        if (m) hits.push(`${rel} : ${name} « ${m[0].slice(0, 40)} »`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("les motifs détectent bien un faux NAS, un faux téléphone, un faux courriel et une fausse clé", () => {
    const sample = { NAS: "046 454 286", téléphone: "(514) 555-3187", "courriel réel": "personne@entreprise.ca", "clé secrète": "skc_" + "A".repeat(40) };
    for (const { name, re } of FORBIDDEN) expect(re.test(sample[name]), name).toBe(true);
    expect(FORBIDDEN.find((f) => f.name === "courriel réel").re.test("4821@pointage.invalid")).toBe(false);
  });
});
