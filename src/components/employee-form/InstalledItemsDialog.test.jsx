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
    fireEvent.click(screen.getByText("Continuer"));
    expect(onDone).toHaveBeenCalledWith({
      fromCapture: true,
      file: expect.any(File),
      items: [
        expect.objectContaining({ code: "EQ000017", done: 1 }),
        expect.objectContaining({ code: "EQ000016", done: 7, planned: 7 }),
        expect.objectContaining({ code: "EQ000031", done: 0, planned: 1 }),
      ],
    });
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

  it("never lets an empty capture pass when the booking is not cancelled (« annulation » is only a label)", async () => {
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => "Statut de la réservation\nTerminé\nDétails additionnels sur l'annulation\nProduits\nAucune donnée disponible."} onDone={() => {}} />);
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
});
