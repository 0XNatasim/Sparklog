import { describe, expect, it } from "vitest";
import { invertGreyBadges } from "./items-image";

// A 200 × 60 light screen with a dark grey badge (40 × 20) holding a white bar (its « figure »).
function screen({ badge = [104, 113, 120] } = {}) {
  const width = 200;
  const height = 60;
  const data = new Uint8ClampedArray(width * height * 4);
  const set = (x, y, [r, g, b]) => data.set([r, g, b, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) set(x, y, [243, 244, 245]);
  for (let y = 20; y < 40; y += 1) for (let x = 20; x < 60; x += 1) set(x, y, badge);
  for (let y = 25; y < 35; y += 1) for (let x = 35; x < 40; x += 1) set(x, y, [255, 255, 255]);
  // Black name text to the right.
  for (let y = 25; y < 35; y += 1) for (let x = 80; x < 120; x += 1) set(x, y, [20, 20, 20]);
  const at = (x, y) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)];
  return { data, width, height, at };
}

describe("invertGreyBadges (Items capture before the OCR)", () => {
  it("turns a grey counter badge into dark figures on white", () => {
    const s = screen();
    expect(invertGreyBadges(s.data, s.width, s.height)).toBe(1);
    expect(s.at(22, 22)).toEqual([255, 255, 255]); // badge background
    expect(s.at(37, 30)).toEqual([0, 0, 0]); // white figure → black
  });

  it("leaves the rest of the screen as it was", () => {
    const s = screen();
    invertGreyBadges(s.data, s.width, s.height);
    expect(s.at(5, 5)).toEqual([243, 244, 245]);
    expect(s.at(100, 30)).toEqual([20, 20, 20]);
  });

  it("does not touch a blue bar", () => {
    const s = screen({ badge: [21, 106, 242] });
    expect(invertGreyBadges(s.data, s.width, s.height)).toBe(0);
    expect(s.at(22, 22)).toEqual([21, 106, 242]);
  });
});
