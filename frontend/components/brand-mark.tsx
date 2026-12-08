/* Triplify's mark: a small airliner climbing past a low sun, as in the tab
   icon (app/icon.svg) without its tile, so it sits on any header colour.
   Flat colours only (no gradient ids), so it can appear more than once on a
   page. Decorative: the link around it carries the name. */
export function BrandMark() {
  return (
    <svg
      className="brand-mark"
      viewBox="0 0 40 40"
      width="30"
      height="30"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="26" cy="13" r="8.5" fill="#e8955a" />
      <path
        d="M26 4.5a8.5 8.5 0 0 1 8.5 8.5H17.5A8.5 8.5 0 0 1 26 4.5Z"
        fill="#f6b877"
      />
      <path
        className="brand-mark-trail"
        d="M3 37c5.5-3.6 8.2-6.3 10.8-9.4"
        stroke="#f4e9dc"
        strokeOpacity=".4"
        strokeWidth="1.4"
        strokeLinecap="round"
        fill="none"
      />
      <g className="brand-mark-plane">
        <g transform="translate(19 22) rotate(-42) scale(1.02) translate(-16 -16)">
          <path
            fill="#e9d4b8"
            d="M18.6 14.5 11.9 3.4c-.2-.3-.5-.4-.8-.4H9.4l3.1 11.5ZM18.6 17.5l-6.7 11.1c-.2.3-.5.4-.8.4H9.4l3.1-11.5ZM7.2 14.7 4.4 10.1c-.1-.2-.3-.3-.5-.3H2.8l1.2 4.9ZM7.2 17.3l-2.8 4.6c-.1.2-.3.3-.5.3H2.8l1.2-4.9Z"
          />
          <path
            fill="#fbf3e8"
            d="M2.8 16c0-1.1.6-1.7 1.7-1.7H25c2.8 0 4.9.8 4.9 1.7s-2.1 1.7-4.9 1.7H4.5c-1.1 0-1.7-.6-1.7-1.7Z"
          />
        </g>
      </g>
    </svg>
  );
}
