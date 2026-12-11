import React, { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useT } from "@/lib/use-t";
import { loadHolidayDates } from "@/lib/company-holidays";
import { companyDate } from "@/lib/company-time";
import { weekStartSundayD } from "@/lib/ccq-week";
import { useLanguage } from "@/components/language-provider";
import { DOWNLOAD_SECTIONS, PDF_TYPE, TABLE_FORMATS, downloadKind, downloadWeeks, downloadZipName, loadOvertimeLines, overtimeWorkbook, weekSummaryWorkbook } from "@/lib/downloads-hub";
import { fetchEvidenceEntries, loadWeekEvidence, markEvidenceDownloaded, selectEvidence } from "@/lib/evidence-download";
import { EVIDENCE_ALERT_EVENT } from "@/lib/evidence-alert";
import { buildZip } from "@/lib/zip-store";
import { downloadFile, XLSX_TYPE } from "@/lib/download-file";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { supabase } from "@/supabaseClient";

// Téléchargements: one week, and what to take of it. Tick the sections (all by default) and press « Télécharger » for
// one ZIP, or press the button of a section for that section alone. A spreadsheet asked alone comes as the .xlsx itself.
export default function DownloadsHub() {
  const t = useT();
  const weeks = useMemo(() => downloadWeeks(weekStartSundayD(companyDate()).format("YYYY-MM-DD")), []);
  // Last week by default: the finished week is the one usually downloaded.
  const [weekStart, setWeekStart] = useState(weeks[1]?.start || weeks[0].start);
  const week = weeks.find((item) => item.start === weekStart) || weeks[0];
  const [picked, setPicked] = useState(() => new Set(DOWNLOAD_SECTIONS));
  const [kinds, setKinds] = useState({ overtime: true, parking: true });
  const [onlyNew, setOnlyNew] = useState(false);
  const { language } = useLanguage();
  const locale = language === "en" ? "en-CA" : "fr-CA";
  // Excel or PDF for the two tables (the pictures stay pictures).
  const [format, setFormat] = useState("xlsx");
  // { week, files, done } or { week, error }: what was read for a week; another week shows « Chargement… » until read.
  const [evidenceState, setEvidenceState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadWeekEvidence(supabase, { from: week.start, to: week.end })
      .then((loaded) => { if (!cancelled) setEvidenceState({ week: week.start, ...loaded }); })
      .catch((e) => { if (!cancelled) setEvidenceState({ week: week.start, error: friendlyErrorMessage(e, t, "evidence.download.loadFailed") }); });
    return () => { cancelled = true; };
  }, [week.start, week.end, t]);
  const current = evidenceState?.week === week.start ? evidenceState : null;
  const evidence = current?.files ? current : null;
  const evidenceError = current?.error || "";

  const chosenPictures = useMemo(() => (evidence
    ? selectEvidence(evidence.files, { done: evidence.done, includeDone: !onlyNew, kinds: Object.keys(kinds).filter((kind) => kinds[kind]) })
    : null), [evidence, onlyNew, kinds]);

  const weekLabel = (item) => {
    const tag = item.offset === 0 ? ` · ${t("live.week.current")}` : item.offset === -1 ? ` · ${t("live.week.previous")}` : "";
    return `${t("manager.weekShort")} ${item.number} · ${dayjs(item.start).format("D MMM")} → ${dayjs(item.end).format("D MMM")}${tag}`;
  };

  async function run(sections) {
    if (busy) return;
    const kind = downloadKind(sections);
    if (!kind) return;
    setBusy(true);
    setError("");
    setResult("");
    try {
      const holidayDates = await loadHolidayDates();
      const files = [];
      const notes = [];
      if (sections.includes("summary")) {
        setProgress(t("downloads.progress.summary"));
        files.push(await weekSummaryWorkbook({ weekStart: week.start, holidayDates, t, format, locale, title: `${t("downloads.section.summary")} · ${weekLabel(week)}` }));
      }
      if (sections.includes("overtime")) {
        setProgress(t("downloads.progress.overtime"));
        const { lines, weekStart, weekEnd } = await loadOvertimeLines(supabase, { weekStart: week.start, holidayDates });
        files.push(overtimeWorkbook({ lines, weekStart, weekEnd, t, format, locale, title: `${t("downloads.section.overtime")} · ${weekLabel(week)}` }));
      }
      if (kind !== "zip") {
        downloadFile(files[0].bytes, files[0].name, format === "pdf" ? PDF_TYPE : XLSX_TYPE);
        setResult(t("downloads.done"));
        return;
      }
      let saved = [];
      if (sections.includes("evidence")) {
        const pictures = chosenPictures?.chosen || [];
        const fetched = await fetchEvidenceEntries(supabase, pictures, {
          labels: { overtime: t("evidence.download.fileOvertime"), parking: t("evidence.download.fileParking") },
          folders: { overtime: t("evidence.download.folderOvertime"), parking: t("evidence.download.folderParking") },
          prefix: sections.length > 1 ? `${t("downloads.section.evidence")}/` : "",
          onProgress: (index, total) => setProgress(t("evidence.download.progress", { index: index + 1, total })),
        });
        files.push(...fetched.entries.map((entry) => ({ name: entry.name, bytes: entry.data })));
        saved = fetched.saved;
        notes.push(t("evidence.download.done", { count: fetched.saved.length }));
        if (fetched.skipped) notes.push(t("evidence.download.skipped", { count: fetched.skipped }));
      }
      if (files.length === 0) {
        setResult(t("downloads.nothing"));
        return;
      }
      downloadFile(buildZip(files.map((file) => ({ name: file.name, data: file.bytes }))), downloadZipName(week.number, sections, t), "application/zip");
      if (saved.length) {
        const markError = await markEvidenceDownloaded(supabase, saved);
        if (markError) notes.push(t("evidence.download.markFailed"));
        window.dispatchEvent(new Event(EVIDENCE_ALERT_EVENT));
        setEvidenceState({ week: week.start, ...(await loadWeekEvidence(supabase, { from: week.start, to: week.end })) });
      }
      setResult([t("downloads.done"), ...notes].join(" "));
    } catch (e) {
      setError(friendlyErrorMessage(e, t, "downloads.failed"));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  const toggle = (key) => setPicked((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const selected = DOWNLOAD_SECTIONS.filter((key) => picked.has(key));
  const pictureCount = chosenPictures ? t("downloads.pictures", { count: chosenPictures.chosen.length, done: chosenPictures.alreadyDone }) : (evidenceError || t("common.loading"));

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle>{t("downloads.title")}</CardTitle>
        <CardDescription>{t("downloads.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <label className="grid gap-1 text-sm font-medium">{t("downloads.week")}
          <Select value={week.start} onChange={(event) => { setWeekStart(event.target.value); setResult(""); setError(""); }} disabled={busy}>
            {weeks.map((item) => <option key={item.start} value={item.start}>{weekLabel(item)}</option>)}
          </Select>
        </label>

        <fieldset className="grid gap-1 text-sm">
          <legend className="font-medium">{t("downloads.format.label")}</legend>
          <div className="flex flex-wrap gap-4">
            {TABLE_FORMATS.map((value) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="downloads-format" value={value} checked={format === value} onChange={() => setFormat(value)} disabled={busy} className="h-4 w-4 accent-primary" />
                {t(`downloads.format.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <ul className="grid gap-2">
          {DOWNLOAD_SECTIONS.map((key) => (
            <li key={key} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={picked.has(key)} onChange={() => toggle(key)} disabled={busy} className="h-4 w-4 accent-primary" />
                  {t(`downloads.section.${key}`)}
                </label>
                <Button type="button" size="sm" variant="outline" disabled={busy || (key === "evidence" && !chosenPictures?.chosen.length)} onClick={() => run([key])} aria-label={t("downloads.onlyThis", { section: t(`downloads.section.${key}`) })}>
                  <Download className="mr-1 h-4 w-4" />{t("downloads.onlyThisShort")}
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{key === "evidence" ? pictureCount : t(`downloads.desc.${key}`, { format: t(`downloads.format.${format}`) })}</p>
              {key === "evidence" && (
                <div className="mt-2 flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={kinds.overtime} onChange={() => setKinds((c) => ({ ...c, overtime: !c.overtime }))} disabled={busy} className="h-4 w-4 accent-primary" />{t("evidence.download.kindOvertime")}</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={kinds.parking} onChange={() => setKinds((c) => ({ ...c, parking: !c.parking }))} disabled={busy} className="h-4 w-4 accent-primary" />{t("evidence.download.kindParking")}</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={onlyNew} onChange={(event) => setOnlyNew(event.target.checked)} disabled={busy} className="h-4 w-4 accent-primary" />{t("downloads.onlyNew")}</label>
                </div>
              )}
            </li>
          ))}
        </ul>

        <Button type="button" onClick={() => run(selected)} disabled={busy || selected.length === 0}>
          <Download className="mr-1 h-4 w-4" />{busy ? t("common.working") : t("downloads.start", { count: selected.length })}
        </Button>
        {progress && <p className="text-xs text-muted-foreground" aria-live="polite">{progress}</p>}
        {result && <p className="text-sm font-medium" role="status">{result}</p>}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </CardContent>
    </Card>
  );
}
