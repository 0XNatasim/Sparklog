import { describe, expect, it, vi } from "vitest";
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installedTotals, itemCode, parseWorkOrderItems, uncountedProducts, withItemCode } from "./work-order-items";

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

  // Real reading of 2026-12-12: the counter of a two-line name lands on its 2nd line, so « after the counter » took the
  // first line of the next bar (« Passerelle Hilo Thermostat plinthe et » 1/1).
  const COUNTER_ON_SECOND_LINE = [
    "Produits",
    "> 1/1 Passerelle Hilo",
    "Thermostat plinthe et",
    "> 7/7 convecteur 4000W",
    "Thermostat plancher",
    "> 1/1 chauffant 3600W",
    "Contrôleur chauffe-eau",
    "> 1/1 Hilo",
    "> 1/1 Sonde pour CEE",
  ].join("\n");

  it("cuts known names from the text whatever line the counter landed on", () => {
    const items = parseWorkOrderItems(COUNTER_ON_SECOND_LINE);
    expect(items.map((i) => [i.shownName, i.done, i.planned])).toEqual([
      ["Passerelle Hilo", 1, 1],
      ["Thermostat plinthe et convecteur 4000W", 7, 7],
      ["Thermostat plancher chauffant 3600W", 1, 1],
      ["Contrôleur chauffe-eau Hilo", 1, 1],
      ["Sonde pour CEE", 1, 1],
    ]);
    expect(items.map((i) => i.code)).toEqual(["EQ000017", "EQ000016", "EQ000040", "EQ000026", "EQ000031"]);
  });

  // Word positions of the screenshot (left, top, height): bars 1-line or 2-line, counter centered on its bar.
  const word = (text, left, top, height = 40) => ({ text, left, top, height, width: text.length * 22 });
  const LAYOUT = [
    word("Produits", 96, 405),
    word(">", 180, 597), word("1/1", 280, 597), word("Passerelle", 378, 597), word("Hilo", 590, 597),
    word("Thermostat", 390, 805), word("plinthe", 625, 805), word("et", 770, 805),
    word(">", 180, 832), word("7/7", 280, 832),
    word("convecteur", 390, 861), word("4000W", 612, 861),
    word("Thermostat", 378, 1064), word("plancher", 610, 1064),
    word("1/1", 280, 1091),
    word("chauffant", 378, 1120), word("3600W", 565, 1120),
    word("Inconnu", 378, 1323), word("produit", 560, 1323),
    word("2/3", 280, 1350),
    word("XYZ", 378, 1379),
    word("1/1", 280, 1583), word("Sonde", 378, 1583), word("pour", 515, 1583), word("CEE", 620, 1583),
  ];

  it("reads by word position, also an unknown two-line name", () => {
    const items = parseWorkOrderItems({ text: "pas utilisé", words: LAYOUT });
    expect(items.map((i) => [i.shownName, i.code, i.done, i.planned])).toEqual([
      ["Passerelle Hilo", "EQ000017", 1, 1],
      ["Thermostat plinthe et convecteur 4000W", "EQ000016", 7, 7],
      ["Thermostat plancher chauffant 3600W", "EQ000040", 1, 1],
      ["Inconnu produit XYZ", null, 2, 3],
      ["Sonde pour CEE", "EQ000031", 1, 1],
    ]);
  });

  it("joins the 2nd line of a wrapped name a bit further than usual (one bar, 5/0)", () => {
    const small = (text, left, top) => ({ text, left, top, height: 24, width: text.length * 18 });
    const words = [
      small("Inspections", 365, 545), small("et", 560, 545), small("appareils", 600, 545),
      small("Produits", 100, 1058),
      small(">", 180, 1250), small("5/0", 282, 1250),
      small("Thermostat", 395, 1232), small("plinthe", 600, 1232), small("et", 740, 1232),
      small("convecteur", 395, 1292), small("4000W", 600, 1292),
      small("Aucune", 295, 1850), small("donnée", 430, 1850), small("disponible.", 560, 1850),
    ];
    const items = parseWorkOrderItems({ text: "pas utilisé", words });
    expect(items.map((i) => [i.shownName, i.code, i.done, i.planned]))
      .toEqual([["Thermostat plinthe et convecteur 4000W", "EQ000016", 5, 0]]);
  });

  it("never joins a next line that does not make a known name", () => {
    const small = (text, left, top) => ({ text, left, top, height: 24, width: text.length * 18 });
    const words = [
      small("5/0", 282, 1250), small("Thermostat", 395, 1232), small("plinthe", 600, 1232), small("et", 740, 1232),
      small("autre", 395, 1292), small("chose", 600, 1292),
    ];
    const items = parseWorkOrderItems({ text: "pas utilisé", words });
    expect(items.map((i) => [i.shownName, i.code])).toEqual([["Thermostat plinthe et", null]]);
  });

  it("keeps the text reading when the positions leave a name unrecognised", () => {
    const small = (text, left, top) => ({ text, left, top, height: 24, width: text.length * 18 });
    const words = [small("5/0", 282, 1262), small("Thermostat", 395, 1232), small("plinthe", 600, 1232), small("et", 740, 1232)];
    const text = "Produits\n> 5/0\nThermostat plinthe et\nconvecteur 4000W\nAucune donnée disponible.";
    const items = parseWorkOrderItems({ text, words });
    expect(items.map((i) => [i.code, i.done, i.planned])).toEqual([["EQ000016", 5, 0]]);
  });

  it("falls back to the text when the positions are not clear", () => {
    const crowded = [word("1/1", 280, 600), word("2/2", 280, 610), word("Passerelle", 378, 600), word("Hilo", 590, 600)];
    const items = parseWorkOrderItems({ text: "> 1/1 Passerelle Hilo", words: crowded });
    expect(items.map((i) => [i.code, i.done])).toEqual([["EQ000017", 1]]);
  });

  it("keeps a listed product that was not installed (0/1)", () => {
    const items = parseWorkOrderItems("Produits\n> 1/1 Passerelle Hilo\n> 0/1 Sonde pour CEE");
    expect(items.map((i) => [i.code, i.done, i.planned])).toEqual([["EQ000017", 1, 1], ["EQ000031", 0, 1]]);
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
    expect(parseWorkOrderItems("0/0 Passerelle Hilo")).toEqual([]);
  });

  it("keeps products installed above what was planned, also with nothing planned (5/0)", () => {
    expect(parseWorkOrderItems("9/2 Passerelle Hilo").map((i) => [i.code, i.done, i.planned])).toEqual([["EQ000017", 9, 2]]);
    // « Inspections et appareils » tab (capture of 2026-12-14): text above and below the list.
    const text = "08:25\nOT-000000\nRéservation\nent Inspections et appareils Notes et signature\nStatut de la réservation*\n"
      + "Terminé\nProduits\n> 5/0 Thermostat plinthe et\nconvecteur 4000W\nPréparation en cours...\n"
      + "Enregistrer Enregistrer et Nouveau Autres\nfermer";
    expect(parseWorkOrderItems(text).map((i) => [i.shownName, i.code, i.done, i.planned]))
      .toEqual([["Thermostat plinthe et convecteur 4000W", "EQ000016", 5, 0]]);
    // An unknown name stops at the loading line too.
    expect(parseWorkOrderItems("Produits\n> 2/0 Produit inconnu XYZ\nPréparation en cours...\nNouveau").map((i) => i.shownName))
      .toEqual(["Produit inconnu XYZ"]);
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
  const { installedItemsRequired, installedCount, saveInstalledItems } = await import("./work-order-items");

  it("is required only for a new field job of an employee with the option", () => {
    expect(installedItemsRequired({ enabled: true })).toBe(true);
    expect(installedItemsRequired({ enabled: false })).toBe(false);
    expect(installedItemsRequired({ enabled: true, editId: "x" })).toBe(false);
    expect(installedItemsRequired({ enabled: true, presetOt: true })).toBe(false);
    expect(installedItemsRequired({ enabled: true, foremanOt: true })).toBe(false);
    expect(installedItemsRequired({ enabled: true, officeEmployee: true })).toBe(false);
  });

  it("counts installed units and sends a clean list", async () => {
    expect(installedCount([{ done: 7 }, { done: 1 }])).toBe(8);
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    await saveInstalledItems({ rpc }, { jobId: "j1", items: [{ code: "EQ000016", name: " Thermostat ", done: "7", planned: 7, extra: 1 }] });
    expect(rpc).toHaveBeenCalledWith("save_job_installed_items", {
      p_job_id: "j1", p_items: [{ code: "EQ000016", name: "Thermostat", done: 7, planned: 7, shortfall: null, missing: null }], p_from_capture: true,
    });
  });

  it("sends the answer of a product with fewer than planned, and only for it", async () => {
    const { shortfallUnanswered } = await import("./work-order-items");
    expect(shortfallUnanswered([{ done: 9, planned: 10 }])).toBe(true);
    expect(shortfallUnanswered([{ done: 9, planned: 10, shortfall: "sync" }])).toBe(true);
    expect(shortfallUnanswered([{ done: 7, planned: 10, shortfall: "sync", missing: 0 }])).toBe(true);
    // The typed count may exceed planned − done (owner, 2026-12-17).
    expect(shortfallUnanswered([{ done: 9, planned: 10, shortfall: "sync", missing: 2 }])).toBe(false);
    expect(shortfallUnanswered([{ done: 9, planned: 10, shortfall: "sync", missing: 1 }, { done: 1, planned: 1 }, { done: 5, planned: 0 }])).toBe(false);
    expect(shortfallUnanswered([{ done: 0, planned: 1, shortfall: "ok" }])).toBe(false);
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null });
    await saveInstalledItems({ rpc }, { jobId: "j1", items: [
      { code: "EQ000016", name: "A", done: 8, planned: 10, shortfall: "sync", missing: 2 },
      { code: "EQ000017", name: "B", done: 1, planned: 1, shortfall: "ok" },
      { code: "EQ000031", name: "C", done: 0, planned: 1, shortfall: "maybe" },
    ] });
    expect(rpc.mock.calls[0][1].p_items.map((item) => item.shortfall)).toEqual(["sync", null, null]);
    expect(rpc.mock.calls[0][1].p_items.map((item) => item.missing)).toEqual([2, null, null]);
  });

  it("reads a typed missing count: whole number 1 to 999 only", async () => {
    const { parseMissing } = await import("./work-order-items");
    expect(parseMissing("2")).toBe(2);
    expect(parseMissing(" 15 ")).toBe(15);
    expect(parseMissing("999")).toBe(999);
    for (const bad of ["", "0", "1000", "1.5", "-1", "abc", null]) expect(parseMissing(bad)).toBe(null);
  });

  it("locks the 0186 SQL: missing from 1 to 999 with sync", () => {
    const sql = readFileSync(fileURLToPath(new URL("../../supabase/migrations/20261217140000_0186_installed_items_missing_free.sql", import.meta.url)), "utf8");
    expect(sql).toMatch(/shortfall = 'sync' and missing between 1 and 999/);
    expect(sql).toMatch(/v_missing not between 1 and 999/);
    expect(sql).toMatch(/security definer/);
    expect(sql).toMatch(/j\.user_id <> caller_id/);
  });

  it("locks the shortfall SQL: sync / ok only, done < planned only", () => {
    const sql = readFileSync(fileURLToPath(new URL("../../supabase/migrations/20261217120000_0185_installed_items_shortfall.sql", import.meta.url)), "utf8");
    expect(sql).toMatch(/shortfall in \('sync', 'ok'\) and done < planned/);
    expect(sql).toMatch(/v_shortfall not in \('sync', 'ok'\)/);
    expect(sql).toMatch(/if v_done >= v_planned then\s*v_shortfall := null;/);
    expect(sql).toMatch(/missing between 1 and planned - done/);
    expect(sql).toMatch(/v_missing not between 1 and v_planned - v_done/);
    expect(sql).toMatch(/security definer/);
    expect(sql).toMatch(/j\.user_id <> caller_id/);
  });

  it("locks the SQL: owner only, editable job, no direct write", () => {
    const sql = readFileSync(fileURLToPath(new URL("../../supabase/migrations/20261212180000_0181_job_installed_items.sql", import.meta.url)), "utf8");
    expect(sql).toMatch(/installed_items_capture boolean not null default false/);
    expect(sql).toMatch(/j\.user_id <> caller_id/);
    expect(sql).toMatch(/revoke all on public\.job_installed_items from anon, public, authenticated;\s*grant select on public\.job_installed_items to authenticated;/);
    expect(sql).toMatch(/security definer/);
  });
});

