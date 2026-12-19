import { describe, expect, it } from "vitest";
import { statsJob } from "@/lib/field-stats";
import {
  DEFAULT_DEVICE_MINUTES, buildDeviceTime, clientMinutes, parseDeviceMinutes, readDeviceMinutes, saveDeviceMinutes,
} from "@/lib/device-time";

const job = (id, user, arr, fin, ret = 0, date = "2026-12-14") => statsJob({
  id, user_id: user, job_date: date, status: "submitted", ot: "123456", depart: "07:00", arrivee: arr, fin, return_time_minutes: ret,
});
const item = (job_id, code, done) => ({ job_id, user_id: "u", code, name: code, done });
const names = new Map([["u1", "Personne Exemple"], ["u2", "Autre Personne"]]);

describe("clientMinutes", () => {
  it("is Arrival → End minus the billable return", () => {
    expect(clientMinutes(job("a", "u1", "08:00", "09:30", 20))).toBe(70);
  });
  it("is unknown without a valid arrival", () => {
    expect(clientMinutes(job("a", "u1", "", "09:30"))).toBeNull();
  });
});

describe("parseDeviceMinutes", () => {
  it("reads a positive number with a comma", () => {
    expect(parseDeviceMinutes("7,5")).toBe(7.5);
    expect(parseDeviceMinutes("")).toBeNull();
    expect(parseDeviceMinutes("0")).toBeNull();
    expect(parseDeviceMinutes("abc")).toBeNull();
  });
});

describe("reference storage", () => {
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
  it("starts with the owner's CCE figure, then keeps what is typed", () => {
    const s = store();
    expect(readDeviceMinutes(s)).toEqual(DEFAULT_DEVICE_MINUTES);
    saveDeviceMinutes({ EQ000016: 6 }, s);
    expect(readDeviceMinutes(s)).toEqual({ EQ000016: 6 });
  });
});

describe("buildDeviceTime", () => {
  const jobs = [
    job("j1", "u1", "08:00", "09:00"),            // 60 min, 10 thermostats
    job("j2", "u1", "10:00", "10:40"),            // 40 min, CCE + probe
    job("j3", "u2", "08:00", "10:00", 30),        // 90 min, 5 thermostats + gateway + CCE
    job("j4", "u2", "11:00", "11:30"),            // no Items list: ignored
  ];
  const items = [
    item("j1", "EQ000016", 10),
    item("j2", "EQ000026", 1), item("j2", "EQ000031", 1),
    item("j3", "EQ000016", 5), item("j3", "EQ000017", 1), item("j3", "EQ000026", 1), item("j3", "EQ000052", 0),
  ];

  it("measures minutes per thermostat on thermostat-only jobs", () => {
    const r = buildDeviceTime({ jobs, items, names });
    expect(r.rows.map((row) => row.id).sort()).toEqual(["j1", "j2", "j3"]);
    expect(r.perThermostat).toBe(6);
    const j1 = r.rows.find((row) => row.id === "j1");
    expect(j1.perThermostat).toBe(6);
    const j3 = r.rows.find((row) => row.id === "j3");
    expect(j3.perThermostat).toBeNull();
    expect(j3.client).toBe(90);
    expect(j3.installed.map((d) => d.code)).not.toContain("EQ000052"); // 0/1 = not installed
  });

  it("counts a CCE with its probe as alone", () => {
    const r = buildDeviceTime({ jobs, items, names });
    const cce = r.devices.find((d) => d.code === "EQ000026");
    expect(cce).toMatchObject({ done: 2, jobs: 2, aloneJobs: 1, perDevice: 40 });
  });

  it("gives an expected time only when every device has a reference", () => {
    const refs = { EQ000016: 5, EQ000026: 15, EQ000031: 5 };
    const r = buildDeviceTime({ jobs, items, names, refs });
    expect(r.rows.find((row) => row.id === "j1")).toMatchObject({ expected: 50, gap: 10 });
    expect(r.rows.find((row) => row.id === "j2")).toMatchObject({ expected: 20, gap: 20 });
    expect(r.rows.find((row) => row.id === "j3").expected).toBeNull(); // gateway has no reference
    const u1 = r.employees.find((e) => e.userId === "u1");
    expect(u1).toMatchObject({ name: "Personne Exemple", jobs: 2, thermostats: 10, perThermostat: 6 });
    expect(u1.pace).toBeCloseTo(100 / 70);
  });
});
