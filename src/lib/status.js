// Status badge mapping: saved / updated = blue (info), submitted=teal (success),
// approved=neutral/black, returned (sent back for correction) = amber (warning). Not "default": the primary colour
// is the action green, and a draft must not look like a finished step.
export function statusBadgeVariant(status) {
  switch (status) {
    case "saved":
      return "info";
    case "submitted":
      return "success";
    case "approved":
      return "neutral";
    case "updated":
      return "info";
    case "returned":
      return "warning";
    default:
      return "secondary";
  }
}

// « updated » means two things (migration 0183): the employee edited the job (« Mis à jour ») or a manager sent it
// back for correction and the employee has not corrected it yet (« À mettre à jour », jobs.correction_requested_at).
// Returns the key used for the label (`status.<key>`) and the badge colour.
export function jobStatusKey(job) {
  const status = job?.status || "saved";
  return status === "updated" && job?.correction_requested_at ? "returned" : status;
}
