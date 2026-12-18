import { z } from "zod";

// What the equipment list shows, read from its URL, for example
// /groups/…/equipment?q=tent&status=all&page=2. Keeping it in the URL means
// reloading, sharing the link or pressing Back shows the same list.

export const EQUIPMENT_PAGE_SIZE = 20;

export const EQUIPMENT_STATUS_FILTERS = ["active", "retired", "all"] as const;
export type EquipmentStatusFilter = (typeof EQUIPMENT_STATUS_FILTERS)[number];

// Anyone can type anything into a URL, so each value falls back to its
// default instead of failing: .catch() gives the default whenever the rule
// before it says no.
const equipmentQuerySchema = z.object({
  q: z.string().trim().catch(""),
  status: z.enum(EQUIPMENT_STATUS_FILTERS).catch("active"),
  page: z.coerce.number().int().min(1).catch(1),
});

export type EquipmentQuery = z.infer<typeof equipmentQuerySchema>;

export function parseEquipmentQuery(
  searchParams: Record<string, string | string[] | undefined>,
): EquipmentQuery {
  return equipmentQuerySchema.parse(searchParams);
}

// The list's address for a query. Defaults are left out, so the plain list
// is just /groups/.../equipment.
export function equipmentListHref(
  groupId: string,
  { q, status, page }: EquipmentQuery,
): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status !== "active") params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return `/groups/${groupId}/equipment${search ? `?${search}` : ""}`;
}

// For example "Showing 21-40 of 53". Only for a page that has items
export function showingText(page: number, total: number): string {
  const first = (page - 1) * EQUIPMENT_PAGE_SIZE + 1;
  const last = Math.min(page * EQUIPMENT_PAGE_SIZE, total);
  return first === last
    ? `Showing ${first} of ${total}`
    : `Showing ${first}–${last} of ${total}`;
}
