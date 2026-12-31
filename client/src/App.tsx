import { useState } from "react";
import { NavigationType, Routes, Route, useLocation, useNavigationType } from "react-router-dom";
import { RoomSession } from "./routes/RoomSession";
import { usePrimeTimerAudio } from "./hooks/useRoomTimerSounds";
import { useArcadeMusic } from "./arcade/audio/useArcadeAudio";
import { useEffectsTierAttribute } from "./components/ArcadeEffects";
import { PressStart } from "./components/PressStart";
import { LandingPage } from "./routes/LandingPage";
import { RoomPage } from "./routes/RoomPage";

export function App() {
  usePrimeTimerAudio();
  useArcadeMusic();
  useEffectsTierAttribute();

  // Only a successful entry from the landing page hands its socket to a room.
  // Back, Forward and leaving a room dispose of its listeners and private state.
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  const [scope, setScope] = useState({ pathname, generation: 0 });
  if (scope.pathname !== pathname) {
    const entering =
      scope.pathname === "/" && navigation === NavigationType.Push && pathname.startsWith("/r/");
    setScope({ pathname, generation: entering ? scope.generation : scope.generation + 1 });
  }

  return (
    <>
      <Routes>
        <Route element={<RoomSession key={scope.generation} />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/r/:roomId" element={<RoomPage />} />
        </Route>
      </Routes>
      <PressStart />
    </>
  );
}
