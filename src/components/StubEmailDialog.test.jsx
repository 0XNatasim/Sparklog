// @vitest-environment jsdom
import React from "react";
import dayjs from "dayjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ rpc: null, invoke: null, confirm: null }));
vi.mock("@/supabaseClient", () => ({ supabase: { rpc: (...a) => h.rpc(...a), functions: { invoke: (...a) => h.invoke(...a) } } }));
vi.mock("@/components/ConfirmDialog", () => ({ useConfirmDialog: () => [h.confirm, null] }));
const { default: StubEmailDialog } = await import("./StubEmailDialog");

const week = { key: "2026-12-19", weekNo: 52, start: dayjs("2026-12-13"), end: dayjs("2026-12-19") };
const person = (id, over = {}) => ({ user_id: id, full_name: `Personne ${id}`, email: `${id}@example.com`, deliverable: true, status: null, last_sent_at: null, changed: false, talon: {}, ...over });

function setup({ account, rows }) {
  h.confirm = vi.fn(async () => true);
  h.rpc = vi.fn(async (name) => ({ data: name === "stub_email_account" ? (account ? [account] : []) : name === "stub_email_week" ? rows : true, error: null }));
  h.invoke = vi.fn(async (_n, { body }) => ({ data: { ok: true, sent_to: "moi@example.com", results: (body.user_ids || []).map((user_id) => ({ user_id, status: "sent", code: null })) } }));
  render(<StubEmailDialog week={week} employer={{}} onClose={() => {}} />);
}
afterEach(cleanup);

describe("StubEmailDialog", () => {
  it("asks for the Gmail address first, and saves it", async () => {
    setup({ account: null, rows: [person("a")] });
    fireEvent.change(await screen.findByLabelText("Adresse Gmail"), { target: { value: "paie@example.com" } });
    fireEvent.change(screen.getByLabelText(/16 lettres/), { target: { value: "abcd efgh ijkl mnop" } });
    fireEvent.click(screen.getByText("Connecter"));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("set_stub_email_account", { p_address: "paie@example.com", p_password: "abcd efgh ijkl mnop" }));
    expect(screen.getByText("Envoyer 1 talon(s)").disabled).toBe(true);
  });

  it("keeps the real sending closed until a test went out", async () => {
    setup({ account: { address: "paie@example.com", tested_at: null }, rows: [person("a")] });
    expect((await screen.findByText("Envoyer 1 talon(s)")).disabled).toBe(true);
    fireEvent.click(screen.getByText("M'envoyer un test"));
    expect(await screen.findByText(/Test envoyé à moi@example.com/)).toBeTruthy();
    expect(h.invoke.mock.calls[0][1].body).toEqual({ action: "test" });
  });

  it("sends only to those who have not received theirs and are checked", async () => {
    setup({
      account: { address: "paie@example.com", tested_at: "2026-12-28T12:00:00Z" },
      rows: [person("a"), person("b", { status: "sent", last_sent_at: "2026-12-28T12:00:00Z" }), person("c", { deliverable: false, email: "" }), person("d")],
    });
    fireEvent.click(await screen.findByLabelText("Personne d"));
    fireEvent.click(screen.getByText("Envoyer 1 talon(s)"));
    expect(await screen.findByText("1 talon(s) envoyé(s) sur 1.")).toBeTruthy();
    expect(h.invoke.mock.calls[0][1].body).toEqual({ action: "send", period_end: "2026-12-19", user_ids: ["a"], resend: false });
  });

  it("sends nothing without the confirmation", async () => {
    setup({ account: { address: "paie@example.com", tested_at: "x" }, rows: [person("a")] });
    h.confirm.mockResolvedValue(false);
    fireEvent.click(await screen.findByText("Envoyer 1 talon(s)"));
    await waitFor(() => expect(h.confirm).toHaveBeenCalled());
    expect(h.invoke).not.toHaveBeenCalled();
  });
});
