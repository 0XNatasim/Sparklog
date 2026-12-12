import React, { useMemo, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EQUIPMENT_NAMES } from "@/lib/equipment-names";
import { installedCount, manualItemChoices, parseWorkOrderItems } from "@/lib/work-order-items";

// First step of Auto-fill for an employee with the « produits installés » option (0181): how to take the capture of
// the Field Service « Items » tab, with an example; then the products read, whose installed quantity the employee
// can correct. When nothing can be read: take it again, or type the list (from_capture = false).
// `extractText(file)` = the same OCR as Auto-fill. `onDone({ items, fromCapture })` then Auto-fill asks for the Bilan.
export default function InstalledItemsDialog({ t, open, onOpenChange, extractText, initial = null, onDone }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-0">
        {/* Mounted at each opening: starts from the list already given (to correct it) or from the explanation. */}
        {open && <ItemsSteps t={t} extractText={extractText} initial={initial} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function ItemsSteps({ t, extractText, initial, onDone }) {
  const [step, setStep] = useState(initial?.items?.length ? "review" : "how");
  const [items, setItems] = useState(initial?.items || []);
  const [fromCapture, setFromCapture] = useState(initial?.fromCapture !== false);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState("");
  const inputRef = useRef(null);
  const choices = useMemo(() => manualItemChoices(EQUIPMENT_NAMES), []);


  async function readFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setReading(true);
    setReadError("");
    try {
      const found = parseWorkOrderItems(await extractText(file));
      setItems(found);
      setFromCapture(true);
      setStep(found.length ? "review" : "unread");
    } catch {
      setReadError(t("items.readFailed"));
      setStep("unread");
    } finally {
      setReading(false);
    }
  }

  const typeList = () => {
    setItems(choices.map((choice) => ({ code: choice.code, name: choice.name, shownName: choice.name, done: 0, planned: 0 })));
    setFromCapture(false);
    setStep("review");
  };

  const setDone = (index, value) => {
    const done = value === "" ? "" : Math.max(0, Math.min(999, Math.round(Number(value) || 0)));
    setItems((current) => current.map((item, i) => (i === index ? { ...item, done, planned: fromCapture ? item.planned : done } : item)));
  };

  const finish = () => {
    const clean = items
      .map((item) => ({ ...item, done: Number(item.done) || 0 }))
      .filter((item) => fromCapture || item.done > 0);
    onDone({ items: clean, fromCapture });
  };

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
              <Button variant="outline" className="w-full" disabled={reading} onClick={typeList}>{t("items.typeList")}</Button>
            </DialogFooter>
          </>
        )}

        {step === "review" && (
          <>
            <div className="space-y-2 px-5">
              <p className="text-sm text-muted-foreground">{t(fromCapture ? "items.reviewHint" : "items.typeHint")}</p>
              <div className="max-h-[50vh] space-y-1.5 overflow-y-auto">
                {items.map((item, index) => (
                  <label key={`${item.code || item.name}-${index}`} className="flex items-center gap-2 rounded-md border px-2 py-1.5">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block font-medium">{item.shownName || item.name}</span>
                      {fromCapture && <span className="block text-xs text-muted-foreground">{t("items.planned", { count: item.planned })}{!item.code && ` · ${t("items.unknown")}`}</span>}
                    </span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="999"
                      className="h-9 w-16 text-right"
                      aria-label={t("items.installedOf", { name: item.shownName || item.name })}
                      value={item.done}
                      onChange={(e) => setDone(index, e.target.value)}
                    />
                  </label>
                ))}
              </div>
              <p className="text-sm font-semibold">{t("items.total", { count: total })}</p>
            </div>
            <DialogFooter className="gap-2 px-5 pb-5 pt-3 sm:flex-col sm:space-x-0">
              <Button className="w-full" disabled={!fromCapture && total === 0} onClick={finish}>{t("items.next")}</Button>
              <Button variant="outline" className="w-full" disabled={reading} onClick={() => inputRef.current?.click()}>
                {reading ? t("common.extracting") : t("items.retake")}
              </Button>
            </DialogFooter>
          </>
        )}
    </>
  );
}
