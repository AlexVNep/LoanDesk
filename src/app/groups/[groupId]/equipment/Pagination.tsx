import Link from "next/link";
import {
  EQUIPMENT_PAGE_SIZE,
  type EquipmentQuery,
  equipmentListHref,
} from "@/lib/equipmentQuery";

type Props = { groupId: string; query: EquipmentQuery; total: number };

// Previous and Next, for a list longer than one page. Both keep the search
// and the filter.
export function Pagination({ groupId, query, total }: Props) {
  const pageCount = Math.ceil(total / EQUIPMENT_PAGE_SIZE);
  if (pageCount <= 1) return null;

  return (
    <nav aria-label="Pages" className="flex items-center gap-4">
      {query.page > 1 && (
        <Link
          href={equipmentListHref(groupId, {
            ...query,
            page: query.page - 1,
          })}
          className="text-blue-600 underline"
        >
          Previous
        </Link>
      )}
      <span>
        Page {query.page} of {pageCount}
      </span>
      {query.page < pageCount && (
        <Link
          href={equipmentListHref(groupId, {
            ...query,
            page: query.page + 1,
          })}
          className="text-blue-600 underline"
        >
          Next
        </Link>
      )}
    </nav>
  );
}
