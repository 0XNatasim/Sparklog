import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fileInMemory } from "./file-in-memory";

describe("fileInMemory", () => {
  it("returns a new in-memory Blob with the same bytes, never the picked File itself", async () => {
    const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3])], "aide.pdf", { type: "application/pdf" });
    const blob = await fileInMemory(file);
    expect(blob).not.toBe(file);
    expect(blob instanceof File).toBe(false);
    expect(blob.type).toBe("application/pdf");
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);
  });

  it("uses the given type, then the file type, then a generic one", async () => {
    expect((await fileInMemory(new File(["x"], "a"), "application/pdf")).type).toBe("application/pdf");
    expect((await fileInMemory(new File(["x"], "a")) ).type).toBe("application/octet-stream");
  });

  it("is used by every upload that sends a picked file as it is", () => {
    const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
    expect(read("../components/ReferencesManager.jsx")).toContain("fileInMemory(file");
    expect(read("./broadcast-upload.js")).toContain("fileInMemory(file");
    expect(read("./accident-files.js")).toContain("fileInMemory(file");
  });
});