describe("overlayWords", () => {
  it("keeps the position of each word of the ocr.space overlay and skips odd entries", async () => {
    const { overlayWords } = await import("./work-order-ocr");
    const json = { ParsedResults: [{ TextOverlay: { Lines: [
      { Words: [{ WordText: "7/7", Left: 280, Top: 832, Height: 40, Width: 60 }, { WordText: "convecteur", Left: 390, Top: 861, Height: 40, Width: 200 }] },
      { Words: [{ WordText: "", Left: 1, Top: 1, Height: 1, Width: 1 }, { WordText: "x", Left: "?", Top: 1, Height: 1, Width: 1 }] },
    ] } }] };
    expect(overlayWords(json)).toEqual([
      { text: "7/7", left: 280, top: 832, height: 40, width: 60 },
      { text: "convecteur", left: 390, top: 861, height: 40, width: 200 },
    ]);
    expect(overlayWords({})).toEqual([]);
  });
});

describe("QR icon and Sinope bars (captures of 2026-12-14)", () => {
  it("ignores the QR icon read inside a name and keeps the code", () => {
    expect(itemCode("Thermostat plinthe et 00 convecteur 4000W O::")).toBe("EQ000016");
    expect(itemCode("Sinope - 4000W")).toBe("EQ000047");
    expect(itemCode("Sinope 3000W")).toBe("EQ000046");
    expect(itemCode("Thermostat plinthe 4000W")).toBeNull();
    // Name cut on two lines at its dash (capture of 2026-12-14).
    expect(itemCode("Contrôleur chauffe- eau Hilo")).toBe("EQ000026");
    expect(itemCode("Contrôleur chauffe -eau Hilo")).toBe("EQ000026");
  });

  it("reads the « Inspections et appareils » list with QR icons and a Sinope bar", () => {
    const text = [
      "Inspections et appareils", "Produits",
      "> 0/8 Thermostat plinthe et 00",
      "convecteur 4000W O::",
      "> 0/1 Contrôleur chauffe-eau 00",
      "Hilo O::",
      "> 8/0 Sinope - 4000W",
      "> 1/1 Passerelle Hilo",
      "> 0/0 Sonde pour CEE",
      "Enregistrer", "Nouveau", "Autres",
    ].join("\n");
    expect(parseWorkOrderItems(text).map((i) => [i.code, i.done, i.planned])).toEqual([
      ["EQ000016", 0, 8], ["EQ000026", 0, 1], ["EQ000047", 8, 0], ["EQ000017", 1, 1],
    ]);
  });

  it("finds the code of a row saved before the fix, never guesses an unknown name", () => {
    const old = { job_id: "j", code: null, name: "Thermostat plinthe et 00 convecteur 4000W O::", done: 6, planned: 9 };
    expect(withItemCode(old)).toEqual({ ...old, code: "EQ000016", name: "Thermostat intelligent Hilo 4000" });
    const cut = { code: null, name: "Thermostat plinthe et", done: 10, planned: 0 };
    expect(withItemCode(cut)).toBe(cut);
    const known = { code: "EQ000047", name: "Sinope - 4000W" };
    expect(withItemCode(known).code).toBe("EQ000047");
  });
});

