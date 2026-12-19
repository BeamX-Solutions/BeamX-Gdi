import Link from "next/link";
import { notFound } from "next/navigation";
import { buildView } from "@/assistant/report-status";
import { ChevronLeftIcon } from "lucide-react";
import { PageHeader, Panel, Pill } from "@/components/page/page-parts";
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
      <PageHeader
        crumbs={
          <Link
            href={`/staff/clients/${id}`}
            className="inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline md:min-h-6"
          >
            <ChevronLeftIcon className="size-4" aria-hidden />
            Back to the client
          </Link>
        }
        title={`${tool.ok ? tool.value.name : run.toolId} report`}
        description={`Completed ${formatDay(run.completedAt)}`}
        actions={<Pill tone="blue">Read only</Pill>}
      />
      {view?.ok ? (
        <Panel className="p-1 md:p-3">
          <ReportView blocks={view.value} />
        </Panel>
      ) : (
        <p className="rounded-lg border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          {report?.status === "ready"
            ? "This report's stored data can no longer be read."
            : "This report is not ready."}
        </p>
      )}
    </>
  );
}
