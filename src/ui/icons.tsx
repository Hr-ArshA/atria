import type { ComponentChildren } from 'preact';

const Icon = ({ children }: { children: ComponentChildren }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const SettingsIcon = () => (
  <Icon>
    <path d="M3 6.5h7M14.5 6.5H17M3 13.5h2.5M10 13.5h7" />
    <circle cx="12.2" cy="6.5" r="2.2" />
    <circle cx="7.8" cy="13.5" r="2.2" />
  </Icon>
);

export const ArrowIcon = () => (
  <Icon>
    <path d="M4 10h12M11 5l5 5-5 5" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="M5 5l10 10M15 5L5 15" />
  </Icon>
);

export const GripIcon = () => (
  <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
    {[2, 8, 14].flatMap((y) =>
      [2, 8].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />),
    )}
  </svg>
);
