/**
 * Bar heights for the daily chart, as percentages of the tallest day. A day with any
 * value gets at least 2% so it stays visible; an all zero period draws no bars.
 */
export const chartScale = (
  values: readonly number[],
): { readonly max: number; readonly heights: readonly number[] } => {
  const max = Math.max(0, ...values);
  if (max === 0) return { max: 0, heights: values.map(() => 0) };
  return {
    max,
    heights: values.map((v) =>
      v <= 0 ? 0 : Math.max(2, Math.round((v / max) * 1000) / 10),
    ),
  };
};
