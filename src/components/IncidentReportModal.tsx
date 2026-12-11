import React, { useState } from 'react';
import { SectorNode } from '../data/seedData';
import {
  calculateTriageScore,
  IncidentCategory,
  IncidentReportInput,
  validateIncidentReport,
} from '../utils/winterPhysics';

interface IncidentReportModalProps {
  isOpen: boolean;
  sectors: SectorNode[];
  onClose: () => void;
  onSubmitReport: (input: IncidentReportInput) => void;
}

const CATEGORY_OPTIONS: Array<{ value: IncidentCategory; label: string }> = [
  { value: 'medical_life_safety', label: 'Medical Life-Safety & Power-Dependent Device' },
  { value: 'carbon_monoxide_hazard', label: 'Carbon Monoxide / Heating Exhaust Hazard' },
  { value: 'grid_outage_hypothermia', label: 'Grid Outage & Rapid Indoor Heat Loss' },
  { value: 'stranded_motorist', label: 'Whiteout Vehicle Stranding / Highway Drift' },
  { value: 'structural_snow_load', label: 'Roof Snow Load / Utility Line Rupture' },
];

export const IncidentReportModal: React.FC<IncidentReportModalProps> = ({
  isOpen,
  sectors,
  onClose,
  onSubmitReport,
}) => {
  const [formState, setFormState] = useState<IncidentReportInput>({
    callerName: '',
    address: '',
    sectorId: sectors[0]?.id || 'SEC-NORTH',
    category: 'grid_outage_hypothermia',
    indoorTempF: '42',
    occupantsCount: '2',
    hasMedicalDeviceDependency: false,
    hasVulnerableOccupants: true,
    notes: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!isOpen) return null;

  const selectedSector = sectors.find((s) => s.id === formState.sectorId) || sectors[0];
  const parsedTemp = Number.isNaN(Number(formState.indoorTempF)) ? 40 : Number(formState.indoorTempF);

  const liveTriage = calculateTriageScore({
    category: formState.category,
    currentTempF: parsedTemp,
    hasMedicalDeviceDependency: formState.hasMedicalDeviceDependency,
    hasVulnerableOccupants: formState.hasVulnerableOccupants,
    snowDepthInches: selectedSector.snowDepthInches,
    roadCleared: selectedSector.plowStatus === 'Cleared',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateIncidentReport(formState);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    setErrors({});
    onSubmitReport(formState);
    setFormState({
      callerName: '',
      address: '',
      sectorId: sectors[0]?.id || 'SEC-NORTH',
      category: 'grid_outage_hypothermia',
      indoorTempF: '42',
      occupantsCount: '2',
      hasMedicalDeviceDependency: false,
      hasVulnerableOccupants: true,
      notes: '',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-lg shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 id="report-modal-title" className="text-lg font-semibold text-slate-100">
              Log Winter Emergency & Triage Request
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Computes live thermodynamic priority score and snowplow escort requirements
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="callerName" className="block text-xs font-medium text-slate-300 mb-1.5">
                Caller or Resident Name *
              </label>
              <input
                id="callerName"
                type="text"
                value={formState.callerName}
                onChange={(e) => setFormState({ ...formState, callerName: e.target.value })}
                placeholder="e.g. Elena Rostova"
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
              />
              {errors.callerName && (
                <p role="alert" className="text-xs text-red-400 mt-1">
                  {errors.callerName}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="sectorId" className="block text-xs font-medium text-slate-300 mb-1.5">
                Emergency Sector *
              </label>
              <select
                id="sectorId"
                value={formState.sectorId}
                onChange={(e) => setFormState({ ...formState, sectorId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
              >
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} — {s.name} ({s.snowDepthInches}" snow)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="address" className="block text-xs font-medium text-slate-300 mb-1.5">
                Street Address or Highway Milepost *
              </label>
              <input
                id="address"
                type="text"
                value={formState.address}
                onChange={(e) => setFormState({ ...formState, address: e.target.value })}
                placeholder="e.g. 418 Birchwood Ave"
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
              />
              {errors.address && (
                <p role="alert" className="text-xs text-red-400 mt-1">
                  {errors.address}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="category" className="block text-xs font-medium text-slate-300 mb-1.5">
                Emergency Classification *
              </label>
              <select
                id="category"
                value={formState.category}
                onChange={(e) =>
                  setFormState({ ...formState, category: e.target.value as IncidentCategory })
                }
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="indoorTempF" className="block text-xs font-medium text-slate-300 mb-1.5">
                Current Indoor / Cabin Temperature (°F) *
              </label>
              <input
                id="indoorTempF"
                type="number"
                value={formState.indoorTempF}
                onChange={(e) => setFormState({ ...formState, indoorTempF: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
              />
              {errors.indoorTempF && (
                <p role="alert" className="text-xs text-red-400 mt-1">
                  {errors.indoorTempF}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="occupantsCount" className="block text-xs font-medium text-slate-300 mb-1.5">
                Number of Occupants at Location *
              </label>
              <input
                id="occupantsCount"
                type="number"
                value={formState.occupantsCount}
                onChange={(e) => setFormState({ ...formState, occupantsCount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
              />
              {errors.occupantsCount && (
                <p role="alert" className="text-xs text-red-400 mt-1">
                  {errors.occupantsCount}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-2.5 p-3 bg-slate-950/70 border border-slate-800 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={formState.hasMedicalDeviceDependency}
                onChange={(e) =>
                  setFormState({ ...formState, hasMedicalDeviceDependency: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-600 text-sky-500 focus:ring-sky-500"
              />
              <span className="text-xs text-slate-200">
                <strong className="block font-semibold">Power-Dependent Medical Equipment</strong>
                Oxygen concentrator, home dialysis, LVAD, or ventilator on backup battery
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 bg-slate-950/70 border border-slate-800 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={formState.hasVulnerableOccupants}
                onChange={(e) =>
                  setFormState({ ...formState, hasVulnerableOccupants: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-600 text-sky-500 focus:ring-sky-500"
              />
              <span className="text-xs text-slate-200">
                <strong className="block font-semibold">High Hypothermia Susceptibility</strong>
                Seniors over 65, infants, mobility-impaired, or chronic cardiovascular conditions
              </span>
            </label>
          </div>

          <div>
            <label htmlFor="incidentNotes" className="block text-xs font-medium text-slate-300 mb-1.5">
              Access Obstructions & Situation Notes
            </label>
            <textarea
              id="incidentNotes"
              rows={2}
              value={formState.notes}
              onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
              placeholder="Describe driveway snowdrift depth, backup heat sources, or medical battery remaining..."
              className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          {/* Live Triage Computation Readout */}
          <div className="p-4 bg-slate-950 border border-slate-800 rounded-md flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-slate-400">
                Computed Triage Priority & Dispatch Protocol
              </div>
              <div className="text-xs text-slate-200 font-mono tabular-nums">
                <span>Score: {liveTriage.score}/99</span>
                <span aria-hidden="true"> · </span>
                <span
                  className={
                    liveTriage.severity === 'Critical'
                      ? 'text-red-400 font-semibold'
                      : liveTriage.severity === 'Urgent'
                      ? 'text-amber-400 font-semibold'
                      : 'text-sky-400'
                  }
                >
                  Tier: {liveTriage.severity}
                </span>
                <span aria-hidden="true"> · </span>
                <span>
                  {liveTriage.requiresPlowEscort
                    ? 'Rotary Plow Escort Mandatory'
                    : 'Standard 4x4 Access'}
                </span>
              </div>
              <div className="text-xs text-slate-400">
                Recommended Unit: <span className="text-slate-200">{liveTriage.recommendedUnitType}</span> (Est. ETA {liveTriage.estimatedEtaMinutes}m)
              </div>
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Transmit Emergency to Dispatch Queue
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
