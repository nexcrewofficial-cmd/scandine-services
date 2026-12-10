export const createTableSlug = (tableNumber: string): string =>
  tableNumber.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "table";

export async function generateUniqueTableSlug(
  tableNumber: string,
  tableId: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const base = createTableSlug(tableNumber);
  let slug = base;
  let suffix = 0;
  while (await isTaken(slug)) {
    slug = `${base}-${tableId}${suffix === 0 ? "" : `-${suffix}`}`;
    suffix++;
  }
  return slug;
}
