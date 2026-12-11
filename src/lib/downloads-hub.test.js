import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { DOWNLOAD_SECTIONS, downloadKind, downloadWeeks, downloadZipName } from "./downloads-hub";

const t = (key, vars = {}) => ({
  "downloads.zipFile": `téléchargements Sem${vars.week}`,
  "evidence.download.zipFile": `justificatifs Sem${vars.week}`,
}[key] || key);

describe("downloads hub", () => {
  it("offers this week and the twelve before it, newest first, Sunday → Saturday", () => {
    const weeks = downloadWeeks("2026-12-06");
    expect(weeks).toHaveLength(13);
    expect(weeks[0]).toMatchObject({ start: "2026-12-06", end: "2026-12-12", offset: 0 });
    expect(weeks[1]).toMatchObject({ start: "2026-11-29", end: "2026-12-05", offset: -1 });
    expect(weeks[12].start).toBe("2026-09-13");
    expect(weeks.every((w) => Number.isInteger(w.number))).toBe(true);
  });

  it("gives a spreadsheet alone as itself, everything else as one ZIP", () => {
    expect(downloadKind(["summary"])).toBe("summary");
    expect(downloadKind(["overtime"])).toBe("overtime");
    expect(downloadKind(["evidence"])).toBe("zip");
    expect(downloadKind(["summary", "overtime"])).toBe("zip");
    expect(downloadKind([...DOWNLOAD_SECTIONS])).toBe("zip");
    expect(downloadKind([])).toBeNull();
  });

  it("names the ZIP after the week, justificatifs alone keep their usual name", () => {
    expect(downloadZipName(49, ["summary", "evidence"], t)).toBe("téléchargements Sem49.zip");
    expect(downloadZipName(49, ["evidence"], t)).toBe("justificatifs Sem49.zip");
  });
});
