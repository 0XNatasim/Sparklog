// Work-order screenshot reader shared by the employee form and the owner emergency
// timesheet: compress the image in the browser, read it with ocr.space (French engine,
// table mode) and fall back to local tesseract.js, then pull the job fields out of the text.
import { withTimeout } from "./utils";
import { invertGreyBadges } from "./items-image";

export { parseExtractedText, workOrderIssues } from "./work-order-parse";

async function compressImage(file, maxEdge = 1600, quality = 0.7, prepare = null) {
  const url = URL.createObjectURL(file);
  try {
    // A very large image, an odd format, or memory pressure on a phone can make
    // decoding stall forever (onload/onerror never fire). Bound it so the whole
    // evidence flow can't freeze on image prep — fall back to the original file.
    const img = await withTimeout(
      new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error("image_decode_failed"));
        i.src = url;
      }),
      15000
    );
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext("2d");
    context.drawImage(img, 0, 0, w, h);
    if (prepare) {
      try {
        const pixels = context.getImageData(0, 0, w, h);
        prepare(pixels.data, w, h);
        context.putImageData(pixels, 0, 0);
      } catch (error) {
        console.warn("[compressImage] image preparation skipped:", error?.message || error);
      }
    }
    const blob = await withTimeout(
      new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", quality)),
      15000
    );
    // toBlob can hand back null (unsupported/again memory pressure); never upload null.
    return blob || file;
  } catch (error) {
    console.warn("[compressImage] falling back to original file:", error?.message || error);
    return file; // upload the original rather than dead-ending the evidence flow
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function ocrSpaceExtract(file, { overlay = false } = {}) {
  const apiKey = import.meta.env.VITE_OCR_SPACE_API_KEY || "helloworld";
  // Items tab: grey counter badges made dark on light, and a sharper JPEG for the small figures.
  const blob = overlay ? await compressImage(file, 1600, 0.9, invertGreyBadges) : await compressImage(file);
  const fd = new FormData();
  fd.append("file", blob, "job.jpg");
  fd.append("language", "fre");
  fd.append("OCREngine", "2");
  fd.append("scale", "true");
  fd.append("isTable", "true");
  if (overlay) fd.append("isOverlayRequired", "true");

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12000);
  let res;
  try {
    res = await fetch("https://api.ocr.space/parse/image", {
      method: "POST",
      headers: { apikey: apiKey },
      body: fd,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
  if (!res.ok) throw new Error(`ocr.space HTTP ${res.status}`);
  const json = await res.json();
  if (json?.IsErroredOnProcessing) {
    throw new Error(
      Array.isArray(json.ErrorMessage) ? json.ErrorMessage.join("; ") : String(json.ErrorMessage || "ocr.space error")
    );
  }
  const text = (json?.ParsedResults || []).map((r) => r?.ParsedText || "").join("\n");
  if (!text.trim()) throw new Error("ocr.space returned no text");
  if (!overlay) return text;
  return { text, words: overlayWords(json) };
}

// Words with their position (ocr.space TextOverlay), for the Items tab whose wrapped names the plain text puts on
// either side of the « fait/prévu » counter. Missing or odd overlay = no words (the text reading is used).
export function overlayWords(json) {
  const words = [];
  for (const result of json?.ParsedResults || []) {
    for (const line of result?.TextOverlay?.Lines || []) {
      for (const word of line?.Words || []) {
        const left = Number(word?.Left);
        const top = Number(word?.Top);
        const height = Number(word?.Height);
        const width = Number(word?.Width);
        const text = String(word?.WordText || "").trim();
        if (text && [left, top, height, width].every(Number.isFinite) && height > 0) words.push({ text, left, top, height, width });
      }
    }
  }
  return words;
}

// OCR text of a work-order screenshot (never stored; only the parsed fields are used).
export async function extractWorkOrderText(file) {
  try {
    return await ocrSpaceExtract(file);
  } catch (apiErr) {
    console.warn("ocr.space failed, falling back to Tesseract:", apiErr);
    const { default: Tesseract } = await import("tesseract.js");
    const { data: ocr } = await Tesseract.recognize(file, "fra+eng");
    return ocr?.text || "";
  }
}

// Items tab of the work order: the OCR text plus the position of each word (see parseWorkOrderItems).
export async function extractWorkOrderItemsReading(file) {
  try {
    return await ocrSpaceExtract(file, { overlay: true });
  } catch (apiErr) {
    console.warn("ocr.space failed, falling back to Tesseract:", apiErr);
    const { default: Tesseract } = await import("tesseract.js");
    const { data: ocr } = await Tesseract.recognize(file, "fra+eng");
    const words = (ocr?.words || [])
      .filter((word) => word?.text && word?.bbox)
      .map(({ text, bbox }) => ({ text: String(text).trim(), left: bbox.x0, top: bbox.y0, width: bbox.x1 - bbox.x0, height: bbox.y1 - bbox.y0 }))
      .filter((word) => word.text && word.height > 0);
    return { text: ocr?.text || "", words };
  }
}
