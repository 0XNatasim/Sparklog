import { describe, expect, it } from "vitest";
import { ANOMALY_LIMITS, anomaliesForJobs, anomalyLimitsFromSettings, detectJobAnomalies, isClientOt, isRedAnomaly, mealMissingAnomalies } from "./job-anomalies";

const job = (id, depart, fin, extra = {}) => ({
  id, user_id: "u1", job_date: "2026-09-24", status: "submitted", ot: "OT-1", depart, fin, km_total: 20, ...extra,
});
const types = (anomalies) => anomalies.map((anomaly) => anomaly.type);

describe("detectJobAnomalies", () => {
  it("reports a duplicate entry once, not also as an overlap", () => {
    const anomalies = detectJobAnomalies([job("a", "08:00", "12:00"), job("b", "08:00", "12:00", { ot: " ot-1 " })]);
    expect(types(anomalies)).toEqual(["duplicate"]);
    expect(anomalies[0].jobIds).toEqual(["a", "b"]);
  });

  it("measures overlap on resolved instants and lists the submitted job first", () => {
    const anomalies = detectJobAnomalies([
      job("approved", "08:00", "12:00", { status: "approved", started_at: "2026-09-24T12:00:00Z", ended_at: "2026-09-24T16:00:00Z" }),
      job("late", "11:30", "15:00", { ot: "OT-2", started_at: "2026-09-24T15:30:00Z", ended_at: "2026-09-24T19:00:00Z" }),
    ]);
    expect(anomalies).toEqual([expect.objectContaining({ type: "overlap", minutes: 30, jobIds: ["late", "approved"] })]);
  });

  it("accepts back-to-back jobs and ignores drafts", () => {
    expect(detectJobAnomalies([
      job("a", "08:00", "12:00"),
      job("b", "12:00", "16:00", { ot: "OT-2" }),
      job("draft", "09:00", "10:00", { ot: "OT-3", status: "saved" }),
    ])).toEqual([]);
  });

  it("flags overtime without evidence, a long day and high kilometres", () => {
    const anomalies = detectJobAnomalies([
      job("a", "05:00", "12:00"),
      job("b", "12:00", "18:30", { ot: "OT-2", km_total: 320 }),
    ]);
    expect(types(anomalies).sort()).toEqual(["high_km", "long_day", "out_of_hours", "overtime_no_evidence"]);
    expect(anomalies.find((anomaly) => anomaly.type === "long_day").minutes).toBe(13.5 * 60);
    expect(anomalies.find((anomaly) => anomaly.type === "high_km")).toMatchObject({ km: 320, jobIds: ["b"] });
  });

  it("does not flag overtime when any job of the day carries the evidence", () => {
    expect(detectJobAnomalies([
      job("a", "07:00", "12:00", { overtime_evidence_captured: true }),
      job("b", "12:00", "16:30", { ot: "OT-2" }),
    ])).toEqual([]);
  });

  it("skips anomalies where every job is already approved", () => {
    expect(detectJobAnomalies([
      job("a", "08:00", "12:00", { status: "approved" }),
      job("b", "08:00", "12:00", { status: "approved" }),
    ])).toEqual([]);
  });

  it("keeps employees and dates apart", () => {
    expect(detectJobAnomalies([
      job("a", "08:00", "12:00"),
      job("b", "08:00", "12:00", { user_id: "u2" }),
      job("c", "08:00", "12:00", { job_date: "2026-09-25" }),
    ])).toEqual([]);
  });
});

describe("configurable limits", () => {
  it("uses the manager's thresholds and falls back to the defaults", () => {
    const jobs = [job("a", "07:00", "17:30", { km_total: 250, overtime_evidence_captured: true })];
    expect(types(detectJobAnomalies(jobs))).toEqual(["long_job"]); // 10 h 30 > 10 h, like the Sheet
    const strict = anomalyLimitsFromSettings({ anomaly_long_day_minutes: 600, anomaly_high_km: 200 });
    expect(types(detectJobAnomalies(jobs, strict)).sort()).toEqual(["high_km", "long_day", "long_job"]);
    expect(anomalyLimitsFromSettings({})).toEqual(ANOMALY_LIMITS);
    expect(anomalyLimitsFromSettings({ anomaly_long_day_minutes: 0, anomaly_high_km: "abc" })).toEqual(ANOMALY_LIMITS);
  });
});

