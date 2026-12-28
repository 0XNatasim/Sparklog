import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "./version";

// Every version gets its entry at the top of CHANGELOG.md (CLAUDE.md « Docs rule »): a PR that bumps
// APP_VERSION without its changelog entry fails here. README.md, NOOB.md and CLAUDE.md describe the app,
// the owner's to-do and the project rules: they no longer collect per-version entries, and their size is
// capped so they do not grow back into a history (V2.4.439).
const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8");

// Bytes, with room to grow; raise a cap only when the file really describes more, never for history.
const SIZE_CAPS = { "README.md": 40_000, "NOOB.md": 60_000, "CLAUDE.md": 40_000 };

describe("documentation kept in step with the app version", () => {
  it(`CHANGELOG.md starts with the V${APP_VERSION} entry`, () => {
    const first = read("CHANGELOG.md").match(/^## (V\S+)/m);
    expect(first?.[1]).toBe(`V${APP_VERSION}`);
  });

  it("the V… entry explains the change in plain French and technically", () => {
    const text = read("CHANGELOG.md");
    const start = text.indexOf(`## V${APP_VERSION}`);
    const next = text.indexOf("\n## ", start + 1);
    const entry = text.slice(start, next === -1 ? undefined : next);
    expect(entry).toContain("**En clair.**");
    expect(entry).toContain("**Technique.**");
  });

  for (const [name, cap] of Object.entries(SIZE_CAPS)) {
    it(`${name} stays under ${cap / 1000} kB (history goes to CHANGELOG.md)`, () => {
      expect(Buffer.byteLength(read(name), "utf8")).toBeLessThan(cap);
    });
  }

  for (const name of ["instruction.md", "instruction-employes.md"]) {
    it(`${name}: every menu link opens a section, and every section is in the menu`, () => {
      const text = read(name);
      const ids = [...text.matchAll(/<a id="([^"]+)"><\/a>/g)].map((m) => m[1]);
      const links = new Set([...text.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]));
      expect(ids.length).toBeGreaterThan(1);
      expect(new Set(ids).size).toBe(ids.length);
      expect([...links].filter((link) => !ids.includes(link))).toEqual([]);
      expect(ids.filter((id) => !links.has(id))).toEqual([]);
    });
  }

  it("states the rule where the next change will read it", () => {
    expect(read("CLAUDE.md")).toContain("**Docs rule:**");
    expect(read("CLAUDE.md")).toContain("CHANGELOG.md");
  });
});
