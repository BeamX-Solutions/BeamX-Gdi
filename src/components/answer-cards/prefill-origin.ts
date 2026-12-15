/**
 * Where a prefill item came from, shown per item when one card mixes sources
 * (spec 0012, AC-7). A card from one source says it once, in its title. An item carried
 * from an earlier run is always labelled with that run's tool, so a wrong source is easy
 * to spot (spec 0020, AC-4). Pure.
 */
type Source = "client" | "chat" | "profile" | "file" | "run";

const LABELS: Readonly<Record<Exclude<Source, "run">, string>> = {
  profile: "From your profile",
  chat: "From our chat",
  client: "From your last run",
  file: "From your file",
};

type Item = { readonly source?: Source; readonly fromTool?: string };

const label = (item: Item): string => {
  const source = item.source ?? "chat";
  return source === "run"
    ? `From your ${item.fromTool ?? "earlier"} report`
    : LABELS[source];
};

/** One label per item (by index): run items always, others only when sources differ. */
export const prefillOrigins = (
  items: readonly Item[],
): readonly (string | null)[] => {
  const sources = new Set(items.map((i) => i.source ?? "chat"));
  return items.map((i) =>
    sources.size > 1 || i.source === "run" ? label(i) : null,
  );
};
