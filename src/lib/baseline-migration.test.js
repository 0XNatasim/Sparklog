import { readFileSync } from "node:fs";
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

  it("active les extensions que les migrations suivantes utilisent (cron.*, net.*)", () => {
    expect(sql).toMatch(/^create extension if not exists pg_cron /m);
    expect(sql).toMatch(/^create extension if not exists pg_net /m);
  });
});
