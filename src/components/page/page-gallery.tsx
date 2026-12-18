import {
  EmptyState,
  PageHeader,
  Panel,
  PanelLink,
  Pill,
  Row,
  RowList,
  StatCard,
  StatGrid,
} from "./page-parts";

/** The shared page parts on fixture data, for `/design`. */
export function PageGallery() {
  return (
    <div className="flex flex-col gap-6 rounded-xl bg-background p-4 md:p-6">
      <PageHeader
        title="Page title"
        description="A short line that says what this page is for"
        actions={<Pill tone="blue">Action area</Pill>}
      />
      <StatGrid className="md:grid-cols-4">
        <StatCard
          label="New accounts"
          value="161"
          note="12 in the previous 30 days"
        />
        <StatCard label="Completion" value="77%" tone="good" />
        <StatCard label="Margin" value="₦2,046,066" tone="primary" />
        <StatCard label="Refunds" value="₦4,500" tone="risk" />
      </StatGrid>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Recent leads"
          flush
          action={<PanelLink href="/design#page">All leads</PanelLink>}
        >
          <RowList>
            <Row
              title="ada@lagosfresh.ng"
              meta="Lagos Fresh Foods · Retail"
              end={<Pill tone="risk">Red</Pill>}
            />
            <Row
              title="tunde@naijaprints.co"
              meta="Naija Prints · Stellar 58/100"
              end={<Pill tone="caution">Yellow</Pill>}
            />
            <Row
              title="ngozi@acme.ng"
              meta="Acme Ltd · Beacon"
              end={<Pill tone="good">Won</Pill>}
            />
          </RowList>
        </Panel>
        <Panel title="Pills">
          <div className="flex flex-wrap gap-2">
            <Pill>Neutral</Pill>
            <Pill tone="blue">New</Pill>
            <Pill tone="good">Completed</Pill>
            <Pill tone="caution">Paused</Pill>
            <Pill tone="risk">Failed</Pill>
          </div>
        </Panel>
        <Panel title="Empty panel" flush>
          <EmptyState>Nothing here yet.</EmptyState>
        </Panel>
      </div>
    </div>
  );
}
