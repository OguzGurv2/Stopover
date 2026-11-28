import type { ReactNode, SVGProps } from 'react';

/**
 * One icon style for the whole product: 24 px grid, 1.75 px stroke, round caps and joins,
 * drawn in `currentColor`. Icons are decorative by default (`aria-hidden`); pass `title` when an
 * icon carries meaning on its own, with no visible text next to it.
 */
export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** Accessible name. Omit when visible text already says the same thing. */
  title?: string;
  /** Rendered size in px (width and height). Default 20. */
  size?: number;
}

function createIcon(name: string, body: ReactNode) {
  function Icon({ title, size = 20, ...props }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })}
        {...props}
      >
        {body}
      </svg>
    );
  }
  Icon.displayName = `Icon${name}`;
  return Icon;
}

const dot = (cx: number, cy: number, r = 1.1) => (
  <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />
);

// Interface
export const IconSearch = createIcon(
  'Search',
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5 20.5 20.5" />
  </>,
);
export const IconCalendar = createIcon(
  'Calendar',
  <>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </>,
);
export const IconGuests = createIcon(
  'Guests',
  <>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
  </>,
);
export const IconPin = createIcon(
  'Pin',
  <>
    <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </>,
);
export const IconCheck = createIcon('Check', <path d="m5 12.5 4.5 4.5L19 7.5" />);
export const IconClose = createIcon('Close', <path d="M6 6l12 12M18 6 6 18" />);
export const IconAlert = createIcon(
  'Alert',
  <>
    <path d="M10.3 4.6 3 17.5A2 2 0 0 0 4.7 20.5h14.6a2 2 0 0 0 1.7-3L13.7 4.6a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9.5v4.5" />
    {dot(12, 17.1)}
  </>,
);
export const IconInfo = createIcon(
  'Info',
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5.5" />
    {dot(12, 7.9)}
  </>,
);
export const IconChevronDown = createIcon('ChevronDown', <path d="m6 9 6 6 6-6" />);
export const IconChevronLeft = createIcon('ChevronLeft', <path d="m15 6-6 6 6 6" />);
export const IconChevronRight = createIcon('ChevronRight', <path d="m9 6 6 6-6 6" />);
export const IconArrowLeft = createIcon('ArrowLeft', <path d="M19 12H5m6-6-6 6 6 6" />);
export const IconPlus = createIcon('Plus', <path d="M12 6v12M6 12h12" />);
export const IconMinus = createIcon('Minus', <path d="M6 12h12" />);
export const IconBed = createIcon(
  'Bed',
  <>
    <path d="M3 6v13M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6" />
    <circle cx="7" cy="11.5" r="1.8" />
  </>,
);
export const IconArea = createIcon(
  'Area',
  <path d="M4 9V4h5M20 15v5h-5M4 4l6 6m10 10-6-6M15 4h5v5M9 20H4v-5" />,
);
export const IconClock = createIcon(
  'Clock',
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>,
);
export const IconRefund = createIcon(
  'Refund',
  <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4.5H9" />,
);
export const IconTicket = createIcon(
  'Ticket',
  <>
    <path d="M3.5 7.5h17v3a1.5 1.5 0 0 0 0 3v3h-17v-3a1.5 1.5 0 0 0 0-3Z" />
    <path d="M14.5 7.5v9" strokeDasharray="1.5 2" />
  </>,
);
export const IconFilters = createIcon(
  'Filters',
  <>
    <path d="M4 7h9M19 7h1M4 17h3M13 17h7" />
    <circle cx="16" cy="7" r="2.5" />
    <circle cx="10" cy="17" r="2.5" />
  </>,
);
export const IconNoEntry = createIcon(
  'NoEntry',
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8 12h8" />
  </>,
);

