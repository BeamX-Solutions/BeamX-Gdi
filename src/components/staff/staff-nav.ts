/** Pure helpers for the staff shell's navigation. */

export type StaffNavId = "overview" | "leads" | "clients" | "audit";

/** Which console page a path belongs to; client pages count as Clients. */
export const activeStaffNav = (path: string): StaffNavId => {
  if (path.startsWith("/staff/overview")) return "overview";
  if (path.startsWith("/staff/leads")) return "leads";
  if (path.startsWith("/staff/audit")) return "audit";
  return "clients";
};

/** Up to two letters for the avatar, from the part of the email before the @. */
export const initials = (email: string): string => {
  const parts = (email.split("@")[0] ?? "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((p) => p !== "");
  const letters =
    parts.length > 1
      ? `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`
      : (parts[0] ?? "").slice(0, 2);
  return letters.toUpperCase() || "?";
};
