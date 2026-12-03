// Private follow-up note on an absence (table time_off_follow_up, managers only, 0170).
import { supabase } from "../supabaseClient";

export const FOLLOW_UP_MAX = 2000;

export const cleanFollowUp = (text) => String(text || "").trim().slice(0, FOLLOW_UP_MAX);

// Map time_off_id -> note. A missing table (migration not applied) = no notes, never an error.
export async function fetchFollowUps(client = supabase) {
  const { data, error } = await client.from("time_off_follow_up").select("time_off_id, note").limit(5000);
  if (error) return new Map();
  return new Map((data || []).map((r) => [r.time_off_id, r.note]));
}

// Empty text removes the note; otherwise creates or replaces it.
export async function saveFollowUp(timeOffId, text, client = supabase) {
  const note = cleanFollowUp(text);
  if (!note) {
    const { error } = await client.from("time_off_follow_up").delete().eq("time_off_id", timeOffId);
    return { error };
  }
  const { error } = await client.from("time_off_follow_up").upsert({ time_off_id: timeOffId, note }, { onConflict: "time_off_id" });
  return { error };
}
