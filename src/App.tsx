import { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ControlTower } from './pages/ControlTower';
import { JunctionMobile } from './pages/JunctionMobile';
import { LiveMobile } from './pages/LiveMobile';
import { AmbulancePage } from './pages/AmbulancePage';
import { PolicePage } from './pages/PolicePage';
import { RoadUsersPage } from './pages/RoadUsersPage';
import { AlertsDashboard } from './pages/AlertsDashboard';
import { initialMode, startMode } from './engine/transport';

let started = false;

export default function App() {
  useEffect(() => {
    if (started) return; // StrictMode double-invokes effects in dev
    started = true;
    startMode(initialMode());
  }, []);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<ControlTower />} />
        <Route path="/junction/:junctionId" element={<JunctionMobile />} />
        <Route path="/live/:segmentId" element={<LiveMobile />} />
        <Route path="/ambulance" element={<AmbulancePage />} />
        <Route path="/police" element={<PolicePage />} />
        <Route path="/road-users" element={<RoadUsersPage />} />
        <Route path="/alerts" element={<AlertsDashboard />} />
        <Route path="*" element={<ControlTower />} />
      </Routes>
    </BrowserRouter>
  );
}
