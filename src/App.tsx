import React, { useCallback, useEffect, useState } from 'react';
import { Header, MainSectionTab } from './components/Header';
import { CampusMapTwin } from './components/CampusMapTwin';
import { AssetMonitoringView } from './components/AssetMonitoringView';
import { EnergyAnalyticsView } from './components/EnergyAnalyticsView';
import { StudentDensityView } from './components/StudentDensityView';
import { DatasetsDownloadView } from './components/DatasetsDownloadView';
import { EngineeringWorkflowGuide } from './components/EngineeringWorkflowGuide';
import { HardwareBridgeView } from './components/HardwareBridgeView';
import { RGPVAcademicPredictorView } from './components/RGPVAcademicPredictorView';
import { ScenarioSimulatorModal } from './components/ScenarioSimulatorModal';
import {
  CampusBlock,
  CampusBlockId,
  DigitalTwinScenario,
  LiveTelemetryPacket
} from './types/campus';
import {
  LNCT_BRANCH_DIRECTORY,
  LNCT_CAMPUS_BLOCKS,
  LNCT_DIGITAL_TWIN_SCENARIOS
} from './data/lnctCampusData';
import {
  Box,
  GraduationCap,
  Zap,
  Activity,
  Users,
  Database,
  Cpu,
  Building2,
  Sun,
  ShieldCheck,
  X,
  Sliders
} from 'lucide-react';

interface NavItem {
  id: MainSectionTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Spatial Twin',
    items: [
      { id: 'overview', label: 'Overview & 3D Twin', icon: Box }
    ]
  },
  {
    title: 'AI & Analytics',
    items: [
      { id: 'rgpv', label: 'RGPV & Exam AI', icon: GraduationCap },
      { id: 'energy', label: 'Energy & Solar', icon: Zap },
      { id: 'assets', label: 'Asset Health', icon: Activity },
      { id: 'density', label: 'Student Density', icon: Users }
    ]
  },
  {
    title: 'Project Deliverables',
    items: [
      { id: 'datasets', label: 'Datasets (CSV/JSON)', icon: Database },
      { id: 'hardware', label: 'FastAPI & ESP32', icon: Cpu }
    ]
  }
];

