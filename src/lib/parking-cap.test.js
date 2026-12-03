import { describe, expect, it } from "vitest";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/20261203120000_0171_parking_paid_cap.sql", "utf8").replace(/^--.*$/gm, "");
const form = fs.readFileSync("src/pages/EmployeeForm.jsx", "utf8");
const field = fs.readFileSync("src/components/employee-form/ParkingReceiptFields.jsx", "utf8");

describe("parking above $20 (paid at most $20 a day)", () => {
  it("the database clamps the paid amount instead of refusing, and keeps what was typed", () => {
    expect(sql).not.toMatch(/raise exception/);
    expect(sql).toMatch(/new\.amount := least\(new\.amount, greatest\(0, 20 - daily_total\)\)/);
    expect(sql).toMatch(/new\.claimed_amount := new\.amount/);
  });
  it("the form no longer refuses an amount above $20", () => {
    expect(form).not.toMatch(/parkingAmountNumber > 20/);
    expect(field).not.toMatch(/max="20"/);
  });
});