// Amenities
export const IconWifi = createIcon(
  'Wifi',
  <>
    <path d="M3.5 9.5a12 12 0 0 1 17 0M6.8 12.8a7.4 7.4 0 0 1 10.4 0M10 16a2.9 2.9 0 0 1 4 0" />
    {dot(12, 18.8)}
  </>,
);
export const IconSnowflake = createIcon(
  'Snowflake',
  <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6l2.5-1.5M9.5 19.5 12 18l2.5 1.5M4.4 10.4 6.9 9l.1-2.9M19.6 13.6 17.1 15l-.1 2.9M4.4 13.6 6.9 15l.1 2.9M19.6 10.4 17.1 9l-.1-2.9" />,
);
export const IconCup = createIcon(
  'Cup',
  <path d="M5 9.5h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Zm11 1h1.5a2.5 2.5 0 0 1 0 5H16M9 3.5V6M12.5 3.5V6" />,
);
export const IconPan = createIcon(
  'Pan',
  <>
    <circle cx="10" cy="13" r="6" />
    <path d="M16 13h5" />
  </>,
);
export const IconWasher = createIcon(
  'Washer',
  <>
    <rect x="5" y="3.5" width="14" height="17" rx="2" />
    <circle cx="12" cy="13" r="4" />
    <path d="M8.5 7h.01M11 7h4" />
  </>,
);
export const IconLaptop = createIcon(
  'Laptop',
  <>
    <rect x="5" y="5.5" width="14" height="9.5" rx="1.5" />
    <path d="M3 18.5h18" />
  </>,
);
export const IconBalcony = createIcon(
  'Balcony',
  <path d="M8 13V4.5h8V13M3 13h18M3 20h18M6 13v7M10 13v7M14 13v7M18 13v7" />,
);
export const IconParking = createIcon(
  'Parking',
  <>
    <rect x="4" y="4" width="16" height="16" rx="2.5" />
    <path d="M10 16.5v-9h3a2.5 2.5 0 0 1 0 5h-3" />
  </>,
);
export const IconBolt = createIcon('Bolt', <path d="M13 3 6 13.5h5L10 21l8-11h-5Z" />);
export const IconPool = createIcon(
  'Pool',
  <path d="M9 15V5.5M15 15V5.5M9 8.5h6M9 12h6M2.5 18.5c1.6 0 1.6-1.2 3.2-1.2s1.6 1.2 3.2 1.2 1.6-1.2 3.2-1.2 1.6 1.2 3.2 1.2 1.6-1.2 3.2-1.2 1.6 1.2 3 1.2" />,
);
export const IconDumbbell = createIcon(
  'Dumbbell',
  <path d="M6.5 8v8M17.5 8v8M3.5 10v4M20.5 10v4M6.5 12h11" />,
);
export const IconDrop = createIcon(
  'Drop',
  <path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10Z" />,
);
export const IconFamily = createIcon(
  'Family',
  <>
    <circle cx="7.5" cy="7" r="2.3" />
    <circle cx="16.5" cy="7" r="2.3" />
    <circle cx="12" cy="12.5" r="1.8" />
    <path d="M3.5 19c0-3 1.8-5 4-5M20.5 19c0-3-1.8-5-4-5M9 20c0-2 1.3-3.5 3-3.5s3 1.5 3 3.5" />
  </>,
);
export const IconPaw = createIcon(
  'Paw',
  <>
    <path d="M12 20c-2.5 0-4.5-1.3-4.5-3.3 0-2.3 2.2-4.2 4.5-4.2s4.5 1.9 4.5 4.2c0 2-2 3.3-4.5 3.3Z" />
    <circle cx="6" cy="11" r="1.6" />
    <circle cx="9.3" cy="7" r="1.6" />
    <circle cx="14.7" cy="7" r="1.6" />
    <circle cx="18" cy="11" r="1.6" />
  </>,
);
export const IconAccessible = createIcon(
  'Accessible',
  <>
    <circle cx="10" cy="4.8" r="1.6" />
    <path d="M10 8v5h5l2.5 5.5M8 10.6a5 5 0 1 0 6.4 6.4" />
  </>,
);
export const IconShuttle = createIcon(
  'Shuttle',
  <>
    <rect x="4" y="4" width="16" height="13" rx="2.5" />
    <path d="M4 11h16M7.5 17v2.5M16.5 17v2.5" />
    {dot(8, 14)}
    {dot(16, 14)}
  </>,
);
