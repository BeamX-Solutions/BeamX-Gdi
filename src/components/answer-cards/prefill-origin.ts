/**
 * Where a prefill item came from, shown per item when one card mixes sources
 * (spec 0012, AC-7). A card from one source says it once, in its title. An item carried
 * from an earlier run is always labelled with that run's tool, so a wrong source is easy
 * to spot (spec 0020, AC-4), and an item from a file names the file (spec 0019, AC-5).
 * Pure.
 */
type Source = "client" | "chat" | "profile" | "file" | "run";

const LABELS: Readonly<Record<Exclude<Source, "run">, string>> = {
  profile: "From your profile",
  chat: "From our chat",
  client: "From your last run",
  file: "From your file",
};

type Item = {
  readonly source?: Source;
  readonly fromTool?: string;
  readonly fromFile?: string;
};

const label = (item: Item): string => {
  const source = item.source ?? "chat";
  if (source === "run") return `From your ${item.fromTool ?? "earlier"} report`;
  if (source === "file" && item.fromFile !== undefined)
    return `From your file: ${item.fromFile}`;
  return LABELS[source];
};

/**
 * One label per item (by index): run and file items always, others only when sources
 * differ.
 */
export const prefillOrigins = (
  items: readonly Item[],
): readonly (string | null)[] => {
  const sources = new Set(items.map((i) => i.source ?? "chat"));
  return items.map((i) =>
    sources.size > 1 || i.source === "run" || i.source === "file"
      ? label(i)
      : null,
  );
};
