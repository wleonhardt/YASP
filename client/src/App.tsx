import { Routes, Route } from "react-router-dom";
import { useArcadeMusic } from "./arcade/audio/useArcadeAudio";
import { PressStart } from "./components/PressStart";
import { LandingPage } from "./routes/LandingPage";
import { RoomPage } from "./routes/RoomPage";

export function App() {
  useArcadeMusic();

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