export default function App() {
  const [activeTab, setActiveTab] = useState<MainSectionTab>('overview');
  const [hardwareSubTab, setHardwareSubTab] = useState<'simulator' | 'blueprint'>('simulator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [blocks, setBlocks] = useState<CampusBlock[]>(LNCT_CAMPUS_BLOCKS);
  const [packets, setPackets] = useState<LiveTelemetryPacket[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<CampusBlockId>('cv-raman-block');
  const [isScenarioModalOpen, setIsScenarioModalOpen] = useState<boolean>(false);

  // Simulation Scenario States
  const [activeScenario, setActiveScenario] = useState<DigitalTwinScenario>(LNCT_DIGITAL_TWIN_SCENARIOS[0]);
  const [densityMultiplier, setDensityMultiplier] = useState<number>(1.0);
  const [solarMultiplier, setSolarMultiplier] = useState<number>(1.0);
  const [ambientTempC, setAmbientTempC] = useState<number>(31.0);
  const [gridAvailable, setGridAvailable] = useState<boolean>(true);
  const [dgActive, setDgActive] = useState<boolean>(false);
  const [faultAssetId, setFaultAssetId] = useState<string | undefined>(undefined);

  const fetchTwinState = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/twin/state');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.blocks)) setBlocks(data.blocks);
      if (Array.isArray(data.recent_packets)) setPackets(data.recent_packets);
    } catch {
      // Retain local fallback data if offline
    }
  }, []);

  useEffect(() => {
    fetchTwinState();
  }, [fetchTwinState]);

  const handleToggleRelay = async (
    blockId: CampusBlockId,
    relay: 'acOn' | 'lightsOn' | 'autoControl',
    value: boolean
  ) => {
    setBlocks(prev =>
      prev.map(b =>
        b.id === blockId ? { ...b, relays: { ...b.relays, [relay]: value } } : b
      )
    );

    try {
      await fetch('/api/v1/actuate/relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          block_id: blockId,
          ac_on: relay === 'acOn' ? value : undefined,
          lights_on: relay === 'lightsOn' ? value : undefined,
          auto_control: relay === 'autoControl' ? value : undefined
        })
      });
      await fetchTwinState();
    } catch {
      // Safe fallback handled by optimistic update
    }
  };

  const handleSelectScenario = (sc: DigitalTwinScenario) => {
    setActiveScenario(sc);
    setDensityMultiplier(sc.simulationAdjustments.densityMultiplier);
    setSolarMultiplier(sc.simulationAdjustments.solarMultiplier);
    setAmbientTempC(sc.simulationAdjustments.ambientTempC);
    setGridAvailable(sc.simulationAdjustments.gridAvailable);
    setDgActive(sc.simulationAdjustments.dgActive);
    setFaultAssetId(sc.simulationAdjustments.assetFaultId);
  };

  const handleResetToBaseline = () => {
    handleSelectScenario(LNCT_DIGITAL_TWIN_SCENARIOS[0]);
  };

  const handleSelectNav = (tab: MainSectionTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const totalOccupancy = Math.round(
    blocks.reduce((sum, b) => sum + b.currentOccupancy, 0) * densityMultiplier
  );
  const solarGenKw = Math.round(492 * solarMultiplier);
  const totalDemandKw = Math.round(905 * (densityMultiplier * 0.2 + 0.8));
  const totalSensors = blocks.reduce((sum, b) => sum + b.activeSensors, 0);

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Software Brand Header */}
      <div className="h-16 px-4 border-b border-slate-800/90 flex items-center justify-between shrink-0">
        <button
          onClick={() => handleSelectNav('overview')}
          className="flex items-center gap-2.5 text-left group"
        >
          <div className="w-8 h-8 rounded-lg bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center text-cyan-400 font-mono font-bold text-xs shrink-0">
            DT
          </div>
          <div>
            <div className="text-sm font-bold text-white tracking-tight group-hover:text-cyan-300 transition-colors">
              LNCT Digital Twin
            </div>
            <div className="text-[10.5px] font-mono text-slate-400">
              Smart Campus Console
            </div>
          </div>
        </button>

        <button
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map(group => (
          <div key={group.title}>
            <div className="px-2.5 mb-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500">
              {group.title}
            </div>
            <div className="space-y-1">
              {group.items.map(item => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-cyan-400/12 text-cyan-300 border border-cyan-500/30 font-semibold'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-500'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Minor Project Metadata Card */}
      <div className="p-3 border-t border-slate-800/90 shrink-0">
        <div className="p-3 rounded-lg bg-[#080C15] border border-slate-800/90 text-[11px]">
          <div className="font-semibold text-slate-200 mb-0.5">B.Tech Minor Project</div>
          <div className="text-slate-400 text-[10.5px] leading-snug mb-2">
            LNCT Group, Raisen Road · RGPV Bhopal
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px] mb-2.5">
            <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">
              <span className="text-cyan-400 font-semibold">{blocks.length}</span> Buildings
            </div>
            <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">
              <span className="text-emerald-400 font-semibold">{LNCT_BRANCH_DIRECTORY.length}</span> Branches
            </div>
          </div>
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              setIsScenarioModalOpen(true);
            }}
            className="w-full py-1.5 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Sliders className="w-3 h-3 text-cyan-400" />
            <span>What-If Simulator</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080C15] text-slate-100 flex font-sans selection:bg-cyan-500/30 selection:text-cyan-200">
      {/* Desktop Persistent Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#0B111E] border-r border-slate-800/90 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/80 flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-64 bg-[#0B111E] border-r border-slate-800 h-full shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <Header
          activeTab={activeTab}
          activeScenarioBadge={activeScenario.badge}
          onOpenScenarioModal={() => setIsScenarioModalOpen(true)}
          onToggleMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 sm:p-6 flex flex-col gap-6">
          {/* Overview & 3D Spatial Twin View */}
          {activeTab === 'overview' && (
            <>
              {/* Executive 4-KPI Ribbon (Single-Elevation, Tabular Numerals) */}
              <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-[#0E1525] border border-slate-800/90 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                    <span>Physical Campus Twin</span>
                    <Building2 className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-white font-mono tabular-nums">
                      {blocks.length}
                    </span>
                    <span className="text-xs text-slate-400">
                      Buildings · {LNCT_BRANCH_DIRECTORY.length} Branches
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono">
                    {totalSensors} Active IoT Nodes · GPS Synced
                  </div>
                </div>

                <div className="bg-[#0E1525] border border-slate-800/90 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                    <span>Live Campus Footfall</span>
                    <Users className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-white font-mono tabular-nums">
                      {totalOccupancy.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-emerald-400 font-mono">
                      {(densityMultiplier * 100).toFixed(0)}% Load
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Sir CV Raman, LNCT Main, Aryabhatta &amp; Bus Stand
                  </div>
                </div>

                <div className="bg-[#0E1525] border border-slate-800/90 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                    <span>Microgrid Demand vs Solar</span>
                    <Sun className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-amber-300 font-mono tabular-nums">
                      {totalDemandKw} kW
                    </span>
                    <span className="text-xs text-emerald-400 font-mono tabular-nums">
                      ({solarGenKw} kW PV)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono">
                    {Math.min(100, Math.round((solarGenKw / Math.max(1, totalDemandKw)) * 100))}% Rooftop Chhatt Solar Offset
                  </div>
                </div>

                <div className="bg-[#0E1525] border border-slate-800/90 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                    <span>Closed-Loop AI Status</span>
                    <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-cyan-300 font-mono tabular-nums">
                      {blocks.filter(b => b.relays.autoControl).length}/{blocks.length}
                    </span>
                    <span className="text-xs text-slate-400">Auto-Cutoff Active</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono">
                    DPDP Zero-PII · Ambient {ambientTempC.toFixed(1)}°C
                  </div>
                </div>
              </section>

              {/* Main 3D Spatial Campus Twin & Inspector */}
              <CampusMapTwin
                blocks={blocks}
                selectedBlockId={selectedBlockId}
                onSelectBlock={setSelectedBlockId}
                onToggleRelay={handleToggleRelay}
                densityMultiplier={densityMultiplier}
                solarMultiplier={solarMultiplier}
                ambientTempC={ambientTempC}
              />
            </>
          )}

          {activeTab === 'rgpv' && <RGPVAcademicPredictorView />}

          {activeTab === 'energy' && (
            <EnergyAnalyticsView
              solarMultiplier={solarMultiplier}
              gridAvailable={gridAvailable}
              dgActive={dgActive}
            />
          )}

          {activeTab === 'assets' && <AssetMonitoringView faultAssetId={faultAssetId} />}

          {activeTab === 'density' && <StudentDensityView densityMultiplier={densityMultiplier} />}

          {activeTab === 'datasets' && <DatasetsDownloadView />}

          {activeTab === 'hardware' && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    FastAPI Ingestion Bridge, ESP32 Firmware &amp; Minor Project Architecture
                  </h2>
                  <span className="text-xs text-slate-400">
                    Test live sensor packets right now or review the 5-tier engineering workflow &amp; BOM for viva presentation
                  </span>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#0E1525] border border-slate-800 rounded-lg text-xs">
                  <button
                    onClick={() => setHardwareSubTab('simulator')}
                    className={`px-3.5 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                      hardwareSubTab === 'simulator'
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Live Sensor Simulator &amp; Code Bundle
                  </button>
                  <button
                    onClick={() => setHardwareSubTab('blueprint')}
                    className={`px-3.5 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                      hardwareSubTab === 'blueprint'
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Step-by-Step Workflow &amp; Viva Guide
                  </button>
                </div>
              </div>

              {hardwareSubTab === 'simulator' ? (
                <HardwareBridgeView
                  blocks={blocks}
                  packets={packets}
                  onRefreshState={fetchTwinState}
                />
              ) : (
                <EngineeringWorkflowGuide />
              )}
            </div>
          )}
        </main>

        {/* Minimal Footer */}
        <footer className="border-t border-slate-800/90 bg-[#0B111E] px-6 py-4 mt-auto">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
            <div>
              <span>LNCT College, Bhopal · AI Digital Twin Smart Campus Minor Project</span>
              <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
              <span>LNCT Campus, Raisen Road, Bhopal</span>
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={() => setActiveTab('datasets')}
                className="hover:text-cyan-300 transition-colors"
              >
                CSV/JSON Datasets
              </button>
              <span className="text-slate-700" aria-hidden="true">·</span>
              <button
                onClick={() => {
                  setActiveTab('hardware');
                  setHardwareSubTab('blueprint');
                }}
                className="hover:text-cyan-300 transition-colors"
              >
                Viva Workflow Guide
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Scenario Stress-Tester Modal */}
      <ScenarioSimulatorModal
        isOpen={isScenarioModalOpen}
        onClose={() => setIsScenarioModalOpen(false)}
        selectedScenarioId={activeScenario.id}
        onSelectScenario={handleSelectScenario}
        customDensityMultiplier={densityMultiplier}
        onDensityChange={setDensityMultiplier}
        customSolarMultiplier={solarMultiplier}
        onSolarChange={setSolarMultiplier}
        ambientTempC={ambientTempC}
        onAmbientTempChange={setAmbientTempC}
        gridAvailable={gridAvailable}
        onToggleGrid={setGridAvailable}
        dgActive={dgActive}
        onToggleDg={setDgActive}
        onResetToBaseline={handleResetToBaseline}
      />
    </div>
  );
}
