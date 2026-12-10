import { describe, it, expect } from "vitest";
import { formatPersonName } from "./person-name";

describe("formatPersonName", () => {
  it("met une majuscule à chaque mot", () => {
    expect(formatPersonName("personne exemple")).toBe("Personne Exemple");
    expect(formatPersonName("  PERSONNE   EXEMPLE ")).toBe("Personne Exemple");
  });
  it("traite les traits d'union et les apostrophes", () => {
    expect(formatPersonName("jean-marc exemple")).toBe("Jean-Marc Exemple");
    expect(formatPersonName("marie o'exemple")).toBe("Marie O'Exemple");
  });
  it("garde un mot déjà en casse mixte", () => {
    expect(formatPersonName("Personne McExemple")).toBe("Personne McExemple");
  });
  it("garde les particules en minuscules sauf en tête", () => {
    expect(formatPersonName("Personne Exemple des Exemples")).toBe("Personne Exemple des Exemples");
    expect(formatPersonName("des exemples")).toBe("Des Exemples");
    expect(formatPersonName("marie D'exemple")).toBe("Marie d'Exemple");
  });
  it("rend une chaîne vide pour une valeur vide", () => {
    expect(formatPersonName(null)).toBe("");
    expect(formatPersonName("   ")).toBe("");
  });
});
