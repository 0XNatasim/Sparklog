import React, { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { hasShortfall, installedCount, shortfallGap, validMissing, isCancelledBooking, isEmptyProductList, parseWorkOrderItems, shortfallUnanswered, uncountedProducts } from "@/lib/work-order-items";

// First step of Auto-fill for an employee with the « produits installés » option (0181): how to take the capture of
// the Field Service « Items » tab, with an example; then the products read, shown as read (« fait / prévu », a listed
// product not installed is 0/1). No typing and no correction (decision of 2026-12-12): a wrong or unread capture is
// taken again.
// `extractText(file)` = the same OCR as Auto-fill. `onDone({ items, fromCapture, file })` then Auto-fill asks for the Bilan;
// `file` = the capture read (kept 30 days once the job is saved, 0182), or the one given in `initial` when not retaken.
export default function InstalledItemsDialog({ t, open, onOpenChange, extractText, ot = "", initial = null, onDone }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-0">
        {/* Mounted at each opening: starts from the list already read or from the explanation. */}
        {open && <ItemsSteps t={t} extractText={extractText} ot={ot} initial={initial} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function ItemsSteps({ t, extractText, ot, initial, onDone }) {
  const [step, setStep] = useState(initial?.items?.length ? "review" : "how");
  const [items, setItems] = useState(initial?.items || []);
  const [file, setFile] = useState(initial?.file || null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState("");
  // Products named on the capture without their counter (V2.4.411): the capture is taken again.
  const [uncounted, setUncounted] = useState([]);
  const inputRef = useRef(null);

  async function readFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setReading(true);
    setReadError("");
    try {
      const reading = await extractText(file);
      const found = parseWorkOrderItems(reading);
      const missed = uncountedProducts(reading, found);
      setItems(found);
      setUncounted(missed);
      setFile(file);
      // No product: passes with an empty list when the booking is cancelled or the « Produits » list says
      // « Aucune donnée disponible » (owner, 2026-12-14); any other empty capture is retaken.
      setStep(found.length || missed.length ? "review"
        : isCancelledBooking(reading) ? "cancelled"
          : isEmptyProductList(reading) ? "noProducts" : "unread");
    } catch {
      setUncounted([]);
      setReadError(t("items.readFailed"));
      setStep("unread");
    } finally {
      setReading(false);
    }
  }

  // A product read without its EQ code = the capture was badly read: never guessed, never accepted (owner, 2026-12-14).
  // A product named on the capture but not counted would be lost without a word: refused too (owner, 2026-12-15).
  const unknown = items.some((item) => !item.code);
  // Fewer installed than planned (« 9/10 »): the employee says whether a product could not be scanned (owner, 2026-12-16).
  const unanswered = shortfallUnanswered(items);
  const blocked = unknown || uncounted.length > 0 || unanswered;
  // « sync »: how many are missing (1 to planned − done); only one possible = chosen at once.
  const answer = (index, shortfall) => setItems((list) => list.map((item, i) => (i !== index ? item
    : { ...item, shortfall, missing: shortfall === "sync" && shortfallGap(item) === 1 ? 1 : null })));
  const setMissing = (index, missing) => setItems((list) => list.map((item, i) => (i === index ? { ...item, missing } : item)));
  const otNumber = String(ot || "").trim();
  const finish = () => { if (!blocked) onDone({ items, fromCapture: true, file }); };

  const total = installedCount(items);

  return (
    <>
        <DialogHeader className="px-5 pt-5 pb-2">
          <DialogTitle>{t("items.title")}</DialogTitle>
          <p className="text-xs font-medium text-muted-foreground">{t("items.stepOf", { current: 1, total: 2 })}</p>
        </DialogHeader>

        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={readFile} />

        {step === "how" && (
          <>
            <div className="space-y-3 px-5 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">{t("items.intro")}</p>
              <p><span className="font-semibold text-foreground">1.</span> {t("items.how1")}</p>
              <p><span className="font-semibold text-foreground">2.</span> {t("items.how2")}</p>
              <p><span className="font-semibold text-foreground">3.</span> {t("items.how3")}</p>
              <img src="/items-example.webp" alt={t("items.exampleAlt")} className="mx-auto w-full rounded-md border object-contain" style={{ maxHeight: "50vh" }} />
            </div>
            <DialogFooter className="px-5 pb-5 pt-3">
              <Button className="w-full" disabled={reading} onClick={() => inputRef.current?.click()}>
                <Camera className="mr-2 h-4 w-4" />
                {reading ? t("common.extracting") : t("items.choose")}
              </Button>
            </DialogFooter>
          </>
        )}

        {step === "unread" && (
          <>
            <div className="space-y-2 px-5 text-sm">
              <p className="font-medium text-destructive" role="alert">{readError || t("items.nothingRead")}</p>
              <p className="text-muted-foreground">{t("items.nothingReadHint")}</p>
            </div>
            <DialogFooter className="gap-2 px-5 pb-5 pt-3 sm:flex-col sm:space-x-0">
              <Button className="w-full" disabled={reading} onClick={() => inputRef.current?.click()}>
                <Camera className="mr-2 h-4 w-4" />
                {reading ? t("common.extracting") : t("items.retake")}
              </Button>
            </DialogFooter>
          </>
        )}

        {(step === "cancelled" || step === "noProducts") && (
          <>
            <div className="space-y-2 px-5 text-sm">
              <p className="font-medium text-foreground">{t(step === "cancelled" ? "items.cancelled" : "items.noProducts")}</p>
              <p className="text-muted-foreground">{t(step === "cancelled" ? "items.cancelledHint" : "items.noProductsHint")}</p>
            </div>
            <DialogFooter className="gap-2 px-5 pb-5 pt-3 sm:flex-col sm:space-x-0">
              <Button className="w-full" onClick={() => onDone({ items: [], fromCapture: true, file })}>{t("items.next")}</Button>
              <Button variant="outline" className="w-full" disabled={reading} onClick={() => inputRef.current?.click()}>
                {reading ? t("common.extracting") : t("items.retake")}
              </Button>
            </DialogFooter>
          </>
        )}

        {step === "review" && (
          <>
            <div className="space-y-2 px-5">
              <p className="text-sm text-muted-foreground">{t("items.reviewHint")}</p>
              <div className="max-h-[50vh] space-y-1.5 overflow-y-auto">
                {items.map((item, index) => (
                  <div key={`${item.code || item.name}-${index}`} className={`rounded-md border px-2 py-1.5 ${hasShortfall(item) && !item.shortfall ? "border-warning" : ""}`}>
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block font-medium">{item.shownName || item.name}</span>
                      {!item.code && <span className="block text-xs text-destructive">{t("items.unknown")}</span>}
                      {item.done > item.planned && (
                        <span className="block text-xs text-orange-700 dark:text-orange-400">{t("items.notOrdered", { count: item.done - item.planned })}</span>
                      )}
                    </span>
                    <span className={`text-sm font-semibold tabular-nums ${item.done === 0 ? "text-muted-foreground" : ""}`}>{item.done}{item.shortfall === "sync" && validMissing(item) && <span className="text-orange-700 dark:text-orange-400"> +{item.missing}</span>}/{item.planned}</span>
                  </div>
                  {hasShortfall(item) && (
                    <div className="mt-1.5 space-y-1" role="group" aria-label={t("items.shortfallQuestion", { count: item.planned - item.done })}>
                      <p className="text-xs font-medium">{t("items.shortfallQuestion", { count: item.planned - item.done })}</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Button type="button" size="sm" variant={item.shortfall === "sync" ? "default" : "outline"} aria-pressed={item.shortfall === "sync"} className="h-auto whitespace-normal py-1.5 text-xs" onClick={() => answer(index, "sync")}>{t("items.shortfallSync")}</Button>
                        <Button type="button" size="sm" variant={item.shortfall === "ok" ? "default" : "outline"} aria-pressed={item.shortfall === "ok"} className="h-auto whitespace-normal py-1.5 text-xs" onClick={() => answer(index, "ok")}>{t("items.shortfallOk")}</Button>
                      </div>
                      {item.shortfall === "sync" && shortfallGap(item) >= 1 && (
                        <div className="space-y-1">
                          <p className="text-xs font-medium">{t("items.missingQuestion")}</p>
                          <div className="flex flex-wrap gap-1" role="group" aria-label={t("items.missingQuestion")}>
                            {Array.from({ length: shortfallGap(item) }, (_, k) => k + 1).map((n) => (
                              <Button key={n} type="button" size="sm" variant={item.missing === n ? "default" : "outline"} aria-pressed={item.missing === n} className="h-7 min-w-8 px-2 text-xs" onClick={() => setMissing(index, n)}>{n}</Button>
                            ))}
                          </div>
                        </div>
                      )}
                      {item.shortfall === "sync" && validMissing(item) && (
                        <p className="text-xs font-medium text-orange-700 dark:text-orange-400">
                          {t(otNumber ? "items.shortfallSyncHint" : "items.shortfallSyncHintNoOt", { ot: otNumber, total: item.done + item.missing, name: item.shownName || item.name })}
                        </p>
                      )}
                    </div>
                  )}
                  </div>
                ))}
              </div>
              <p className="text-sm font-semibold">{t("items.total", { count: total })}</p>
              {uncounted.map((miss) => (
                <div key={miss.code} className="rounded-md border border-destructive px-2 py-1.5 text-sm">
                  <span className="block font-medium">{miss.name}</span>
                  <span className="block text-xs text-destructive">{t("items.uncounted")}</span>
                </div>
              ))}
              {unknown && <p className="text-sm font-medium text-destructive" role="alert">{t("items.unknownBlock")}</p>}
              {uncounted.length > 0 && <p className="text-sm font-medium text-destructive" role="alert">{t("items.uncountedBlock")}</p>}
              {!unknown && !uncounted.length && unanswered && <p className="text-sm font-medium text-warning" role="status">{t("items.shortfallBlock")}</p>}
            </div>
            <DialogFooter className="gap-2 px-5 pb-5 pt-3 sm:flex-col sm:space-x-0">
              <Button className="w-full" disabled={blocked} onClick={finish}>{t("items.next")}</Button>
              <Button variant="outline" className="w-full" disabled={reading} onClick={() => inputRef.current?.click()}>
                {reading ? t("common.extracting") : t("items.retake")}
              </Button>
            </DialogFooter>
          </>
        )}
    </>
  );
}
