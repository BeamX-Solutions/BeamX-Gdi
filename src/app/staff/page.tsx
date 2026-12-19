import Link from "next/link";
import { SearchIcon } from "lucide-react";
import {
  EmptyState,
  PageHeader,
  Panel,
  table,
} from "@/components/page/page-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/components/staff/staff-format";
import * as staffQueries from "@/db/queries/staff";
import { currentStaff } from "./guard";

// Staff data is read fresh on every visit (spec 0021, AC-10), so the page blocks by design.
export const instant = false;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined): string =>
  typeof v === "string" ? v : "";

/** Find a client by the start of their email or name (spec 0021, AC-2). */
export default async function StaffSearchPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  await currentStaff();
  const params = await searchParams;
  const q = one(params.q);
  const term = staffQueries.searchTerm(q);
  const result = term
    ? await staffQueries.searchClients(term, one(params.cursor) || undefined)
    : null;

  return (
    <>
      <PageHeader
        title="Clients"
        description="Find a client by the start of their email or name. Opening one is recorded in the audit log."
      />
      <Panel
        flush
        title={
          <form
            action="/staff"
            className="flex w-full max-w-xl gap-2 py-2"
            role="search"
          >
            <label htmlFor="staff-search" className="sr-only">
              Email or name
            </label>
            <div className="relative min-w-0 flex-1">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="staff-search"
                name="q"
                defaultValue={q}
                placeholder="Email or name"
                autoComplete="off"
                className="pl-9"
              />
            </div>
            <Button type="submit">Search</Button>
          </form>
        }
      >
        {q === "" ? (
          <EmptyState>Search to see clients.</EmptyState>
        ) : term === null ? (
          <EmptyState>Type at least 2 characters.</EmptyState>
        ) : result && !result.ok ? (
          <EmptyState>That page link is out of date. Search again.</EmptyState>
        ) : result?.ok && result.value.items.length === 0 ? (
          <EmptyState>No clients match.</EmptyState>
        ) : result?.ok ? (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.head}>
                <tr className={table.headRow}>
                  <th className={table.th}>Email</th>
                  <th className={table.th}>Name</th>
                  <th className={table.th}>Signed up</th>
                  <th className={table.thNum}>Credits</th>
                </tr>
              </thead>
              <tbody>
                {result.value.items.map((c) => (
                  <tr key={c.id} className={table.row}>
                    <td className={table.cell}>
                      <Link
                        href={`/staff/clients/${c.id}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {c.email}
                      </Link>
                    </td>
                    <td className={table.cell}>{c.name}</td>
                    <td className={`${table.cell} whitespace-nowrap`}>
                      {formatDay(c.createdAt)}
                    </td>
                    <td className={table.num}>{c.balance ?? "None"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>
      {result?.ok && result.value.next ? (
        <Link
          href={`/staff?q=${encodeURIComponent(q)}&cursor=${result.value.next}`}
          className="inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          More results
        </Link>
      ) : null}
    </>
  );
}
