import { useTranslation } from "react-i18next";
import { ARCADE_SOUND_OFF, setArcadeSound, useArcadeSound } from "../arcade/audio/preferences";
import {
  EFFECTS_TIERS,
  setEffectsPreference,
  useEffectsPreference,
  type EffectsPreference,
} from "../arcade/fx/tier";
import { useTheme } from "../hooks/useTheme";
import { primeRoomAudio } from "../lib/audio";
import { SoundIcon } from "./icons/SoundIcon";

function MusicVolumeSlider() {
  const { t } = useTranslation();
  const sound = useArcadeSound() ?? ARCADE_SOUND_OFF;

  return (
    <input
      type="range"
      min="0"
      max="1"
      step="0.05"
      aria-label={t("arcadeSound.musicVolume")}
      value={sound.musicVolume}
      onChange={(event) => setArcadeSound({ ...sound, musicVolume: Number(event.target.value) })}
    />
  );
}

/**
 * Always-visible music switch, with a volume slider next to it while music is
 * on. Renders nothing in Calm, which has no arcade sound.
 */
export function MusicControl() {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const sound = useArcadeSound() ?? ARCADE_SOUND_OFF;

  if (isCalm) {
    return null;
  }

  const label = sound.music ? t("arcadeSound.musicOff") : t("arcadeSound.musicOn");
  return (
    <div className="music-control">
      <button
        type="button"
        className="theme-toggle"
        aria-label={label}
        title={label}
        onClick={() => setArcadeSound({ ...sound, music: !sound.music })}
      >
        <SoundIcon enabled={sound.music} />
      </button>
      {sound.music && <MusicVolumeSlider />}
    </div>
  );
}

/** Sound effects switch, music switch, and music volume for the preferences menu. */
export function ArcadeSoundSettings() {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const sound = useArcadeSound() ?? ARCADE_SOUND_OFF;

  if (isCalm) {
    return null;
  }

  return (
    <div className="room-utility__section">
      <div className="section-label">{t("arcadeSound.heading")}</div>
      <button
        type="button"
        className={`button ${sound.effects ? "button--secondary" : "button--ghost"} room-utility__sound-toggle`}
        aria-pressed={sound.effects}
        onClick={() => {
          if (!sound.effects) {
            void primeRoomAudio();
          }
          setArcadeSound({ ...sound, effects: !sound.effects });
        }}
      >
        <span className="room-utility__sound-icon" aria-hidden="true">
          <SoundIcon enabled={sound.effects} />
        </span>
        <span>{sound.effects ? t("arcadeSound.effectsOn") : t("arcadeSound.effectsOff")}</span>
      </button>
      <button
        type="button"
        className={`button ${sound.music ? "button--secondary" : "button--ghost"} room-utility__sound-toggle`}
        aria-pressed={sound.music}
        onClick={() => setArcadeSound({ ...sound, music: !sound.music })}
      >
        <span className="room-utility__sound-icon" aria-hidden="true">
          <SoundIcon enabled={sound.music} />
        </span>
        <span>{sound.music ? t("arcadeSound.musicIsOn") : t("arcadeSound.musicIsOff")}</span>
      </button>
      <label className="arcade-volume">
        <span>{t("arcadeSound.musicVolume")}</span>
        <MusicVolumeSlider />
      </label>
    </div>
  );
}

/** How much visual effect work to do: automatic, or one of the three tiers. */
export function ArcadeEffectsSetting() {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const preference = useEffectsPreference();

  if (isCalm) {
    return null;
  }

  return (
    <div className="room-utility__section">
      <div className="section-label">{t("arcadeFx.label")}</div>
      <label className="theme-picker">
        <span className="sr-only">{t("arcadeFx.label")}</span>
        <select
          className="theme-picker__select"
          aria-label={t("arcadeFx.label")}
          value={preference}
          onChange={(event) => setEffectsPreference(event.target.value as EffectsPreference)}
        >
          <option value="auto">{t("arcadeFx.auto")}</option>
          {EFFECTS_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {t(`arcadeFx.${tier}`)}
            </option>
          ))}
        </select>
        <span className="theme-picker__chevron" aria-hidden="true">
          ▾
        </span>
      </label>
    </div>
  );
}
