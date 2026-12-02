import React from 'react';
import { Sliders, Menu, MapPin, ChevronRight } from 'lucide-react';

export type MainSectionTab =
  | 'overview'
  | 'rgpv'
  | 'energy'
  | 'assets'
  | 'density'
  | 'datasets'
  | 'hardware';

export const MODULE_METADATA: Record<MainSectionTab, { title: string; subtitle: string; group: string }> = {
  overview: {
    title: 'Overview & 3D Spatial Twin',
    subtitle: 'Interactive Three.js campus model, floor-section matrix & closed-loop relays',
    group: 'Spatial Twin'
  },
  rgpv: {
    title: 'RGPV Timetable & Exam Predictor',
    subtitle: 'Syllabus comparison (Prev Year vs 2026), 70-mark paper predictor & exam loads',
    group: 'AI & Analytics'
  },
  energy: {
    title: 'Energy & 550kWp Solar Microgrid',
    subtitle: 'Diurnal power balance, MPEB HT-2 tariff & Aryabhatta Auditorium peak shaving',
    group: 'AI & Analytics'
  },
  assets: {
    title: 'Predictive Asset Health (ISO 10816)',
    subtitle: 'Edge FFT vibration diagnostics, bearing thermography & RUL days',
    group: 'AI & Analytics'
  },
  density: {
    title: 'Student Density Forecast (ST-GCN)',
    subtitle: 'DPDP-compliant Wi-Fi probe hash + ToF crowd analytics & coupled HVAC',
    group: 'AI & Analytics'
  },
  datasets: {
    title: 'Campus & RGPV Datasets Center',
    subtitle: '11 structured CSV/JSON datasets across 14 buildings and 12 academic branches',
    group: 'Project Deliverables'
  },
  hardware: {
    title: 'FastAPI, ESP32 Simulator & Workflow',
    subtitle: 'Live HTTP packet ingestion, Arduino C++ firmware & 5-tier Minor Project guide',
    group: 'Project Deliverables'
  }
};

interface HeaderProps {
  activeTab: MainSectionTab;
  activeScenarioBadge: string;
  onOpenScenarioModal: () => void;
  onToggleMobileMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  activeScenarioBadge,
  onOpenScenarioModal,
  onToggleMobileMenu
}) => {
  const meta = MODULE_METADATA[activeTab];

  return (
    <header className="h-16 px-4 sm:px-6 border-b border-slate-800/90 bg-[#0B111E] sticky top-0 z-30 flex items-center justify-between gap-4">
      {/* Left Zone: Mobile drawer trigger + Contextual Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onToggleMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/80 border border-slate-800 transition-colors"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="font-medium text-slate-300 whitespace-nowrap">LNCT Smart Campus</span>
            <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />
            <span className="text-cyan-400 font-medium truncate">{meta.group}</span>
            <span className="hidden md:inline text-slate-700 mx-1" aria-hidden="true">|</span>
            <span className="hidden md:inline-flex items-center gap-1 text-slate-400 truncate">
              <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
              <span>LNCT Campus, Raisen Road, Bhopal</span>
            </span>
          </div>
          <h1 className="text-sm sm:text-base font-semibold text-white tracking-tight truncate">
            {meta.title}
          </h1>
        </div>
      </div>

      {/* Right Zone: Scenario Indicator + Primary CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          onClick={onOpenScenarioModal}
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono text-slate-300 bg-[#080C15] hover:bg-slate-800/80 border border-slate-800 rounded-lg transition-colors whitespace-nowrap"
        >
          <span className="text-slate-500">Mode:</span>
          <span className="text-cyan-300 font-medium">{activeScenarioBadge}</span>
        </button>

        <button
          onClick={onOpenScenarioModal}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Stress Scenarios</span>
        </button>
      </div>
    </header>
  );
};
