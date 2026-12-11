import React from 'react';
import { EmergencyIncident, ResponderUnit, SectorNode, WarmingShelter } from '../data/seedData';
import { calculateWindChillF } from '../utils/winterPhysics';

interface TacticalSectorMapProps {
  sectors: SectorNode[];
  incidents: EmergencyIncident[];
  units: ResponderUnit[];
  shelters: WarmingShelter[];
  selectedIncidentId: string | null;
  selectedSectorId: string | null;
  onSelectIncident: (id: string) => void;
  onSelectSector: (id: string) => void;
  onClearSectorSnow: (sectorId: string) => void;
}

export const TacticalSectorMap: React.FC<TacticalSectorMapProps> = ({
  sectors,
  incidents,
  units,
  shelters,
  selectedIncidentId,
  selectedSectorId,
  onSelectIncident,
  onSelectSector,
  onClearSectorSnow,
}) => {
  const activeSector = sectors.find((s) => s.id === selectedSectorId) || sectors[0];
  const activeSectorWindChill = calculateWindChillF(activeSector.ambientTempF, activeSector.windSpeedMph);

  return (
    <div className="border border-slate-800 bg-slate-900/60 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Sector Cartography & Plow Corridor Telemetry
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Select an incident marker or sector node to inspect road passability, thermal decay, and nearest plow-capable unit
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400 font-mono tabular-nums">
          <span>Critical: {incidents.filter((i) => i.severity === 'Critical' && i.status !== 'Resolved').length}</span>
          <span aria-hidden="true">·</span>
          <span>Urgent: {incidents.filter((i) => i.severity === 'Urgent' && i.status !== 'Resolved').length}</span>
          <span aria-hidden="true">·</span>
          <span>Shelters Active: {shelters.length}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Interactive Vector Map Canvas */}
        <div className="lg:col-span-8 relative bg-slate-950 p-4 border-b lg:border-b-0 lg:border-r border-slate-800">
          <svg
            viewBox="0 0 680 420"
            className="w-full h-[340px] sm:h-[380px] select-none"
            role="img"
            aria-label="Interactive Winter Emergency Sector Map"
          >
            <defs>
              <pattern id="tactical-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path
                  d="M 40 0 L 0 0 0 40"
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.08)"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            {/* Grid & Topographic Contours */}
            <rect width="680" height="420" fill="url(#tactical-grid)" />
            <ellipse
              cx="235"
              cy="110"
              rx="135"
              ry="70"
              fill="rgba(220, 38, 38, 0.04)"
              stroke="rgba(220, 38, 38, 0.18)"
              strokeDasharray="4 4"
            />
            <ellipse
              cx="530"
              cy="170"
              rx="115"
              ry="65"
              fill="rgba(217, 119, 6, 0.04)"
              stroke="rgba(217, 119, 6, 0.18)"
              strokeDasharray="4 4"
            />
            <path
              d="M 20 290 Q 190 250 350 285 T 660 310"
              fill="none"
              stroke="rgba(56, 189, 248, 0.14)"
              strokeWidth="10"
            />

            {/* Arterial Highway & Plow Corridors */}
            {/* North-Central Corridor */}
            <line
              x1="240"
              y1="115"
              x2="350"
              y2="225"
              stroke={sectors[0].plowStatus === 'Cleared' ? '#38bdf8' : '#f59e0b'}
              strokeWidth="3"
              strokeDasharray={sectors[0].plowStatus === 'Cleared' ? undefined : '6 4'}
            />
            {/* West-Central Corridor */}
            <line
              x1="145"
              y1="245"
              x2="350"
              y2="225"
              stroke="#38bdf8"
              strokeWidth="3"
            />
            {/* East-Central Corridor */}
            <line
              x1="350"
              y1="225"
              x2="525"
              y2="175"
              stroke={sectors[3].plowStatus === 'Cleared' ? '#38bdf8' : '#f59e0b'}
              strokeWidth="3"
              strokeDasharray={sectors[3].plowStatus === 'Cleared' ? undefined : '6 4'}
            />
            {/* South Interstate Corridor */}
            <line
              x1="350"
              y1="225"
              x2="425"
              y2="345"
              stroke={sectors[4].plowStatus === 'Cleared' ? '#38bdf8' : '#ef4444'}
              strokeWidth="3.5"
              strokeDasharray={sectors[4].plowStatus === 'Cleared' ? undefined : '5 5'}
            />

            {/* Sector Nodes */}
            {sectors.map((sector) => {
              const isSelected = sector.id === activeSector.id;
              const faultColor =
                sector.gridStatus === 'substation_fault'
                  ? '#ef4444'
                  : sector.gridStatus === 'load_shedding'
                  ? '#f59e0b'
                  : '#10b981';

              return (
                <g
                  key={sector.id}
                  transform={`translate(${sector.coordinates.x}, ${sector.coordinates.y})`}
                  onClick={() => onSelectSector(sector.id)}
                  className="cursor-pointer"
                >
                  <circle
                    r={isSelected ? 24 : 18}
                    fill="rgba(15, 23, 42, 0.9)"
                    stroke={isSelected ? '#38bdf8' : faultColor}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  <text
                    y="-28"
                    textAnchor="middle"
                    fill="#e2e8f0"
                    stroke="#020617"
                    strokeWidth="4"
                    paintOrder="stroke"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {sector.id}
                  </text>
                  <text
                    y="4"
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {sector.ambientTempF}°F
                  </text>
                </g>
              );
            })}

            {/* Warming Shelters (Square Cross Icons) */}
            {shelters.map((shelter, idx) => {
              const parentSector = sectors.find((s) => s.id === shelter.sectorId) || sectors[2];
              const offsetX = parentSector.coordinates.x + (idx % 2 === 0 ? 44 : -44);
              const offsetY = parentSector.coordinates.y + 32;
              return (
                <g key={shelter.id} transform={`translate(${offsetX}, ${offsetY})`}>
                  <rect
                    x="-9"
                    y="-9"
                    width="18"
                    height="18"
                    rx="3"
                    fill="#0f172a"
                    stroke="#10b981"
                    strokeWidth="1.5"
                  />
                  <path d="M -4 0 L 4 0 M 0 -4 L 0 4" stroke="#10b981" strokeWidth="1.8" />
                </g>
              );
            })}

            {/* Incident Markers */}
            {incidents
              .filter((inc) => inc.status !== 'Resolved')
              .map((inc) => {
                const isSelected = inc.id === selectedIncidentId;
                const markerColor =
                  inc.severity === 'Critical'
                    ? '#ef4444'
                    : inc.severity === 'Urgent'
                    ? '#f59e0b'
                    : '#38bdf8';

                return (
                  <g
                    key={inc.id}
                    transform={`translate(${inc.mapPos.x}, ${inc.mapPos.y})`}
                    onClick={() => onSelectIncident(inc.id)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle
                        r="19"
                        fill="none"
                        stroke="#f8fafc"
                        strokeWidth="1.5"
                        strokeDasharray="3 2"
                      />
                    )}
                    <circle
                      r="12"
                      fill={markerColor}
                      stroke="#0f172a"
                      strokeWidth="2"
                    />
                    <text
                      y="3.5"
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {inc.triageScore}
                    </text>
                    <text
                      y="25"
                      textAnchor="middle"
                      fill={isSelected ? '#ffffff' : '#cbd5e1'}
                      stroke="#020617"
                      strokeWidth="4"
                      paintOrder="stroke"
                      fontSize="10"
                      fontWeight={isSelected ? '600' : '500'}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {inc.id}
                    </text>
                  </g>
                );
              })}
          </svg>

          {/* Map Legend Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <span>Circle Value: Triage Priority Score (0–99)</span>
              <span aria-hidden="true">·</span>
              <span className="text-red-400">Red: Critical (75+)</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400">Amber: Urgent (50–74)</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400">Green Cross: Warming Hub</span>
            </div>
            <div className="font-mono tabular-nums text-slate-400">
              Dashed Line: Snow Drift / Active Plowing Required
            </div>
          </div>
        </div>

        {/* Sector Telemetry Inspector */}
        <div className="lg:col-span-4 p-5 flex flex-col justify-between bg-slate-900/40">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400 font-mono">
              <span>SECTOR TELEMETRY</span>
              <span>{activeSector.id}</span>
            </div>
            <h3 className="text-lg font-semibold text-slate-100 mt-1">
              {activeSector.name}
            </h3>

            {/* Sector Switching Buttons */}
            <div className="flex flex-wrap gap-1.5 mt-3">
              {sectors.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSector(s.id)}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                    s.id === activeSector.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {s.id.replace('SEC-', '')}
                </button>
              ))}
            </div>

            <dl className="mt-5 space-y-3 text-sm border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Ambient / Wind Chill</dt>
                <dd className="font-mono tabular-nums text-slate-100 font-medium">
                  {activeSector.ambientTempF}°F / {activeSectorWindChill}°F WC
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Surface Wind Gusts</dt>
                <dd className="font-mono tabular-nums text-slate-100">
                  {activeSector.windSpeedMph} mph
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Snowpack Accumulation</dt>
                <dd className="font-mono tabular-nums text-slate-100">
                  {activeSector.snowDepthInches} in ({activeSector.plowStatus})
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Substation Grid State</dt>
                <dd className="font-mono text-xs text-slate-200">
                  {activeSector.gridStatus === 'substation_fault'
                    ? 'Substation Fault (Offline)'
                    : activeSector.gridStatus === 'load_shedding'
                    ? 'Rolling Load Shedding'
                    : 'Energized Nominal'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Unpowered Households</dt>
                <dd className="font-mono tabular-nums text-amber-400 font-medium">
                  {activeSector.householdsWithoutPower.toLocaleString()} homes
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Assigned Sector Units</dt>
                <dd className="font-mono tabular-nums text-slate-200">
                  {units.filter((u) => u.sectorId === activeSector.id).length} units staged
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={() => onClearSectorSnow(activeSector.id)}
              disabled={activeSector.plowStatus === 'Cleared'}
              className={`w-full py-2 px-4 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeSector.plowStatus === 'Cleared'
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
              }`}
            >
              {activeSector.plowStatus === 'Cleared'
                ? 'Corridor Plowed & Salted'
                : `Deploy Rotary Plow Sweep to ${activeSector.id}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
