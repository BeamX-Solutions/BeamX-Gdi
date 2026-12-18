/**
 * The leads CSV (spec 0022, AC-15): the rows the current tab and filters match, up to
 * 1,000. The audit row is written in the same batch as the read, so a failed audit
 * write sends nothing. Anyone but staff gets the same `404` as a missing page.
 */
import type { NextRequest } from "next/server";
import { staffMember } from "@/auth/staff";
import {
  LEAD_CSV_HEADER,
  leadCsvName,
  toCsv,
} from "@/components/staff/lead-format";
import { parseLeadFilters } from "@/db/queries/lead-filters";
import * as leads from "@/db/queries/leads";
import { lagosDate } from "@/lib/limits";
import { leadScope, leadView } from "../lead-view";

export async function GET(request: NextRequest) {
  const staff = await staffMember(request.headers);
  if (staff === null)
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  const filters = parseLeadFilters(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  const rows = await leads.leadsExport(staff.id, filters, leadScope());
  const body = toCsv([
    LEAD_CSV_HEADER,
    ...rows
      .map(leadView)
      .map((v) => [
        v.row.email,
        v.row.name ?? "",
        v.businessName,
        v.industry,
        v.tool,
        v.score,
        v.verdict,
        v.reportDay,
        v.callStatus,
        v.callTime,
        v.statusLabel,
        v.row.note ?? "",
      ]),
  ]);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${leadCsvName(lagosDate(new Date()))}"`,
      "Cache-Control": "no-store",
    },
  });
}