describe("anomaliesForJobs", () => {
  it("keeps the anomalies touching a batch", () => {
    const anomalies = detectJobAnomalies([job("a", "08:00", "12:00"), job("b", "08:00", "12:00")]);
    expect(anomaliesForJobs(anomalies, ["b"])).toHaveLength(1);
    expect(anomaliesForJobs(anomalies, ["z"])).toHaveLength(0);
  });
});

describe("mealMissingAnomalies", () => {
  const longDay = [job("a", "05:00", "12:00", { km_total: 0 }), job("b", "12:00", "16:30", { ot: "OT-2", km_total: 0 })]; // 11 h 30
  it("flags a submitted long day without a supper claim", () => {
    expect(mealMissingAnomalies(longDay, [], new Map())).toEqual([expect.objectContaining({ type: "meal_missing", userId: "u1", jobIds: ["a", "b"] })]);
  });
  it("stays quiet when a claim exists, the day is short, or the day is not submitted", () => {
    expect(mealMissingAnomalies(longDay, [{ user_id: "u1", job_date: "2026-09-24" }], new Map())).toEqual([]);
    expect(mealMissingAnomalies([job("a", "08:00", "16:00")], [], new Map())).toEqual([]);
    expect(mealMissingAnomalies(longDay.map((j) => ({ ...j, status: "saved" })), [], new Map())).toEqual([]);
  });
});

describe("route checks (same as the Stats tab of the Google Sheet)", () => {
  const withRoute = (arrivee, km_aller, extra = {}) => detectJobAnomalies([job("a", "07:05", "07:34", { ot: "OT-265962", arrivee, km_aller, km_retour: 0, ...extra })]);

  it("flags an impossible speed on the outbound trip only", () => {
    const [speed] = withRoute("07:10", 13);
    expect(speed).toMatchObject({ type: "speed", speed: 156, km: 13 });
    expect(withRoute("07:10", 5)).toEqual([]); // 60 km/h
  });
  it("does not blame the billable return: its km are not counted in the speed", () => {
    expect(withRoute("07:15", 15, { km_retour: 33, return_time_minutes: 30 })).toEqual([]);
  });
  it("flags an arrival outside Départ → Fin, route without km and km without route", () => {
    expect(types(withRoute("08:00", 3))).toEqual(["arrival_outside"]);
    expect(types(detectJobAnomalies([job("b", "07:00", "10:00", { arrivee: "07:40", km_aller: 0 })]))).toEqual(["route_no_km"]);
    expect(types(detectJobAnomalies([job("c", "07:00", "10:00", { arrivee: "07:00", km_aller: 25 })]))).toEqual(["km_no_route"]);
  });
  it("flags in red a job with 0 minute at the client (Arrivée = Fin)", () => {
    const [zero] = detectJobAnomalies([job("z", "08:00", "08:40", { ot: "270001", arrivee: "08:40", km_aller: 20 })]);
    expect(zero).toMatchObject({ type: "zero_on_site", ot: "270001", arrivee: "08:40", jobIds: ["z"] });
    expect(isRedAnomaly(zero)).toBe(true);
    expect(types(detectJobAnomalies([job("y", "08:00", "08:40", { ot: "270001", arrivee: "08:39", km_aller: 20 })]))).toEqual(["short_on_site"]);
    // Night job: Fin after midnight, arrival at the same clock time.
    expect(types(detectJobAnomalies([job("n", "23:00", "00:30", { shift: "EQ3", ot: "270002", arrivee: "00:30", km_aller: 10 })]))).toEqual(["zero_on_site"]);
    expect(isRedAnomaly({ type: "speed" })).toBe(false);
  });
  it("flags a client job under 15 min at the client (orange), not an internal OT", () => {
    const [short] = detectJobAnomalies([job("s", "08:00", "08:40", { ot: "270003", arrivee: "08:26", km_aller: 10 })]);
    expect(short).toMatchObject({ type: "short_on_site", ot: "270003", minutes: 14 });
    expect(isRedAnomaly(short)).toBe(false);
    expect(types(detectJobAnomalies([job("t", "08:00", "08:40", { ot: "270003", arrivee: "08:25", km_aller: 10 })]))).toEqual([]);
    expect(types(detectJobAnomalies([job("u", "08:00", "08:40", { ot: "Entrepôt", arrivee: "08:30", km_aller: 10 })]))).toEqual([]);
  });
  it("flags « KM sans route » from 5 km", () => {
    expect(types(detectJobAnomalies([job("k", "07:00", "10:00", { arrivee: "07:00", km_aller: 5 })]))).toEqual(["km_no_route"]);
    expect(types(detectJobAnomalies([job("l", "07:00", "10:00", { arrivee: "07:00", km_aller: 4 })]))).toEqual([]);
  });
  it("checks the billable return: km without minutes, minutes without km, impossible speed", () => {
    const one = (extra) => types(detectJobAnomalies([job("r", "08:00", "10:00", { arrivee: "08:20", km_aller: 15, ...extra })]));
    expect(one({ km_retour: 12, return_time_minutes: 0 })).toEqual(["return_km_no_time"]);
    expect(one({ km_retour: 0, return_time_minutes: 20 })).toEqual(["return_time_no_km"]);
    const [speed] = detectJobAnomalies([job("r", "08:00", "10:00", { arrivee: "08:20", km_aller: 15, km_retour: 60, return_time_minutes: 20 })]);
    expect(speed).toMatchObject({ type: "return_speed", speed: 180, km: 60, minutes: 20 });
    expect(one({ km_retour: 30, return_time_minutes: 20 })).toEqual([]); // 90 km/h
  });
  it("says nothing without an arrival time", () => {
    expect(withRoute(undefined, 99)).toEqual([]);
  });
  it("does not check the speed under 5 min of route (rounded clock times)", () => {
    expect(withRoute("07:06", 40)).toEqual([]); // 1 min
    expect(withRoute("07:09", 40)).toEqual([]); // 4 min
    expect(types(withRoute("07:10", 40))).toEqual(["speed"]); // 5 min: checked
  });
  it("does not check the speed on an internal OT without a work-order number", () => {
    for (const ot of ["Entrepôt", "Inventaire entrepot", "FORMATION HILO EMBAUCHE", "MEETING INTERNE MESSIER", "PAUSE SÉCURITÉ", "CONTREMAÎTRE", ""]) {
      expect(withRoute("07:15", 40, { ot })).toEqual([]);
    }
    expect(types(withRoute("07:15", 40, { ot: "265962" }))).toEqual(["speed"]);
  });
  it("tells a client work order from an internal one", () => {
    expect(isClientOt("OT-265962")).toBe(true);
    expect(isClientOt("265962")).toBe(true);
    expect(isClientOt("Entrepôt")).toBe(false);
    expect(isClientOt(null)).toBe(false);
  });
});

