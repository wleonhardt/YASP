import type { PublicRoomState } from "@yasp/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ConnectionStatus } from "../lib/connectionRecovery";
import { isMeModerator } from "../lib/room";
import { MusicControl } from "./ArcadeSoundControls";
import { RoomCodeShare } from "./RoomCodeShare";
import { RoomUtilityMenu } from "./RoomUtilityMenu";

type Props = {
  state: PublicRoomState;
  connectionStatus: ConnectionStatus;
  compatibilityMode: boolean;
  onLeave: () => void;
  onCopyFeedback: (intent: "success" | "error", message: string) => void;
  roomChanges?: ReactNode;
  moderatorControls?: ReactNode;
  moderatorDrawerOpen?: boolean;
  onModeratorDrawerOpenChange?: (open: boolean) => void;
  roomCodeCopyEnabled?: boolean;
  disabled?: boolean;
};

export function TopBar({
  state,
  connectionStatus,
  compatibilityMode,
  onLeave,
  onCopyFeedback,
  roomChanges,
  moderatorControls = null,
  moderatorDrawerOpen,
  onModeratorDrawerOpenChange,
  roomCodeCopyEnabled = true,
  disabled = false,
}: Props) {
  const { t } = useTranslation();
  const showModeratorDrawer = isMeModerator(state) && moderatorControls !== null;

  return (
    <header className="topbar app-panel">
      <RoomCodeShare roomId={state.id} onCopyError={onCopyFeedback} copyEnabled={roomCodeCopyEnabled} />

      <div className="topbar__actions">
        <MusicControl />
        <button
          className="button button--ghost topbar__leave-button"
          onClick={onLeave}
          disabled={disabled}
          title={t("room.leaveRoom")}
        >
          <span className="topbar__leave-label">{t("room.leave")}</span>
          <svg
            className="topbar__leave-icon"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
        <RoomUtilityMenu
          status={connectionStatus}
          compatibilityMode={compatibilityMode}
          roomChanges={roomChanges}
          moderatorControls={showModeratorDrawer ? moderatorControls : null}
          moderatorControlsDisabled={disabled}
          moderatorDrawerOpen={moderatorDrawerOpen}
          onModeratorDrawerOpenChange={onModeratorDrawerOpenChange}
        />
      </div>
    </header>
  );
}