// The six captures sent by the owner on 2026-12-14 (« ça doit toujours passer »), rebuilt as the OCR returns them:
// each bar = « > fait/prévu » then its name on one or two lines, blue or grey, with or without the QR icon at its
// right, and other text of the screen above and below the list.
describe("every bar of the six captures of 2026-12-14", () => {
  const H = 40;
  const word = (text, left, top) => ({ text, left, top, height: H, width: text.length * 22 });
  const lineWords = (line, left, top) => {
    let x = left;
    return line.split(" ").map((text) => { const w = word(text, x, top); x += w.width + 14; return w; });
  };
  // bars: [counter, [name line 1, name line 2?], qr?]; pitch: distance between two bars.
  function screen(bars, { above = [], below = [], pitch = 170, firstTop = 900, secondLine = 56 } = {}) {
    const words = [];
    const text = [];
    above.forEach((line, i) => { words.push(...lineWords(line, 60, 300 + i * 80)); text.push(line); });
    words.push(word("Produits", 60, firstTop - 120));
    text.push("Produits");
    bars.forEach(([counter, name, qr], i) => {
      const top = firstTop + i * pitch;
      words.push(word(">", 180, top), word(counter, 240, top));
      if (name.length === 1) words.push(...lineWords(name[0], 420, top));
      else {
        words.push(...lineWords(name[0], 420, top - secondLine / 2));
        words.push(...lineWords(name[1], 420, top + secondLine / 2));
      }
      if (qr) words.push(word("00", 1300, top));
      // ocr.space text: the counter of a two-line name comes between its lines.
      if (name.length === 1) text.push(`> ${counter} ${name[0]}${qr ? " 00" : ""}`);
      else text.push(name[0], `> ${counter}${qr ? " O::" : ""}`, name[1]);
    });
    const end = firstTop + bars.length * pitch + 120;
    below.forEach((line, i) => { words.push(...lineWords(line, 60, end + i * 80)); text.push(line); });
    return { words, text: text.join("\n") };
  }
  const read = (reading) => parseWorkOrderItems(reading).map((i) => [i.code, i.done, i.planned]);
  const TOP = ["OT-222026", "Inspections et appareils", "Statut de la réservation"];

  const CAPTURES = {
    "1 — one bar 5/0, two-line name": [
      screen([["5/0", ["Thermostat plinthe et", "convecteur 4000W"]]],
        { above: TOP, below: ["Aucune donnée disponible.", "Information interaction de soutien", "Enregistrer Nouveau Autres"] }),
      [["EQ000016", 5, 0]],
    ],
    "2 — grey 0/5 with QR, Sinope, Sinopé Light, Passerelle": [
      screen([
        ["0/5", ["Thermostat plinthe et", "convecteur 4000W"], true],
        ["4/0", ["Sinope - 4000W"]],
        ["1/0", ["Sinopé Light (3 fils)"]],
        ["1/1", ["Passerelle Hilo"]],
      ], { above: TOP, below: ["Aucune donnée disponible."] }),
      [["EQ000016", 0, 5], ["EQ000047", 4, 0], ["EQ000048", 1, 0], ["EQ000017", 1, 1]],
    ],
    "3 — five bars, grey ones with QR, a 0/0 probe": [
      screen([
        ["0/8", ["Thermostat plinthe et convecteur 4000W"], true],
        ["0/1", ["Contrôleur chauffe-eau", "Hilo"], true],
        ["8/0", ["Sinope - 4000W"]],
        ["1/1", ["Passerelle Hilo"]],
        ["0/0", ["Sonde pour CEE"]],
      ], { above: TOP }),
      [["EQ000016", 0, 8], ["EQ000026", 0, 1], ["EQ000047", 8, 0], ["EQ000017", 1, 1]],
    ],
    "4 — Android, 6/9 with QR, services below the list": [
      screen([
        ["6/9", ["Thermostat plinthe et", "convecteur 4000W"], true],
        ["1/1", ["Passerelle Hilo"]],
      ], { above: TOP, below: ["Installation et inspection", "Fiche d'inspection 1,65 heures", "SERVICES", "Installation", "1 - 1 sur 1", "Page 1"] }),
      [["EQ000016", 6, 9], ["EQ000017", 1, 1]],
    ],
    "5 — one bar, « Préparation en cours » below": [
      screen([["5/0", ["Thermostat plinthe et", "convecteur 4000W"]]], { above: TOP, below: ["Préparation en cours..."] }),
      [["EQ000016", 5, 0]],
    ],
    "6 — old Items tab, five blue bars": [
      screen([
        ["1/1", ["Passerelle Hilo"]],
        ["7/7", ["Thermostat plinthe et", "convecteur 4000W"]],
        ["1/1", ["Thermostat plancher", "chauffant 3600W"]],
        ["1/1", ["Contrôleur chauffe-eau", "Hilo"]],
        ["1/1", ["Sonde pour CEE"]],
      ], { above: ["New Réservation", "Général Items Notes / Signature"] }),
      [["EQ000017", 1, 1], ["EQ000016", 7, 7], ["EQ000040", 1, 1], ["EQ000026", 1, 1], ["EQ000031", 1, 1]],
    ],
    "7 — name cut at its dash « chauffe- / eau Hilo », finished booking": [
      screen([
        ["1/1", ["Contrôleur chauffe-", "eau Hilo"]],
        ["1/1", ["Sonde pour CEE"]],
      ], { above: ["OT-222026", "Inspections et appareils", "Statut de la réservation", "Terminé"],
        below: ["Fiche d'inspection - réparati...", "Chauffe-eau", "1,50 heures"] }),
      [["EQ000026", 1, 1], ["EQ000031", 1, 1]],
    ],
  };

  for (const [label, [reading, expected]] of Object.entries(CAPTURES)) {
    it(`capture ${label}: by position`, () => {
      expect(read(reading)).toEqual(expected);
    });
    it(`capture ${label}: by text only`, () => {
      expect(read(reading.text)).toEqual(expected);
    });
  }

  it("reads a lone two-line name whose counter sits between its lines, wide apart", () => {
    const reading = screen([["5/0", ["Thermostat plinthe et", "convecteur 4000W"]]],
      { above: TOP, below: ["Aucune donnée disponible."], secondLine: 100 });
    expect(read(reading)).toEqual([["EQ000016", 5, 0]]);
  });

  it("keeps a product of an unknown name without a code (blocked, never guessed)", () => {
    const reading = screen([["1/1", ["Passerelle Hilo"]], ["2/0", ["Appareil inconnu", "modèle X"]]], { above: TOP });
    const items = parseWorkOrderItems(reading);
    expect(items.map((i) => [i.code, i.shownName])).toEqual([["EQ000017", "Passerelle Hilo"], [null, "Appareil inconnu modèle X"]]);
  });
});