describe("hours outside 6:00–18:00 on a day sheet", () => {
  const outside = (...jobs) => detectJobAnomalies(jobs).filter((a) => a.type === "out_of_hours");

  it("flags a start before 6:00 or an end after 18:00, once per day, with the times", () => {
    expect(outside(job("a", "05:59", "08:00"), job("b", "08:00", "12:00", { ot: "OT-2" }), job("c", "17:00", "18:01", { ot: "OT-3" })))
      .toEqual([expect.objectContaining({ jobIds: ["a", "c"], times: "05:59–08:00, 17:00–18:01" })]);
  });

  it("accepts exactly 6:00 and 18:00", () => {
    expect(outside(job("a", "06:00:00", "09:00:00"), job("b", "15:00:00", "18:00:00", { ot: "OT-2" }))).toEqual([]);
  });

  it("leaves a day with an overtime proof, but not a sheet that crosses midnight", () => {
    expect(outside(job("a", "07:00", "18:30", { overtime_evidence_captured: true }))).toEqual([]);
    expect(outside(job("a", "19:35", "04:00", { overtime_evidence_captured: true }))).toHaveLength(1);
  });

  it("leaves a sheet the manager marked evening, night, shifted or off-schedule, and approved days", () => {
    for (const shift of ["EQ2", "EQ3", "DEPL", "HORS"]) expect(outside(job("a", "16:00", "23:00", { shift }))).toEqual([]);
    expect(outside(job("a", "16:00", "23:00", { shift: "JOUR" }))).toHaveLength(1);
    expect(outside(job("a", "16:00", "23:00", { status: "approved" }))).toEqual([]);
  });
});
