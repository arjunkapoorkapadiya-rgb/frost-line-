import React, { useState } from 'react';
import { MutualAidRequest, SectorNode, WarmingShelter } from '../data/seedData';

interface CommunitySheltersViewProps {
  shelters: WarmingShelter[];
  mutualAid: MutualAidRequest[];
  sectors: SectorNode[];
  activeSubTab: 'shelters' | 'mutual_aid';
  onSwitchSubTab: (tab: 'shelters' | 'mutual_aid') => void;
  onCheckInEvacuee: (shelterId: string, count: number) => void;
  onResupplyShelterFuel: (shelterId: string) => void;
  onClaimMutualAid: (aidId: string, volunteerName: string) => void;
  onCreateMutualAid: (req: Omit<MutualAidRequest, 'id' | 'status' | 'claimedBy' | 'postedAgo'>) => void;
}

export const CommunitySheltersView: React.FC<CommunitySheltersViewProps> = ({
  shelters,
  mutualAid,
  sectors,
  activeSubTab,
  onSwitchSubTab,
  onCheckInEvacuee,
  onResupplyShelterFuel,
  onClaimMutualAid,
  onCreateMutualAid,
}) => {
  const [aidFilter, setAidFilter] = useState<'All' | 'Open' | 'High'>('All');
  const [volunteerCallsign, setVolunteerCallsign] = useState('4x4 Volunteer #14 (Sarah K.)');
  const [showNewRequestForm, setShowNewRequestForm] = useState(false);

  const [newReq, setNewReq] = useState({
    residentName: '',
    neighborhood: '',
    sectorId: sectors[0]?.id || 'SEC-NORTH',
    requestType: 'Prescription & Oxygen Delivery' as MutualAidRequest['requestType'],
    urgency: 'High' as MutualAidRequest['urgency'],
    distanceMiles: '1.1',
    description: '',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const filteredAid = mutualAid.filter((item) => {
    if (aidFilter === 'Open') return item.status === 'Open';
    if (aidFilter === 'High') return item.urgency === 'High';
    return true;
  });

  const handlePostMutualAid = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (newReq.residentName.trim().length < 2) {
      errs.residentName = 'Enter resident or household name.';
    }
    if (newReq.neighborhood.trim().length < 2) {
      errs.neighborhood = 'Enter street or neighborhood name.';
    }
    if (newReq.description.trim().length < 8) {
      errs.description = 'Describe specific winter supply or clearing assistance needed.';
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setFormErrors({});
    onCreateMutualAid({
      residentName: newReq.residentName.trim(),
      neighborhood: newReq.neighborhood.trim(),
      sectorId: newReq.sectorId,
      requestType: newReq.requestType,
      urgency: newReq.urgency,
      distanceMiles: Math.max(0.2, Number(newReq.distanceMiles) || 1.0),
      description: newReq.description.trim(),
    });
    setNewReq({
      residentName: '',
      neighborhood: '',
      sectorId: sectors[0]?.id || 'SEC-NORTH',
      requestType: 'Prescription & Oxygen Delivery',
      urgency: 'High',
      distanceMiles: '1.1',
      description: '',
    });
    setShowNewRequestForm(false);
  };

  const totalOccupancy = shelters.reduce((acc, s) => acc + s.currentOccupancy, 0);
  const totalCapacity = shelters.reduce((acc, s) => acc + s.maxCapacity, 0);
  const totalMedicalCots = shelters.reduce((acc, s) => acc + s.medicalCotsAvailable, 0);

  return (
    <div className="space-y-6">
      {/* Sub-navigation & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">
            Community Warming Hubs & Neighborhood Mutual Aid
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Coordinate backup microgrid warming capacity, medical cot availability, and volunteer 4x4 neighborhood deliveries
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => onSwitchSubTab('shelters')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'shelters'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Warming Shelters ({shelters.length})
          </button>
          <button
            type="button"
            onClick={() => onSwitchSubTab('mutual_aid')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'mutual_aid'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Mutual Aid Dispatch ({mutualAid.filter((m) => m.status === 'Open').length} Open)
          </button>
        </div>
      </div>

      {activeSubTab === 'shelters' ? (
        <div className="space-y-6">
          {/* Shelter Aggregate KPI Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-900/60 border border-slate-800 rounded-lg">
              <div className="text-xs text-slate-400">Aggregate Shelter Occupancy</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                {totalOccupancy} / {totalCapacity}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                {totalCapacity - totalOccupancy} heated berths remaining
              </div>
            </div>
            <div className="p-4 bg-slate-900/60 border border-slate-800 rounded-lg">
              <div className="text-xs text-slate-400">Powered Medical Cots Open</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                {totalMedicalCots} cots
              </div>
              <div className="text-xs text-slate-400 mt-1">
                120V isolated backup circuits
              </div>
            </div>
            <div className="p-4 bg-slate-900/60 border border-slate-800 rounded-lg">
              <div className="text-xs text-slate-400">Lowest Generator Fuel Reserve</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1">
                {Math.min(...shelters.map((s) => s.fuelHoursRemaining))} hrs
              </div>
              <div className="text-xs text-slate-400 mt-1">
                North Ridge Annex priority refuel
              </div>
            </div>
            <div className="p-4 bg-slate-900/60 border border-slate-800 rounded-lg">
              <div className="text-xs text-slate-400">Pet-Accommodating Hubs</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-sky-400 mt-1">
                {shelters.filter((s) => s.petFriendly).length} of {shelters.length}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                Heated kennel zones staged
              </div>
            </div>
          </div>

          {/* High-Density Warming Shelter Table */}
          <div className="border border-slate-800 bg-slate-900/60 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-100">
                Municipal Warming Centers & Backup Microgrid Ledger
              </h2>
              <span className="text-xs text-slate-400">
                Real-time evacuee check-in & diesel reserve tracking
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-slate-950/50">
                    <th className="py-3 px-4">Facility & Address</th>
                    <th className="py-3 px-4">Sector</th>
                    <th className="py-3 px-4">Microgrid Source</th>
                    <th className="py-3 px-4 text-right">Occupancy</th>
                    <th className="py-3 px-4 text-right">Fuel Reserve</th>
                    <th className="py-3 px-4 text-right">Medical Cots</th>
                    <th className="py-3 px-4 text-right">Operations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {shelters.map((shelter) => {
                    const pct = Math.round((shelter.currentOccupancy / shelter.maxCapacity) * 100);
                    return (
                      <tr key={shelter.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-100">{shelter.name}</div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            <span>{shelter.address}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{shelter.petFriendly ? 'Pets Allowed' : 'Service Animals Only'}</span>
                            <span aria-hidden="true"> · </span>
                            <span
                              className={
                                shelter.status === 'Open - Accepting'
                                  ? 'text-emerald-400'
                                  : 'text-amber-400'
                              }
                            >
                              {shelter.status}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-300">
                          {shelter.sectorId}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-300">
                          {shelter.powerSource}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <div className="text-slate-100">
                            {shelter.currentOccupancy} / {shelter.maxCapacity} ({pct}%)
                          </div>
                          <div className="w-24 ml-auto h-1.5 bg-slate-800 rounded overflow-hidden mt-1">
                            <div
                              className={`h-full ${
                                pct >= 90 ? 'bg-red-500' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <span
                            className={
                              shelter.fuelHoursRemaining < 36
                                ? 'text-amber-400 font-semibold'
                                : 'text-slate-200'
                            }
                          >
                            {shelter.fuelHoursRemaining}h
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                          {shelter.medicalCotsAvailable}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onCheckInEvacuee(shelter.id, 1)}
                              disabled={shelter.currentOccupancy >= shelter.maxCapacity}
                              className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
                            >
                              Check In (+1)
                            </button>
                            <button
                              type="button"
                              onClick={() => onResupplyShelterFuel(shelter.id)}
                              className="px-2.5 py-1 text-xs font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 rounded transition-colors whitespace-nowrap shrink-0"
                            >
                              Refuel (+24h)
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Mutual Aid Filter & Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900/60 border border-slate-800 p-4 rounded-lg">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-md">
                {(['All', 'Open', 'High'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setAidFilter(tab)}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      aidFilter === tab
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab === 'All' ? 'All Requests' : tab === 'Open' ? 'Unclaimed Only' : 'High Urgency'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400">
                <label htmlFor="volunteerCallsign" className="whitespace-nowrap">
                  Active Volunteer Callsign:
                </label>
                <input
                  id="volunteerCallsign"
                  type="text"
                  value={volunteerCallsign}
                  onChange={(e) => setVolunteerCallsign(e.target.value)}
                  className="px-2.5 py-1 text-xs bg-slate-950 border border-slate-700 rounded text-slate-200 w-52"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowNewRequestForm(!showNewRequestForm)}
              className="px-4 py-2 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {showNewRequestForm ? 'Close Request Form' : 'Post Neighborhood Aid Request'}
            </button>
          </div>

          {/* Post New Mutual Aid Request Form */}
          {showNewRequestForm && (
            <form
              onSubmit={handlePostMutualAid}
              noValidate
              className="p-5 bg-slate-900 border border-slate-700 rounded-lg space-y-4"
            >
              <h3 className="text-sm font-semibold text-slate-100">
                Request Community 4x4 Volunteer or Snow Removal Assistance
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="aidResident" className="block text-xs text-slate-300 mb-1">
                    Resident / Household Name *
                  </label>
                  <input
                    id="aidResident"
                    type="text"
                    value={newReq.residentName}
                    onChange={(e) => setNewReq({ ...newReq, residentName: e.target.value })}
                    placeholder="e.g. Mrs. Gable"
                    className="w-full px-3 py-1.5 text-sm bg-slate-950 border border-slate-700 rounded text-slate-100"
                  />
                  {formErrors.residentName && (
                    <p role="alert" className="text-xs text-red-400 mt-1">
                      {formErrors.residentName}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="aidNeighborhood" className="block text-xs text-slate-300 mb-1">
                    Neighborhood / Street *
                  </label>
                  <input
                    id="aidNeighborhood"
                    type="text"
                    value={newReq.neighborhood}
                    onChange={(e) => setNewReq({ ...newReq, neighborhood: e.target.value })}
                    placeholder="e.g. 88 Cedar Ridge"
                    className="w-full px-3 py-1.5 text-sm bg-slate-950 border border-slate-700 rounded text-slate-100"
                  />
                  {formErrors.neighborhood && (
                    <p role="alert" className="text-xs text-red-400 mt-1">
                      {formErrors.neighborhood}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="aidType" className="block text-xs text-slate-300 mb-1">
                    Assistance Category
                  </label>
                  <select
                    id="aidType"
                    value={newReq.requestType}
                    onChange={(e) =>
                      setNewReq({
                        ...newReq,
                        requestType: e.target.value as MutualAidRequest['requestType'],
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm bg-slate-950 border border-slate-700 rounded text-slate-100"
                  >
                    <option value="Prescription & Oxygen Delivery">Prescription & Oxygen Delivery</option>
                    <option value="Driveway Medical Egress Clearing">Driveway Medical Egress Clearing</option>
                    <option value="Auxiliary Heater & Blankets">Auxiliary Heater & Blankets</option>
                    <option value="Generator Fuel & Carbon Monoxide Detector">Generator Fuel & Carbon Monoxide Detector</option>
                    <option value="Senior Wellness Check-In">Senior Wellness Check-In</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="aidDesc" className="block text-xs text-slate-300 mb-1">
                  Detailed Instructions & Safe Drop-Off Notes *
                </label>
                <input
                  id="aidDesc"
                  type="text"
                  value={newReq.description}
                  onChange={(e) => setNewReq({ ...newReq, description: e.target.value })}
                  placeholder="Describe exact need, medical urgency, or snowdrift depth..."
                  className="w-full px-3 py-1.5 text-sm bg-slate-950 border border-slate-700 rounded text-slate-100"
                />
                {formErrors.description && (
                  <p role="alert" className="text-xs text-red-400 mt-1">
                    {formErrors.description}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Publish Mutual Aid Dispatch
                </button>
              </div>
            </form>
          )}

          {/* Mutual Aid Dispatch List */}
          <div className="divide-y divide-slate-800 border border-slate-800 bg-slate-900/60 rounded-lg">
            {filteredAid.map((item) => (
              <div
                key={item.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  {/* Unboxed clean metadata kicker */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                    <span>{item.id}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        item.urgency === 'High' ? 'text-amber-400 font-semibold' : 'text-slate-300'
                      }
                    >
                      {item.urgency} Urgency
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.sectorId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.distanceMiles} mi away</span>
                    <span aria-hidden="true">·</span>
                    <span>Posted {item.postedAgo}</span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-100">
                    {item.requestType} — {item.residentName} ({item.neighborhood})
                  </h3>

                  <p className="text-sm text-slate-300 max-w-3xl">{item.description}</p>

                  {item.claimedBy && (
                    <p className="text-xs text-emerald-400 font-mono pt-1">
                      Assigned Volunteer: {item.claimedBy}
                    </p>
                  )}
                </div>

                <div className="shrink-0">
                  {item.status === 'Open' ? (
                    <button
                      type="button"
                      onClick={() => onClaimMutualAid(item.id, volunteerCallsign)}
                      className="px-4 py-2 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      Claim Task ({item.id})
                    </button>
                  ) : (
                    <span className="text-xs font-mono text-emerald-400 whitespace-nowrap">
                      Status: {item.status}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
