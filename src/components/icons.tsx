import type { ReactNode } from "react";

const icon = (shape: ReactNode) =>
  function Icon({ className = "size-6" }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={`${className} shrink-0 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]`}
      >
        {shape}
      </svg>
    );
  };

export const ChartIcon = icon(<path d="M5 20V11M12 20V4M19 20v-6M3 20h18" />);
export const ListIcon = icon(<path d="M4 6h16M4 12h16M4 18h10" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const SettingsIcon = icon(
  <>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <circle cx="16" cy="7" r="3" />
    <circle cx="8" cy="17" r="3" />
  </>,
);
export const PencilIcon = icon(<path d="M4 20l1-4L16 5l3 3L8 19z" />);
export const BillIcon = icon(<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />);
export const DownloadIcon = icon(<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />);
export const LeftIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const RightIcon = icon(<path d="M9 5l7 7-7 7" />);
export const SearchIcon = icon(
  <>
    <circle cx="11" cy="11" r="6" />
    <path d="M20 20l-4.5-4.5" />
  </>,
);
