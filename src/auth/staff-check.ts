/** Who is staff (spec 0021, AC-1). Pure, so it is tested without a database. */
export type StaffCandidate = {
  readonly email: string;
  readonly emailVerified: boolean;
  readonly isAnonymous: boolean | null;
};

/** A signed up, verified account whose lowercased email is on the list. Pure. */
export const isStaff = (
  candidate: StaffCandidate,
  staffEmails: readonly string[],
): boolean =>
  candidate.isAnonymous !== true &&
  candidate.emailVerified &&
  staffEmails.includes(candidate.email.trim().toLowerCase());
