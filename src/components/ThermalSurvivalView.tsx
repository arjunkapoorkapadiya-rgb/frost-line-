import React, { useState } from 'react';
import { SurvivalChecklistItem } from '../data/seedData';
import {
  assessFrostbiteRisk,
  InsulationGrade,
  simulateIndoorHeatLoss,
} from '../utils/winterPhysics';

interface ThermalSurvivalViewProps {
  checklist: SurvivalChecklistItem[];
  onToggleChecklist: (id: string) => void;
}

export const ThermalSurvivalView: React.FC<ThermalSurvivalViewProps> = ({
  checklist,
  onToggleChecklist,
}) => {
  const [initialIndoorTempF, setInitialIndoorTempF] = useState(68);
  const [outdoorTempF, setOutdoorTempF] = useState(-12);
  const [windSpeedMph, setWindSpeedMph] = useState(32);
  const [insulation, setInsulation] = useState<InsulationGrade>('standard');
  const [singleRoomSealed, setSingleRoomSealed] = useState(true);
  const [windowBlanketsApplied, setWindowBlanketsApplied] = useState(true);
  const [occupantCount, setOccupantCount] = useState(3);
  const [checklistPhaseFilter, setChecklistPhaseFilter] = useState<string>('All');

  const simulation = simulateIndoorHeatLoss({
    initialIndoorTempF,
    outdoorTempF,
    windSpeedMph,
    insulation,
    singleRoomSealed,
    windowBlanketsApplied,
    occupantCount,
  });

  // Also compute unmitigated baseline to show exact hours saved by resident actions
  const baselineSimulation = simulateIndoorHeatLoss({
    initialIndoorTempF,
    outdoorTempF,
    windSpeedMph,
    insulation,
    singleRoomSealed: false,
    windowBlanketsApplied: false,
    occupantCount: 1,
  });

  const frostbite = assessFrostbiteRisk(outdoorTempF, windSpeedMph);

  const completedCount = checklist.filter((c) => c.completed).length;
  const filteredChecklist =
    checklistPhaseFilter === 'All'
      ? checklist
      : checklist.filter((c) => c.phase === checklistPhaseFilter);

  // SVG Chart coordinate helpers (hours 0..36 on X, temp -20..75°F on Y)
  const chartWidth = 600;
  const chartHeight = 230;
  const mapX = (hour: number) => 45 + (hour / 36) * (chartWidth - 65);
  const mapY = (tempF: number) => {
    const clamped = Math.max(-20, Math.min(75, tempF));
    return chartHeight - 28 - ((clamped - -20) / 95) * (chartHeight - 48);
  };

  const activePath = simulation.trajectory
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(pt.hour).toFixed(1)} ${mapY(pt.indoorTempF).toFixed(1)}`)
    .join(' ');

  const baselinePath = baselineSimulation.trajectory
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(pt.hour).toFixed(1)} ${mapY(pt.indoorTempF).toFixed(1)}`)
    .join(' ');

  const hoursGained50F =
    simulation.hoursTo50F !== null && baselineSimulation.hoursTo50F !== null
      ? Math.round((simulation.hoursTo50F - baselineSimulation.hoursTo50F) * 10) / 10
      : 0;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-slate-100">
          Individual Winter Survival & Thermodynamic Heat-Loss Simulator
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Model indoor cooling curves during prolonged power outages, evaluate NWS wind-chill frostbite windows, and verify 72-hour readiness
        </p>
      </div>

      {/* Top Grid: Thermodynamic Simulator Controls + Live Decay Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls Column */}
        <div className="lg:col-span-5 p-5 bg-slate-900/60 border border-slate-800 rounded-lg space-y-4">
          <h2 className="text-base font-semibold text-slate-100">
            Structure & Weather Parameters
          </h2>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="outdoorTempSlider" className="text-slate-300">
                Exterior Ambient Temperature
              </label>
              <span className="font-mono tabular-nums text-sky-400 font-semibold">
                {outdoorTempF}°F
              </span>
            </div>
            <input
              id="outdoorTempSlider"
              type="range"
              min={-35}
              max={30}
              step={1}
              value={outdoorTempF}
              onChange={(e) => setOutdoorTempF(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="windSpeedSlider" className="text-slate-300">
                Sustained Wind Speed
              </label>
              <span className="font-mono tabular-nums text-sky-400 font-semibold">
                {windSpeedMph} mph
              </span>
            </div>
            <input
              id="windSpeedSlider"
              type="range"
              min={0}
              max={60}
              step={1}
              value={windSpeedMph}
              onChange={(e) => setWindSpeedMph(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="startingTempInput" className="block text-xs text-slate-300 mb-1">
                Initial Indoor Temp (°F)
              </label>
              <input
                id="startingTempInput"
                type="number"
                min={45}
                max={78}
                value={initialIndoorTempF}
                onChange={(e) => setInitialIndoorTempF(Number(e.target.value) || 68)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-950 border border-slate-700 rounded text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="occupantsInput" className="block text-xs text-slate-300 mb-1">
                Sheltering Occupants
              </label>
              <input
                id="occupantsInput"
                type="number"
                min={1}
                max={12}
                value={occupantCount}
                onChange={(e) => setOccupantCount(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-950 border border-slate-700 rounded text-slate-100"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs text-slate-300 mb-1.5">Building Envelope Insulation</span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-md">
              {(
                [
                  { id: 'poor', label: 'Older / Drafty' },
                  { id: 'standard', label: 'Standard Code' },
                  { id: 'high_efficiency', label: 'Modern Tight' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInsulation(opt.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    insulation === opt.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="text-xs font-medium text-slate-300">
              Active Resident Thermal Conservation Measures
            </div>
            <label className="flex items-center justify-between p-2.5 bg-slate-950 border border-slate-800 rounded cursor-pointer">
              <span className="text-xs text-slate-200">
                Consolidate & Seal One Interior Micro-Climate Room
              </span>
              <input
                type="checkbox"
                checked={singleRoomSealed}
                onChange={(e) => setSingleRoomSealed(e.target.checked)}
                className="rounded border-slate-600 text-sky-500"
              />
            </label>
            <label className="flex items-center justify-between p-2.5 bg-slate-950 border border-slate-800 rounded cursor-pointer">
              <span className="text-xs text-slate-200">
                Hang Heavy Blankets / Plastic Over Windows (+22% R-Value)
              </span>
              <input
                type="checkbox"
                checked={windowBlanketsApplied}
                onChange={(e) => setWindowBlanketsApplied(e.target.checked)}
                className="rounded border-slate-600 text-sky-500"
              />
            </label>
          </div>
        </div>

        {/* Trajectory Chart & Key Countdown Metrics */}
        <div className="lg:col-span-7 p-5 bg-slate-900/60 border border-slate-800 rounded-lg flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  36-Hour Indoor Temperature Decay Projection
                </h2>
                <p className="text-xs text-slate-400">
                  Solid Sky Curve: Mitigated Room · Dashed Slate Curve: Unmitigated Whole House
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-emerald-400">
                {hoursGained50F > 0
                  ? `+${hoursGained50F} hrs gained above 50°F threshold`
                  : 'Baseline unmitigated curve'}
              </div>
            </div>

            {/* Key Thermal Threshold Countdowns */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
              <div className="p-3 bg-slate-950 border border-slate-800 rounded">
                <div className="text-xs text-slate-400">Time to 50°F (Hypothermia Risk)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-400 mt-0.5">
                  {simulation.hoursTo50F !== null ? `${simulation.hoursTo50F} hrs` : '> 36 hrs'}
                </div>
              </div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded">
                <div className="text-xs text-slate-400">Time to 32°F (Pipe Freeze)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-red-400 mt-0.5">
                  {simulation.hoursTo32F !== null ? `${simulation.hoursTo32F} hrs` : '> 36 hrs'}
                </div>
              </div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded">
                <div className="text-xs text-slate-400">Projected Temp at +12 Hours</div>
                <div className="text-xl font-bold font-mono tabular-nums text-sky-400 mt-0.5">
                  {simulation.tempAt12HoursF}°F
                </div>
              </div>
            </div>

            {/* SVG Thermodynamic Cooling Curve */}
            <div className="bg-slate-950 border border-slate-800 rounded p-3">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="w-full h-52"
                role="img"
                aria-label="36-hour indoor temperature decay chart"
              >
                {/* Threshold Horizontal Reference Lines */}
                {/* 50°F Clinical Hypothermia Risk Line */}
                <line
                  x1="45"
                  y1={mapY(50)}
                  x2={chartWidth - 20}
                  y2={mapY(50)}
                  stroke="#f59e0b"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <text
                  x={chartWidth - 24}
                  y={mapY(50) - 5}
                  textAnchor="end"
                  fill="#f59e0b"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  50°F Clinical Indoor Hypothermia Threshold
                </text>

                {/* 32°F Pipe Freeze Line */}
                <line
                  x1="45"
                  y1={mapY(32)}
                  x2={chartWidth - 20}
                  y2={mapY(32)}
                  stroke="#ef4444"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
                <text
                  x={chartWidth - 24}
                  y={mapY(32) - 5}
                  textAnchor="end"
                  fill="#ef4444"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  32°F Indoor Plumbing Freeze Threshold
                </text>

                {/* Y-axis labels */}
                {[68, 50, 32, 10, -10].map((t) => (
                  <g key={t}>
                    <text
                      x="38"
                      y={mapY(t) + 3}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {t}°
                    </text>
                  </g>
                ))}

                {/* X-axis labels */}
                {[0, 6, 12, 18, 24, 30, 36].map((hr) => (
                  <text
                    key={hr}
                    x={mapX(hr)}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    +{hr}h
                  </text>
                ))}

                {/* Unmitigated Baseline Curve */}
                <path
                  d={baselinePath}
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="1.75"
                  strokeDasharray="5 4"
                />

                {/* Active Mitigated Curve */}
                <path
                  d={activePath}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.75"
                />
              </svg>
            </div>
          </div>

          {/* NWS Wind Chill & Outdoor Frostbite Readout */}
          <div className="mt-4 p-4 bg-slate-950 border border-slate-800 rounded flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-400">
                NWS Wind Chill & Outdoor Exposure Advisory
              </div>
              <div className="text-sm font-semibold text-slate-100 mt-0.5 font-mono tabular-nums">
                <span>Wind Chill: {frostbite.windChillF}°F</span>
                <span aria-hidden="true"> · </span>
                <span
                  className={
                    frostbite.riskTier === 'Extreme' || frostbite.riskTier === 'Severe'
                      ? 'text-red-400'
                      : frostbite.riskTier === 'Guarded'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }
                >
                  Frostbite Tier: {frostbite.riskTier}
                </span>
                {frostbite.minutesToFrostbite !== null && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>Freeze Time: {frostbite.minutesToFrostbite} min</span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">{frostbite.advisory}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive 72-Hour Winter Emergency Checklist */}
      <div className="border border-slate-800 bg-slate-900/60 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Household 72-Hour Winter Readiness & Pipe Freeze Protocol
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
              Completed: {completedCount} of {checklist.length} action items ({Math.round((completedCount / checklist.length) * 100)}%)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-md">
            {['All', 'Before the Blizzard', 'During Grid Failure', 'Vehicle Winter Stranding'].map(
              (phase) => (
                <button
                  key={phase}
                  type="button"
                  onClick={() => setChecklistPhaseFilter(phase)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    checklistPhaseFilter === phase
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {phase}
                </button>
              )
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-800">
          {filteredChecklist.map((item) => (
            <label
              key={item.id}
              className="flex items-start gap-3.5 p-4 hover:bg-slate-800/30 transition-colors cursor-pointer"
            >
              <input
                type="checkbox"
                checked={item.completed}
                onChange={() => onToggleChecklist(item.id)}
                className="mt-1 rounded border-slate-600 text-sky-500 focus:ring-sky-500"
              />
              <div className="space-y-0.5">
                <div className="text-xs text-slate-400 font-mono">
                  {item.phase} · {item.id}
                </div>
                <div
                  className={`text-sm font-semibold ${
                    item.completed ? 'line-through text-slate-500' : 'text-slate-100'
                  }`}
                >
                  {item.title}
                </div>
                <p className="text-xs text-slate-400">{item.detail}</p>
              </div>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};
