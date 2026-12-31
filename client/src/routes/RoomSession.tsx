import { Outlet, useOutletContext } from "react-router-dom";
import { useRoom } from "../hooks/useRoom";
import { useSession } from "../hooks/useSession";
import { useSocket, type SocketConnectionState } from "../hooks/useSocket";

type Session = {
  connection: SocketConnectionState;
  storedName: string | null;
  room: ReturnType<typeof useRoom>;
};

export function RoomSession() {
  const connection = useSocket();
  const { sessionId, storedName } = useSession();
  const room = useRoom(connection.socket, sessionId);
  return <Outlet context={{ connection, storedName, room } satisfies Session} />;
}

export function useRoomSession() {
  return useOutletContext<Session>();
}
