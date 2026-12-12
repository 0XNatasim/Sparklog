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
  it("explains with an example, reads the capture, lets the employee correct a quantity", async () => {
    const onDone = vi.fn();
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => SCREEN} onDone={onDone} />);
    expect(screen.getByText(/onglet « Items »/)).toBeTruthy();
    expect(screen.getByAltText(t("items.exampleAlt")).getAttribute("src")).toBe("/items-example.webp");
    pick(container);
    await waitFor(() => expect(screen.getByText("Thermostat plinthe et convecteur 4000W")).toBeTruthy());
    expect(screen.getByText("Total installé : 8")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Quantité installée : Thermostat plinthe et convecteur 4000W"), { target: { value: "6" } });
    fireEvent.click(screen.getByText("Continuer"));
    expect(onDone).toHaveBeenCalledWith({
      fromCapture: true,
      items: [expect.objectContaining({ code: "EQ000017", done: 1 }), expect.objectContaining({ code: "EQ000016", done: 6, planned: 7 })],
    });
  });

  it("offers to type the quantities when nothing can be read", async () => {
    const onDone = vi.fn();
    const { container } = render(<InstalledItemsDialog t={t} open onOpenChange={() => {}} extractText={async () => "rien"} onDone={onDone} />);
    pick(container);
    await waitFor(() => expect(screen.getByText("Aucun produit trouvé sur cette capture.")).toBeTruthy());
    fireEvent.click(screen.getByText("Entrer les quantités"));
    expect(screen.getByText("Continuer").closest("button").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Quantité installée : Passerelle Hilo"), { target: { value: "2" } });
    fireEvent.click(screen.getByText("Continuer"));
    expect(onDone).toHaveBeenCalledWith({ fromCapture: false, items: [expect.objectContaining({ code: "EQ000017", done: 2, planned: 2 })] });
  });
});
