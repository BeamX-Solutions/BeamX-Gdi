import Link from "next/link";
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
      <h1 className="text-2xl font-semibold">Clients</h1>
      <form action="/staff" className="flex max-w-lg gap-2" role="search">
        <label htmlFor="staff-search" className="sr-only">
          Email or name
        </label>
        <Input
          id="staff-search"
          name="q"
          defaultValue={q}
          placeholder="Email or name"
          autoComplete="off"
        />
        <Button type="submit">Search</Button>
      </form>
      {q !== "" && term === null ? (
        <p className="text-sm text-muted-foreground">
          Type at least 2 characters.
        </p>
      ) : null}
      {result && !result.ok ? (
        <p className="text-sm text-muted-foreground">
          That page link is out of date. Search again.
        </p>
      ) : null}
      {result?.ok ? (
        result.value.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No clients match.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th className="px-4 py-2 font-medium">Email</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Signed up</th>
                  <th className="px-4 py-2 text-right font-medium">Credits</th>
                </tr>
              </thead>
              <tbody>
                {result.value.items.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="px-4 py-2">
                      <Link
                        href={`/staff/clients/${c.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {c.email}
                      </Link>
                    </td>
                    <td className="px-4 py-2">{c.name}</td>
                    <td className="px-4 py-2">{formatDay(c.createdAt)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {c.balance ?? "None"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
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
