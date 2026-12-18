// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import InstalledItemsDialog from "./InstalledItemsDialog";
import { dictionaries } from "@/lib/i18n";

const t = (key, values = {}) => String(dictionaries.fr[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "");
const SCREEN = "Produits\n> 1/1 Passerelle Hilo\n> 7/7 Thermostat plinthe et\nconvecteur 4000W";
const pick = (container) => fireEvent.change(container.ownerDocument.querySelector("input[type=file]"), {
  target: { files: [new File(["x"], "items.jpg", { type: "image/jpeg" })] },
});

afterEach(cleanup);

describe("InstalledItemsDialog", () => {
  it("explains with an example, shows the quantities as read (0/1 included), no input to correct", async () => {
    const onDone = vi.fn();
    const screenText = `${SCREEN}\n> 0/1 Sonde pour CEE`;
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => screenText} onDone={onDone} />);
    expect(screen.getByText(/onglet « Items »/)).toBeTruthy();
    expect(screen.getByAltText(t("items.exampleAlt")).getAttribute("src")).toBe("/items-example.webp");
    pick(container);
    await waitFor(() => expect(screen.getByText("Thermostat plinthe et convecteur 4000W")).toBeTruthy());
    expect(screen.getByText("7/7")).toBeTruthy();
    expect(screen.getByText("0/1")).toBeTruthy();
    expect(screen.getByText("Total installé : 8")).toBeTruthy();
    expect(container.ownerDocument.querySelector("input[type=number]")).toBeNull();
    fireEvent.click(screen.getByText("Non, le compte est bon"));
    fireEvent.click(screen.getByText("Continuer"));
    expect(onDone).toHaveBeenCalledWith({
      fromCapture: true,
      file: expect.any(File),
      items: [
        expect.objectContaining({ code: "EQ000017", done: 1 }),
        expect.objectContaining({ code: "EQ000016", done: 7, planned: 7 }),
        expect.objectContaining({ code: "EQ000031", done: 0, planned: 1, shortfall: "ok" }),
      ],
    });
  });

  it("asks why a grey bar has fewer than planned (9/10) before going on (owner, 2026-12-16)", async () => {
    const onDone = vi.fn();
    const text = "Produits\n> 9/10 Thermostat plinthe et\nconvecteur 4000W\n> 1/1 Passerelle Hilo";
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => text} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("9/10")).toBeTruthy());
    expect(screen.getByText(/1 de moins que prévu/)).toBeTruthy();
    expect(screen.getAllByText(/de moins que prévu/)).toHaveLength(1);
    expect(screen.getByText("Continuer").closest("button").disabled).toBe(true);
    expect(screen.getByText(t("items.shortfallBlock"))).toBeTruthy();
    fireEvent.click(screen.getByText("Oui, erreur de synchronisation"));
    // The employee types how many are missing (owner, 2026-12-17: « ça pourrait être 2 »): empty at first, may
    // exceed planned − done, counted in the total, and the message says what to text (OT + total installed).
    const box = screen.getByLabelText(t("items.missingQuestion"));
    expect(box.value).toBe("");
    expect(screen.getByText("Continuer").closest("button").disabled).toBe(true);
    fireEvent.change(box, { target: { value: "0" } });
    expect(screen.getByText("Continuer").closest("button").disabled).toBe(true);
    fireEvent.change(box, { target: { value: "2" } });
    expect(screen.getByText(t("items.total", { count: 12 }))).toBeTruthy();
    expect(screen.getByText(/Textez un contremaître avec le numéro d'OT et la quantité TOTALE installée \(11 × /)).toBeTruthy();
    fireEvent.click(screen.getByText("Continuer"));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({
      items: [
        expect.objectContaining({ code: "EQ000016", done: 9, planned: 10, shortfall: "sync", missing: 2 }),
        expect.not.objectContaining({ shortfall: expect.anything() }),
      ],
    }));
  });

  it("asks how many are missing for each device, with the OT in the message (owner, 2026-12-16)", async () => {
    const onDone = vi.fn();
    const text = "Produits\n> 0/3 Thermostat plinthe et\nconvecteur 4000W\n> 0/2 Passerelle Hilo";
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => text} ot="265000" onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("0/3")).toBeTruthy());
    const syncButtons = screen.getAllByText("Oui, erreur de synchronisation");
    expect(syncButtons).toHaveLength(2);
    fireEvent.click(syncButtons[0]);
    fireEvent.click(syncButtons[1]);
    expect(screen.getAllByText(t("items.missingQuestion"))).toHaveLength(2);
    const continuer = screen.getByText("Continuer").closest("button");
    expect(continuer.disabled).toBe(true);
    const boxes = screen.getAllByLabelText(t("items.missingQuestion"));
    expect(boxes).toHaveLength(2);
    fireEvent.change(boxes[0], { target: { value: "2" } });
    expect(continuer.disabled).toBe(true);
    expect(screen.getByText(/Textez un contremaître avec l'OT 265000 et la quantité TOTALE installée \(2 × /)).toBeTruthy();
    fireEvent.change(boxes[1], { target: { value: "2" } });
    expect(continuer.disabled).toBe(false);
    fireEvent.click(continuer);
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({
      items: [
        expect.objectContaining({ done: 0, planned: 3, shortfall: "sync", missing: 2 }),
        expect.objectContaining({ done: 0, planned: 2, shortfall: "sync", missing: 2 }),
      ],
    }));
  });

  it("marks a product installed without being ordered (5/0)", async () => {
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => "Produits\n> 5/0 Passerelle Hilo"} onDone={() => {}} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("5/0")).toBeTruthy());
    expect(screen.getByText("Pas commandé : 5 de plus que prévu")).toBeTruthy();
    expect(screen.getByText("Total installé : 5")).toBeTruthy();
  });

  it("lets an empty capture of a cancelled booking pass with no product (« Annulé »)", async () => {
    const onDone = vi.fn();
    const cancelled = "OT-123456\nRéservation\nInspections et appareils\nStatut de la réservation\nAnnulé - Client absent\nDétails additionnels sur l'annulation\nReporter rendez-vous\nProduits\nAucune donnée disponible.\nInformation interaction de soutien";
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => ({ text: cancelled, words: [] })} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("Réservation annulée : aucun produit installé.")).toBeTruthy());
    fireEvent.click(screen.getByText("Continuer"));
    expect(onDone).toHaveBeenCalledWith({ items: [], fromCapture: true, file: expect.any(File) });
  });

  it("lets a finished booking with an empty « Produits » list pass with no product (owner, 2026-12-14)", async () => {
    const onDone = vi.fn();
    const done = "OT-123456\nRéservation\nInspections et appareils\nNotes et signature\nStatut de la réservation\nTerminé\nProduits\nAucune donnée disponible.\nSERVICES\nDéplacement appel de service\n1 - 1 sur 1\nPage 1";
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => ({ text: done, words: [] })} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("Aucun produit installé sur cette fiche : c'est bon ?")).toBeTruthy());
    fireEvent.click(screen.getByText("Oui, rien d'installé"));
    expect(onDone).toHaveBeenCalledWith({ items: [], fromCapture: true, file: expect.any(File) });
  });

  it("asks to confirm an empty list on an English Field Service screen (owner capture 2026-12-17)", async () => {
    const onDone = vi.fn();
    const done = "OT-277077\nRéservation\nGénéral Items Notes / Signature\nBooking Status*\nTerminé\nProduits\nNo data available.\nInformation interaction de soutien\nInformation sur la plainte";
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => ({ text: done, words: [] })} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("Aucun produit installé sur cette fiche : c'est bon ?")).toBeTruthy());
    fireEvent.click(screen.getByText("Oui, rien d'installé"));
    expect(onDone).toHaveBeenCalledWith({ items: [], fromCapture: true, file: expect.any(File) });
  });

  it("never lets an empty capture pass without the empty « Produits » list (wrong tab)", async () => {
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => "Statut de la réservation\nTerminé\nBilan\nHeure de début\nAucune donnée disponible."} onDone={() => {}} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("Aucun produit trouvé sur cette capture.")).toBeTruthy());
    expect(screen.queryByText("Continuer")).toBeNull();
  });

  it("only offers to take the capture again when nothing can be read", async () => {
    const onDone = vi.fn();
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => "rien"} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("Aucun produit trouvé sur cette capture.")).toBeTruthy());
    expect(screen.getByText("Reprendre la capture")).toBeTruthy();
    expect(screen.queryByText("Continuer")).toBeNull();
    expect(screen.queryByText(/Entrer/)).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("refuses a capture with a product read without its EQ code: retake only, never guessed", async () => {
    const onDone = vi.fn();
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => "Produits\n> 1/1 Passerelle Hilo\n> 10/0 Thermostat plinthe et"} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText(t("items.unknownBlock"))).toBeTruthy());
    const next = screen.getByText("Continuer").closest("button");
    expect(next.disabled).toBe(true);
    fireEvent.click(next);
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByText("Reprendre la capture")).toBeTruthy();
  });

  it("refuses a capture where a product is named but its quantity was not read (owner, 2026-12-15)", async () => {
    const onDone = vi.fn();
    const text = "Produits\nThermostat plinthe et\nconvecteur 4000W\n> 1/1 Passerelle Hilo\n> 1/1 Sonde pour CEE";
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => text} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText(t("items.uncountedBlock"))).toBeTruthy());
    expect(screen.getByText("Thermostat intelligent Hilo 4000")).toBeTruthy();
    const next = screen.getByText("Continuer").closest("button");
    expect(next.disabled).toBe(true);
    fireEvent.click(next);
    expect(onDone).not.toHaveBeenCalled();
  });
});