describe("isEmptyProductList", () => {
  it("is true for an empty « Produits » list, whatever the booking status", async () => {
    const { isEmptyProductList } = await import("./work-order-items.js");
    expect(isEmptyProductList("Statut de la réservation\nTerminé\nProduits\nAucune donnée disponible.\nSERVICES")).toBe(true);
    expect(isEmptyProductList({ text: "Produits\nAucune donnee disponible", words: [] })).toBe(true);
  });
  it("reads the English labels of some Field Service versions (owner capture 2026-12-17)", async () => {
    const { isEmptyProductList, isCancelledBooking } = await import("./work-order-items.js");
    expect(isEmptyProductList("OT-277077\nRéservation\nGénéral Items Notes / Signature\nBooking Status*\nTerminé\nProduits\nNo data available.\nInformation interaction de soutien")).toBe(true);
    expect(isEmptyProductList("Booking Status*\nTerminé\nProduits\nInformation sur la plainte")).toBe(true);
    expect(isEmptyProductList("Produits\nNo data available.\n7/7 Thermostat")).toBe(false);
    expect(isCancelledBooking("Booking Status*\nCanceled - Client absent")).toBe(true);
    expect(isCancelledBooking("Cancel\nSave")).toBe(false);
  });
  it("is true for a blank « Produits » list on the booking screen (owner capture 2026-12-15)", async () => {
    const { isEmptyProductList } = await import("./work-order-items.js");
    const text = "OT-276829\nRéservation\nInspections et appareils\nStatut de la réservation*\nTerminé\nProduits\n"
      + "RÉPARATION THERMOSTAT\nthermostat éteint\n1,50 heures\nInformation interaction de soutien\nTitre de l'intéraction";
    expect(isEmptyProductList(text)).toBe(true);
    expect(isEmptyProductList("Produits\nRÉPARATION THERMOSTAT\n1,50 heures")).toBe(false);
    expect(isEmptyProductList("Statut de la réservation\nTerminé\nProduits\n> 1/1 Passerelle Hilo")).toBe(false);
  });
  it("is false without the list, with the message only before it, or with a counter", async () => {
    const { isEmptyProductList } = await import("./work-order-items.js");
    expect(isEmptyProductList("Bilan\nAucune donnée disponible.")).toBe(false);
    expect(isEmptyProductList("Aucune donnée disponible.\nProduits")).toBe(false);
    expect(isEmptyProductList("Produits\n> 2/2 Thermostat\nAucune donnée disponible.")).toBe(false);
  });
});

