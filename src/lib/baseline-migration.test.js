import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Une base neuve (« Supabase Preview ») rejoue 0000 en premier. Postgres vérifie le corps d'une fonction `language sql`
// à sa création : la table qu'elle lit doit déjà exister.
const sql = readFileSync("supabase/migrations/0000_baseline_schema.sql", "utf8");

describe("0000_baseline_schema.sql", () => {
  it("crée les tables avant les fonctions, et les fonctions avant les déclencheurs et les règles d'accès", () => {
    const lastTable = sql.lastIndexOf("create table if not exists public.");
    const firstFunction = sql.indexOf("create or replace function public.");
    const lastFunction = sql.lastIndexOf("create or replace function public.");
    expect(lastTable).toBeGreaterThan(-1);
    expect(firstFunction).toBeGreaterThan(lastTable);
    expect(sql.search(/^create (or replace )?trigger /m)).toBeGreaterThan(lastFunction);
    expect(sql.search(/^create policy /m)).toBeGreaterThan(lastFunction);
  });

  it("crée les extensions avant leur première utilisation (cron.*, net.*)", () => {
    const dir = "supabase/migrations";
    const all = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
      .map((f) => readFileSync(`${dir}/${f}`, "utf8")).join("\n");
    for (const [extension, use] of [["pg_cron", /\bcron\.(job|schedule|unschedule)\b/], ["pg_net", /\bnet\.http_post\b/]]) {
      const created = all.indexOf(`create extension if not exists ${extension} `);
      expect(created).toBeGreaterThan(-1);
      expect(all.search(use)).toBeGreaterThan(created);
    }
  });
});
