import { Header } from '../components/Header';
import { AmbulanceConsole } from '../components/AmbulanceConsole';
import { CorridorMap } from '../components/CorridorMap';
import { PoliceConsole } from '../components/PoliceConsole';
import { RoadUserSimulator } from '../components/RoadUserSimulator';
import { StreamInspector } from '../components/StreamInspector';
import { Footer } from '../components/Footer';
import { Notice } from '../components/Notice';

export function ControlTower() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 lg:h-screen">
      <Header />
      <Notice />
      <main className="mt-16 grid flex-1 grid-cols-1 gap-3 p-3 lg:min-h-0 lg:grid-cols-[26fr_46fr_28fr]">
        <div className="order-2 min-w-0 lg:order-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          <AmbulanceConsole />
        </div>
        <div className="order-1 h-[58vh] min-w-0 lg:order-2 lg:h-auto lg:min-h-0">
          <CorridorMap />
        </div>
        <div className="order-3 flex min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          <PoliceConsole />
          <RoadUserSimulator />
        </div>
      </main>
      <Footer />
      <StreamInspector />
    </div>
  );
}