describe("two-line name read in another order (owner capture 2026-12-15)", () => {
  it("finds the code when every word of one known name is there, in any order", () => {
    expect(itemCode("Thermostat plinthe et 00 4000W O:: convecteur")).toBe("EQ000016");
    expect(itemCode("Hilo Passerelle")).toBe("EQ000017");
  });

  it("never takes a name with a word more or a word less", () => {
    expect(itemCode("Thermostat plinthe convecteur 4000W")).toBeNull();
    expect(itemCode("Thermostat plinthe et convecteur 4000W chauffant")).toBeNull();
  });

  it("the scrambled bar counts as the thermostat, so it is not « quantité non lue »", () => {
    const text = "Produits\n> 5/6 Thermostat plinthe et 00\nconvecteur 4000W O::\n> 0/1 Sonde pour CEE\n> 1/1 Passerelle Hilo";
    const items = [
      { name: "Thermostat plinthe et 00 4000W O:: convecteur", code: itemCode("Thermostat plinthe et 00 4000W O:: convecteur"), done: 5, planned: 6 },
      { name: "Sonde pour CEE", code: "EQ000031", done: 0, planned: 1 },
      { name: "Passerelle Hilo", code: "EQ000017", done: 1, planned: 1 },
    ];
    expect(uncountedProducts(text, items)).toEqual([]);
  });
});

