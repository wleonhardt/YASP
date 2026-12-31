import { Routes, Route } from "react-router-dom";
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

  return (
    <>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/r/:roomId" element={<RoomPage />} />
      </Routes>
      <PressStart />
    </>
  );
}
