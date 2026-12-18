// Items tab capture: the « fait/prévu » counter of a grey bar is white on a dark grey badge (« 5/6 », « 0/1 »), and the
// OCR misses it now and then (a grey « 6/8 », then a grey « 0/1 », owner captures of 2026-12-15) while the blue bar's
// counter is always read. Before the OCR, each dark grey badge is turned into dark text on a light background (its box
// becomes white and its figures black); nothing else in the image changes. Pure function on RGBA pixels (ImageData.data), in place.

const isBadgeGrey = (r, g, b) => r >= 70 && r <= 150 && Math.abs(r - g) < 25 && Math.abs(g - b) < 25 && Math.abs(r - b) < 30;

export function invertGreyBadges(data, width, height) {
  const size = width * height;
  const mask = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) {
    const p = i * 4;
    if (isBadgeGrey(data[p], data[p + 1], data[p + 2])) mask[i] = 1;
  }
  const seen = new Uint8Array(size);
  const stack = new Int32Array(size);
  const boxes = [];
  for (let start = 0; start < size; start += 1) {
    if (!mask[start] || seen[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let count = 0;
    let x0 = width;
    let x1 = 0;
    let y0 = height;
    let y1 = 0;
    while (top) {
      const i = stack[--top];
      count += 1;
      const x = i % width;
      const y = (i - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1];
      for (const n of next) {
        if (n >= 0 && mask[n] && !seen[n]) {
          seen[n] = 1;
          stack[top++] = n;
        }
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    // A badge: a filled box (its white figures are the holes), about 9 % of the screen wide, wider than tall.
    if (count >= 0.5 * w * h && w >= 0.03 * width && w <= 0.2 * width && h >= 0.015 * width && w >= h && w <= 4 * h) {
      boxes.push({ x0, x1, y0, y1 });
    }
  }
  // In the box: the grey becomes white, the light figures black. A light pixel counts as a figure only with grey on
  // both sides on its row (the rounded corners of the badge stay light).
  for (const { x0, x1, y0, y1 } of boxes) {
    for (let y = y0; y <= y1; y += 1) {
      const row = y * width;
      let first = -1;
      let last = -1;
      for (let x = x0; x <= x1; x += 1) {
        if (mask[row + x]) {
          if (first < 0) first = x;
          last = x;
        }
      }
      for (let x = x0; x <= x1; x += 1) {
        const p = (row + x) * 4;
        let value;
        if (mask[row + x]) value = 255;
        else if (x > first && x < last) value = Math.round(255 - (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]));
        else continue;
        data[p] = data[p + 1] = data[p + 2] = value;
      }
    }
  }
  return boxes.length;
}
