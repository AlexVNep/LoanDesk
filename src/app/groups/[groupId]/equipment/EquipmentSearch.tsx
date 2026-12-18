import Form from "next/form";
import Link from "next/link";
import {
  EQUIPMENT_STATUS_FILTERS,
  type EquipmentQuery,
  type EquipmentStatusFilter,
  equipmentListHref,
} from "@/lib/equipmentQuery";

const STATUS_LABELS: Record<EquipmentStatusFilter, string> = {
  all: "All",
  active: "Active",
  retired: "Retired",
};

type Props = {
  groupId: string;
  query: EquipmentQuery;
};

// The search box and the status filter. Both change the URL, and the list
// is drawn from the URL
export function EquipmentSearch({ groupId, query }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {/*Sending the form opens the list with ?q=... in its address. It has no
            page field, so a new search starts on page 1. */}
      <Form
        action={`/groups/${groupId}/equipment`}
        className="flex items-end gap-2"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="q" className="font-medium">
            Search by name
          </label>
          {/* The key gives a new box when the search changes, so after Back
              it shows that page's search, not what was typed last. */}
          <input
            key={query.q}
            id="q"
            name="q"
            type="search"
            defaultValue={query.q}
            className="rounded border border-zinc-400 px-3 py-2"
          />
        </div>
        {/* Searching keeps the filter. */}
        {query.status !== "active" && (
          <input type="hidden" name="status" value={query.status} />
        )}
        <button
          type="submit"
          className="rounded bg-blue-600 px-4 py-2 font-medium text-white"
        >
          Search
        </button>
      </Form>
      <nav aria-label="Status">
        <ul className="flex gap-4">
          {EQUIPMENT_STATUS_FILTERS.map((status) => (
            <li key={status}>
              {/* Changing the filter keeps the search and starts on page 1. */}
              <Link
                href={equipmentListHref(groupId, { ...query, status, page: 1 })}
                aria-current={status === query.status ? "page" : undefined}
                className={
                  status === query.status
                    ? "font-bold"
                    : "text-blue-600 underline"
                }
              >
                {STATUS_LABELS[status]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