describe("inventory-list names on the Items tab (owner capture 2026-12-15)", () => {
  it("reads « Calypso V2 » as EQ000052 and keeps V1 / V2 apart", () => {
    expect(itemCode("Calypso V2")).toBe("EQ000052");
    expect(itemCode("00 Calypso V2")).toBe("EQ000052");
    expect(itemCode("Calypso V1")).toBe("EQ000049");
    const items = parseWorkOrderItems("Produits\n0/1 Calypso V2 00\n1/1 Passerelle Hilo\n4/4 Thermostat plinthe et convecteur 4000W");
    expect(items.map((i) => [i.code, i.done, i.planned])).toEqual([["EQ000052", 0, 1], ["EQ000017", 1, 1], ["EQ000016", 4, 4]]);
  });
});

describe("uncountedProducts (grey bar whose counter was not read, owner 2026-12-15)", () => {
  const MISSED = "OT-000000\nInspections et appareils\nProduits\nThermostat plinthe et\nconvecteur 4000W\n00\nO::\n"
    + "> 1/1 Passerelle Hilo\n> 1/1 Contrôleur chauffe-eau Hilo\n> 1/1 Sonde pour CEE\nInstallation et inspection\n"
    + "Fiche d'inspection pour le travail sur le te...\n2,07 heures\nInstallation CEE";

  it("finds the thermostat named on the capture without its counter", () => {
    const items = parseWorkOrderItems(MISSED);
    expect(items.map((i) => i.code)).toEqual(["EQ000017", "EQ000026", "EQ000031"]);
    expect(uncountedProducts(MISSED, items)).toEqual([{ code: "EQ000016", name: "Thermostat intelligent Hilo 4000", missing: 1 }]);
  });

  it("finds nothing when the counter was read", () => {
    const text = MISSED.replace("Thermostat plinthe et", "> 6/8 Thermostat plinthe et");
    const items = parseWorkOrderItems(text);
    expect(items.map((i) => [i.code, i.done, i.planned])[0]).toEqual(["EQ000016", 6, 8]);
    expect(uncountedProducts(text, items)).toEqual([]);
  });

  it("keeps a « 0/0 » bar silent (dropped on purpose, it has its counter)", () => {
    const text = "Produits\n> 1/1 Passerelle Hilo\n> 0/0 Sonde pour CEE";
    expect(uncountedProducts(text, parseWorkOrderItems(text))).toEqual([]);
  });

  // Owner capture of 2026-12-15 (OT « Terminé », grey bar « 9/15 », QR icon): the counter was read « EIB » and the
  // name came back with stray words, or out of order. The thermostat vanished and « Continuer » let it pass.
  const BLUE = "> 1/1 Passerelle Hilo\n> 1/1 Contrôleur chauffe-eau Hilo\n> 1/1 Sonde pour CEE";
  it.each([
    ["stray words", `Produits\nThermostat plinthe et 00\nEIB convecteur 4000W {= JN\n${BLUE}`],
    ["out of order", `Produits\nThermostat plinthe et 00\n4000W O::\nconvecteur\n${BLUE}`],
  ])("finds the thermostat read with %s", (_label, text) => {
    const items = parseWorkOrderItems(text);
    expect(items.map((i) => i.code)).toEqual(["EQ000017", "EQ000026", "EQ000031"]);
    expect(uncountedProducts(text, items)).toEqual([{ code: "EQ000016", name: "Thermostat intelligent Hilo 4000", missing: 1 }]);
  });

  it("does not take a name missing one of its words", () => {
    const text = `Produits\nThermostat plinthe et 00\nEIB 4000W {= JN\n${BLUE}`;
    expect(uncountedProducts(text, parseWorkOrderItems(text))).toEqual([]);
  });
});

describe("countedDone (owner, 2026-12-17: the missing ones balance in Sparklog)", () => {
  it("adds the declared missing ones only with a synchronisation error", async () => {
    const { countedDone, installedCount, installedTotals } = await import("./work-order-items");
    expect(countedDone({ done: 9, planned: 10, shortfall: "sync", missing: 1 })).toBe(10);
    expect(countedDone({ done: 7, planned: 10, shortfall: "ok", missing: null })).toBe(7);
    expect(countedDone({ done: 5, planned: 0 })).toBe(5);
    const items = [{ code: "EQ000016", name: "T", done: 0, planned: 3, shortfall: "sync", missing: 2 }, { code: "EQ000016", name: "T", done: 4, planned: 4 }];
    expect(installedCount(items)).toBe(6);
    expect(installedTotals([items]).known[0]).toMatchObject({ code: "EQ000016", done: 6, planned: 7 });
  });
});

