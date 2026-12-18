import Link from "next/link";
import { notFound } from "next/navigation";
import { buildView } from "@/assistant/report-status";
import { ReportView } from "@/components/report/report-view";
import { formatDay } from "@/components/staff/staff-format";
import { isUuid } from "@/db/queries/codecs";
import * as staffQueries from "@/db/queries/staff";
import { getReader, getTool } from "@/tools/registry";
import { currentStaff } from "../../../../guard";

// Staff data is read fresh on every visit (spec 0021, AC-10), so the page blocks by design.
export const instant = false;

type Props = {
  readonly params: Promise<{ readonly id: string; readonly runId: string }>;
};

/**
 * A client's report exactly as they see it, read only (spec 0021, AC-4). The run must
 * belong to the client in the URL. Reading it writes one `staff_view_report` row (AC-6).
 */
export default async function StaffReportPage({ params }: Props) {
  const staff = await currentStaff();
  const { id, runId } = await params;
  if (!isUuid(id) || !isUuid(runId)) notFound();
  const found = await staffQueries.clientRun(staff.id, id, runId);
  if (!found.ok) notFound();
  const { run, report } = found.value;
  const tool = getTool(run.toolId);
  const reader = getReader(run.toolId, run.toolVersion);
  const view =
    report?.status === "ready" && reader.ok
      ? buildView(reader.value, found.value)
      : null;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link
          href={`/staff/clients/${id}`}
          className="inline-flex min-h-11 items-center self-start text-sm font-medium underline-offset-4 hover:underline"
        >
          Back to the client
        </Link>
        <h1 className="text-2xl font-semibold">
          {tool.ok ? tool.value.name : run.toolId} report
        </h1>
        <p className="text-sm text-muted-foreground">
          Completed {formatDay(run.completedAt)} · read only
        </p>
      </div>
      {view?.ok ? (
        <ReportView blocks={view.value} />
      ) : (
        <p className="text-sm text-muted-foreground">
          {report?.status === "ready"
            ? "This report's stored data can no longer be read."
            : "This report is not ready."}
        </p>
      )}
    </>
  );
}
