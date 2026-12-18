/**
 * Which accounts the staff overview and leads leave out (spec 0022, AC-2): staff on
 * `STAFF_EMAILS`, and emails on a domain in `METRICS_EXCLUDE_DOMAINS`. `isExcluded` is
 * pure; `includedUser` is the same rule as SQL, so a query never counts what the page
 * would hide. Both take the lists as arguments (callers pass `env`), so this file stays
 * pure and unit tested without the env.
 */
import { sql, type SQL } from "drizzle-orm";

/** The domain after the last `@`, lowercased. Pure. */
export const emailDomain = (email: string): string =>
  email.trim().toLowerCase().split("@").at(-1) ?? "";

/** True when an account with this email is left out. Pure. */
export const isExcluded = (
  email: string,
  staffEmails: readonly string[],
  domains: readonly string[],
): boolean => {
  const lower = email.trim().toLowerCase();
  return staffEmails.includes(lower) || domains.includes(emailDomain(lower));
};

const list = (values: readonly string[]): SQL =>
  sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  );

/**
 * SQL that is true when the email `column` belongs to an account the pages count.
 * A null email (no user row, a deleted account) counts (AC-2).
 */
export const includedEmail = (
  column: SQL,
  staffEmails: readonly string[],
  domains: readonly string[],
): SQL => {
  const parts: SQL[] = [];
  if (staffEmails.length > 0)
    parts.push(sql`lower(${column}) NOT IN (${list(staffEmails)})`);
  if (domains.length > 0)
    parts.push(
      sql`substring(lower(${column}) from '@([^@]*)$') NOT IN (${list(domains)})`,
    );
  return parts.length === 0
    ? sql`TRUE`
    : sql`(${column} IS NULL OR (${sql.join(parts, sql` AND `)}))`;
};
