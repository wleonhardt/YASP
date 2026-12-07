import { useTheme } from "../hooks/useTheme";
import { useTranslation } from "react-i18next";

type Props = {
  showLabel?: boolean;
  className?: string;
};

export function ThemeToggle({ showLabel = false, className }: Props) {
  const { isCalm, toggleCalm } = useTheme();
  const { t } = useTranslation();
  const label = isCalm ? t("theme.switchToArcade") : t("theme.switchToCalm");

  return (
    <button
      type="button"
      className={["theme-toggle", showLabel ? "theme-toggle--labelled" : "", className]
        .filter(Boolean)
        .join(" ")}
      onClick={toggleCalm}
      aria-label={label}
      title={label}
    >
      {isCalm ? (
        // Joystick icon
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="12" cy="5" r="3" />
          <line x1="12" y1="8" x2="12" y2="15" />
          <rect x="3" y="15" width="18" height="6" rx="2" />
        </svg>
      ) : (
        // Moon icon
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      )}
      {showLabel && <span className="theme-toggle__label">{label}</span>}
    </button>
  );
}
