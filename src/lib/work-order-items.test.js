import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installedTotals, itemCode, parseWorkOrderItems } from "./work-order-items";

// Text as OCR reads the « Items » tab (names wrap on two lines).
const SCREEN = [
  "New Réservation",
  "Général Items Notes / Signature De",
  "Terminé",
  "Produits",
  "> 1/1 Passerelle Hilo",
  "> 7/7 Thermostat plinthe et",
  "convecteur 4000W",
  "> 1/1 Thermostat plancher",
  "chauffant 3600W",
  "> 1/1 Contrôleur chauffe-eau",
  "Hilo",
  "> 1/1 Sonde pour CEE",
].join("\n");

describe("parseWorkOrderItems", () => {
  it("reads every product bar of the Items tab", () => {
    const items = parseWorkOrderItems(SCREEN);
    expect(items.map((i) => [i.code, i.done, i.planned])).toEqual([
      ["EQ000017", 1, 1],
      ["EQ000016", 7, 7],
      ["EQ000040", 1, 1],
      ["EQ000026", 1, 1],
      ["EQ000031", 1, 1],
    ]);
    expect(items[1].shownName).toBe("Thermostat plinthe et convecteur 4000W");
  });

  it("reads a fraction on its own line, before the name", () => {
    const items = parseWorkOrderItems("7 / 7\nThermostat plinthe et\nconvecteur 4000W\n0/2\nPasserelle Hilo");
    expect(items.map((i) => [i.code, i.done, i.planned])).toEqual([["EQ000016", 7, 7], ["EQ000017", 0, 2]]);
  });

  it("keeps an unknown name without a code, never guessed", () => {
    const [item] = parseWorkOrderItems("2/3 Produit inconnu XYZ");
    expect(item).toMatchObject({ code: null, done: 2, planned: 3, name: "Produit inconnu XYZ" });
  });

  it("ignores dates and counters that are not « fait/prévu »", () => {
    expect(parseWorkOrderItems("15/10/2026 Statut")).toEqual([]);
    expect(parseWorkOrderItems("9/2 Passerelle Hilo")).toEqual([]);
  });

  it("matches names regardless of accents and case", () => {
    expect(itemCode("CONTROLEUR CHAUFFE-EAU HILO")).toBe("EQ000026");
  });
});

describe("installedTotals", () => {
  it("adds the installed quantities of several jobs", () => {
    const a = parseWorkOrderItems("1/1 Passerelle Hilo\n7/7 Thermostat plinthe et convecteur 4000W");
    const b = parseWorkOrderItems("4/5 Thermostat plinthe et convecteur 4000W\n1/1 Produit inconnu");
    const totals = installedTotals([a, b]);
    expect(totals.known.find((t) => t.code === "EQ000016")).toMatchObject({ done: 11, planned: 12 });
    expect(totals.unknown).toHaveLength(1);
  });
});

describe("installed items helpers", async () => {
  const { installedItemsRequired, manualItemChoices, installedCount, saveInstalledItems } = await import("./work-order-items");
  const { EQUIPMENT_NAMES } = await import("./equipment-names");

  it("is required only for a new field job of an employee with the option", () => {
    expect(installedItemsRequired({ enabled: true })).toBe(true);
    expect(installedItemsRequired({ enabled: false })).toBe(false);
    expect(installedItemsRequired({ enabled: true, editId: "x" })).toBe(false);
    expect(installedItemsRequired({ enabled: true, presetOt: true })).toBe(false);
    expect(installedItemsRequired({ enabled: true, foremanOt: true })).toBe(false);
    expect(installedItemsRequired({ enabled: true, officeEmployee: true })).toBe(false);
  });

  it("offers every inventory product once for a typed list", () => {
    const choices = manualItemChoices(EQUIPMENT_NAMES);
    expect(new Set(choices.map((c) => c.code)).size).toBe(Object.keys(EQUIPMENT_NAMES).length);
  });

  it("counts installed units and sends a clean list", async () => {
    expect(installedCount([{ done: 7 }, { done: 1 }])).toBe(8);
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    await saveInstalledItems({ rpc }, { jobId: "j1", items: [{ code: "EQ000016", name: " Thermostat ", done: "7", planned: 7, extra: 1 }], fromCapture: false });
    expect(rpc).toHaveBeenCalledWith("save_job_installed_items", {
      p_job_id: "j1", p_items: [{ code: "EQ000016", name: "Thermostat", done: 7, planned: 7 }], p_from_capture: false,
    });
  });

  it("locks the SQL: owner only, editable job, no direct write", () => {
    const sql = readFileSync(fileURLToPath(new URL("../../supabase/migrations/20261212180000_0181_job_installed_items.sql", import.meta.url)), "utf8");
    expect(sql).toMatch(/installed_items_capture boolean not null default false/);
    expect(sql).toMatch(/j\.user_id <> caller_id/);
    expect(sql).toMatch(/revoke all on public\.job_installed_items from anon, public, authenticated;\s*grant select on public\.job_installed_items to authenticated;/);
    expect(sql).toMatch(/security definer/);
  });
});
