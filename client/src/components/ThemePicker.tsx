import { useTranslation } from "react-i18next";
import { ARCADE_THEME_IDS } from "../arcade/themes/registry";
import { useTheme, type ThemePreference } from "../hooks/useTheme";

export function ThemePicker() {
  const { preference, setPreference } = useTheme();
  const { t } = useTranslation();

  return (
    <label className="theme-picker">
      <span className="sr-only">{t("theme.pickerLabel")}</span>
      <select
        className="theme-picker__select"
        aria-label={t("theme.pickerLabel")}
        value={preference}
        onChange={(event) => setPreference(event.target.value as ThemePreference)}
      >
        <optgroup label={t("theme.arcadeGroup")}>
          <option value="arcade">{t("theme.arcadeEveryRound")}</option>
          {ARCADE_THEME_IDS.map((id) => (
            <option key={id} value={id}>
              {t(`theme.arcade.${id}`)}
            </option>
          ))}
        </optgroup>
        <optgroup label={t("theme.calmGroup")}>
          <option value="dark">{t("theme.calmDark")}</option>
          <option value="light">{t("theme.calmLight")}</option>
        </optgroup>
      </select>
      <span className="theme-picker__chevron" aria-hidden="true">
        ▾
      </span>
    </label>
  );
}
