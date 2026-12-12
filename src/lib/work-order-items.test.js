import { describe, expect, it } from "vitest";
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
