import React, { useMemo, useState } from 'react';
import {
  AssistanceRequest,
  AuditLogEntry,
  canPerformAction,
  computeLiveTriageForIncident,
  computePlowAwareRoute,
  EmergencyResource,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  NwsLiveAlert,
  PlowCorridor,
  SubstationFeederPolygon,
  UserProfile,
  UserRole,
  verifyAuditChainIntegrity,
  WeatherSnapshot,
} from '../utils/frostguardLogic';
import { LeafletCommandMap, MapLayerFilter } from './LeafletCommandMap';
import { GoogleMapsCommandLayer } from './GoogleMapsCommandLayer';

interface CommandCenterViewProps {
  viewMode: 'overview' | 'incidents';
  currentUser: UserProfile;
  authToken?: string | null;
  incidents: IncidentRecord[];
  resources: EmergencyResource[];
  assistanceRequests: AssistanceRequest[];
  plowCorridors: PlowCorridor[];
  substationPolygons?: SubstationFeederPolygon[];
  nwsAlerts: NwsLiveAlert[];
  nwsSourceLabel: string;
  auditLogs: AuditLogEntry[];
  weather: WeatherSnapshot | null;
  weatherLoading: boolean;
  onRefreshWeather: (lat?: number, lng?: number, label?: string) => void;
  onManageIncident: (
    incidentId: string,
    payload: {
      status?: IncidentStatus;
      severity?: IncidentSeverity;
      verified?: boolean;
      assignedTeam?: string | null;
      note?: string;
    }
  ) => Promise<void>;
  onCorroborateIncident?: (incidentId: string, note: string) => Promise<void>;
  onSwitchRole: (role: UserRole) => void;
  onNavigateTab: (tab: string) => void;
}

const WINTER_REGIONS = [
  { label: 'Minneapolis, MN Sector', lat: 44.9778, lng: -93.265 },
  { label: 'Anchorage, AK Sector', lat: 61.2181, lng: -149.9003 },
  { label: 'Buffalo, NY Lake-Effect', lat: 42.8864, lng: -78.8784 },
  { label: 'Denver, CO Front Range', lat: 39.7392, lng: -104.9903 },
];

const RESPONDER_TEAMS = [
  'Heavy Rotary Plow Wing-1',
  'Utility Line Crew Alpha + Mobile Warming Van 2',
  'De-Icing Salt Spreader 4',
  'Paramedic 4x4 Unit 9',
  'Water Works Rapid Response 3',
  'Municipal Building Heating Engineer Team',
  'Heavy Plow + Paramedic Rescue',
  'Hazmat & Fire Engine',
  'Community Mobile Warming Van',
];

const ALL_STATUSES: IncidentStatus[] = [
  'Submitted',
  'Under review',
  'Verified',
  'Assigned',
  'In progress',
  'Resolved',
];

const ALL_SEVERITIES: IncidentSeverity[] = ['Low', 'Moderate', 'High', 'Critical'];

export const CommandCenterView: React.FC<CommandCenterViewProps> = ({
  viewMode,
  currentUser,
  authToken,
  incidents,
  resources,
  assistanceRequests,
  plowCorridors,
  substationPolygons = [],
  nwsAlerts,
  nwsSourceLabel,
  auditLogs,
  weather,
  weatherLoading,
  onRefreshWeather,
  onManageIncident,
  onCorroborateIncident,
  onSwitchRole,
  onNavigateTab,
}) => {
  const [layerFilter, setLayerFilter] = useState<MapLayerFilter>('all');
  const [severityFilter, setSeverityFilter] = useState<'All' | IncidentSeverity>('All');
  const [verificationFilter, setVerificationFilter] = useState<'All' | 'Verified' | 'Unverified'>(
    'All'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>(
    incidents[0]?.id || 'FG-INC-1042'
  );

  const [responderNote, setResponderNote] = useState('');
  const [selectedTeam, setSelectedTeam] = useState<string>(RESPONDER_TEAMS[0]);
  const [updatingIncident, setUpdatingIncident] = useState(false);
  const [showIcsExport, setShowIcsExport] = useState(false);

  // Plow-Aware Route Planner State (Page 01)
  const [routeOriginIncidentId, setRouteOriginIncidentId] = useState<string>(
    incidents[0]?.id || 'FG-INC-1042'
  );
  const [routeDestResourceId, setRouteDestResourceId] = useState<string>(
    resources[0]?.id || 'FG-RES-01'
  );
  const [showRouteOverlay, setShowRouteOverlay] = useState<boolean>(true);

  // Audit Chain Verification Feedback State
  const [auditVerifiedBanner, setAuditVerifiedBanner] = useState<string | null>(null);

  // Google Maps Vector vs OpenStreetMap Tactical Layer Toggle (Page 01)
  const [mapEngine, setMapEngine] = useState<'osm' | 'google'>('osm');

  // Calibrated Decisions API (gemini-decision-1) & Embeddings Similarity (gemini-embedding-2) in Page 02
  const [calibratedDecision, setCalibratedDecision] = useState<{
    model: string;
    method?: 'gemini_decisions_api' | 'rule_based_triage';
    isCalibratedProbability?: boolean;
    unavailableReason?: string;
    lifeSafetyEscalation: { answer: string; pYes: number | null; pNo: number | null; label?: string };
    dispatchRouting: { recommendedUnit: string; probabilities: Record<string, number> | null };
    severityRubric: { mostLikelyScore: number; expectedScore: number | null; scaleLabel: string };
  } | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionLoading, setDecisionLoading] = useState(false);

  const [semanticMatches, setSemanticMatches] = useState<{
    engine: string;
    matches: Array<{
      id: string;
      kind: 'Incident' | 'Resource';
      title: string;
      subtitle: string;
      status: string;
      similarity: number;
    }>;
  } | null>(null);
  const [embeddingLoading, setEmbeddingLoading] = useState(false);

  const ambientTempF = weather?.temperatureF ?? 16;

  const filteredIncidents = incidents.filter((inc) => {
    if (severityFilter !== 'All' && inc.severity !== severityFilter) return false;
    if (verificationFilter === 'Verified' && !inc.verified) return false;
    if (verificationFilter === 'Unverified' && inc.verified) return false;
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      return (
        inc.id.toLowerCase().includes(q) ||
        inc.title.toLowerCase().includes(q) ||
        inc.category.toLowerCase().includes(q) ||
        inc.locationName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeIncident =
    incidents.find((i) => i.id === selectedIncidentId) ||
    filteredIncidents[0] ||
    incidents[0];

  const activeIncidentTriage = useMemo(() => {
    if (!activeIncident) return null;
    return computeLiveTriageForIncident(activeIncident, ambientTempF, plowCorridors);
  }, [activeIncident, ambientTempF, plowCorridors]);

  const activeRoutePlan = useMemo(() => {
    const originInc = incidents.find((i) => i.id === routeOriginIncidentId) || incidents[0];
    const destRes = resources.find((r) => r.id === routeDestResourceId) || resources[0];
    if (!originInc || !destRes) return null;
    return computePlowAwareRoute(
      {
        lat: originInc.lat,
        lng: originInc.lng,
        label: `${originInc.id} (${originInc.locationName})`,
      },
      destRes,
      plowCorridors
    );
  }, [incidents, resources, plowCorridors, routeOriginIncidentId, routeDestResourceId]);

  const auditChainStatus = useMemo(() => verifyAuditChainIntegrity(auditLogs), [auditLogs]);

  const isAuthorizedResponder = canPerformAction(currentUser.role, 'update_incident_status');

  const activeUnresolved = incidents.filter((i) => i.status !== 'Resolved');
  const criticalCount = activeUnresolved.filter((i) => i.severity === 'Critical').length;
  const highCount = activeUnresolved.filter((i) => i.severity === 'High').length;
  const moderateCount = activeUnresolved.filter((i) => i.severity === 'Moderate').length;
  const lowCount = activeUnresolved.filter((i) => i.severity === 'Low').length;
  const unverifiedCount = activeUnresolved.filter((i) => !i.verified).length;

  const handleQuickVerifyAndAssign = async (overrideTeam?: string) => {
    if (!activeIncident) return;
    const teamToUse = overrideTeam || selectedTeam;
    setUpdatingIncident(true);
    try {
      await onManageIncident(activeIncident.id, {
        verified: true,
        status: 'Assigned',
        assignedTeam: teamToUse,
        note:
          responderNote.trim() ||
          `Responder verified incident and dispatched ${teamToUse}.`,
      });
      setResponderNote('');
    } finally {
      setUpdatingIncident(false);
    }
  };

  const handleStatusChange = async (newStatus: IncidentStatus) => {
    if (!activeIncident) return;
    setUpdatingIncident(true);
    try {
      await onManageIncident(activeIncident.id, {
        status: newStatus,
        note:
          responderNote.trim() ||
          `Operational status transitioned to "${newStatus}" by ${currentUser.name}.`,
      });
      setResponderNote('');
    } finally {
      setUpdatingIncident(false);
    }
  };

  const handleRunCalibratedTriage = async () => {
    if (!activeIncident) return;
    setDecisionLoading(true);
    setDecisionError(null);
    try {
      const res = await fetch('/api/decisions/triage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          title: activeIncident.title,
          category: activeIncident.category,
          description: activeIncident.description,
          locationName: activeIncident.locationName,
          pavementTempF: ambientTempF,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDecisionError(data.error || 'Responder or Administrator role required for triage analysis.');
        setCalibratedDecision(null);
        return;
      }
      if (data?.lifeSafetyEscalation) {
        setCalibratedDecision(data);
      }
    } catch {
      setDecisionError('Unable to reach Decisions Triage API.');
    } finally {
      setDecisionLoading(false);
    }
  };

  const handleRunSemanticMatch = async () => {
    if (!activeIncident) return;
    setEmbeddingLoading(true);
    try {
      const res = await fetch('/api/embeddings/match', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          queryText: `${activeIncident.category} ${activeIncident.title} ${activeIncident.description} ${activeIncident.locationName}`,
          lat: activeIncident.lat,
          lng: activeIncident.lng,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.matches) {
        setSemanticMatches(data);
      }
    } catch {
      // handled gracefully
    } finally {
      setEmbeddingLoading(false);
    }
  };

  if (viewMode === 'incidents') {
    return (
      <div className="space-y-6">
        {/* Page Header for Dedicated Incident Triage Queue */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#d6d7d9] pb-4">
          <div>
            <div className="text-xs font-mono text-[#3d4551]">
              02. Responder Verification, Deterministic Triage Scoring &amp; Dispatch Queue
            </div>
            <h1 className="text-2xl font-semibold text-[#1b1b1b] mt-1">
              Reported Winter Incidents & Verification Triage
            </h1>
            <p className="text-xs text-[#3d4551] mt-0.5">
              Unverified citizen submissions are explicitly separated from responder-verified
              emergencies and ranked by deterministic winter triage score (0–99).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowIcsExport(!showIcsExport)}
              className="px-3.5 py-1.5 text-xs font-medium bg-white hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#d6d7d9] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {showIcsExport ? 'Close Incident Briefing' : 'Export Incident Briefing'}
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('command')}
              className="px-3.5 py-1.5 text-xs font-medium bg-white hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#d6d7d9] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              ← Return to Geospatial Map
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('report')}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Submit New Incident Report
            </button>
          </div>
        </div>

        {/* Printable / Exportable FEMA ICS-201 Incident Briefing Drawer */}
        {showIcsExport && activeIncident && activeIncidentTriage && (
          <div className="p-5 bg-white border border-[#c6c8cb] rounded-md space-y-3 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-[#d6d7d9] pb-2">
              <span className="text-[#1b1b1b] font-semibold">
                FROSTLINE INCIDENT BRIEFING RECORD · {activeIncident.id}
              </span>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1 bg-[#3d6317] text-white font-sans font-medium rounded"
              >
                Print / Save PDF
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[#1b1b1b]">
              <div>
                <div className="text-[#5b616b]">1. Incident Name & ID</div>
                <div>
                  {activeIncident.id} — {activeIncident.title}
                </div>
              </div>
              <div>
                <div className="text-[#5b616b]">2. Operational Triage & Escort</div>
                <div>
                  Score: {activeIncidentTriage.score}/99 ({activeIncidentTriage.severity}) · Plow
                  Escort: {activeIncidentTriage.requiresPlowEscort ? 'MANDATORY' : 'Not Required'}
                </div>
              </div>
              <div>
                <div className="text-[#5b616b]">3. Recommended & Assigned Unit</div>
                <div>
                  Rec: {activeIncidentTriage.recommendedUnitType} · Assigned:{' '}
                  {activeIncident.assignedTeam || 'Pending'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Dedicated Master-Detail Split: Incident Queue Table (7 Cols) + Responder Operations Inspector (5 Cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 Cols: Filterable Incident Queue */}
          <div className="lg:col-span-7 bg-white border border-[#d6d7d9] rounded-md overflow-hidden flex flex-col">
            <div className="p-4 border-b border-[#d6d7d9] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#1b1b1b]">
                  Sector Incident Ledger ({filteredIncidents.length})
                </h2>
                <p className="text-xs text-[#3d4551] mt-0.5">
                  Includes live deterministic triage score (0–99) and plow-escort requirement
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', 'Verified', 'Unverified'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVerificationFilter(v)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      verificationFilter === v
                        ? 'bg-[#3d6317] text-white'
                        : 'bg-[#f9f9f7] text-[#3d4551] hover:text-[#1b1b1b] border border-[#d6d7d9]'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {/* Search & Severity Filter Bar */}
            <div className="px-4 py-2.5 bg-[#f9f9f7] border-b border-[#d6d7d9] flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                aria-label="Search incidents by ID, title, category, or street"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search incident ID, street, or hazard type..."
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-[#d6d7d9] rounded text-[#1b1b1b] placeholder:text-[#5b616b] focus:outline-none focus:border-zinc-500"
              />
              <div className="flex items-center gap-1">
                {(['All', 'Critical', 'High', 'Moderate', 'Low'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-2 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
                      severityFilter === sev
                        ? 'bg-[#e8ede0] text-[#1b1b1b] font-medium border border-[#c6c8cb]'
                        : 'text-[#3d4551] hover:text-[#1b1b1b]'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              {filteredIncidents.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm text-[#3d4551]">
                    No incidents match your current filter selection.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSeverityFilter('All');
                      setVerificationFilter('All');
                      setSearchQuery('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#d6d7d9] rounded"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#d6d7d9] text-xs font-medium text-[#3d4551] bg-[#f9f9f7]">
                      <th className="py-2.5 px-4">ID & Provenance</th>
                      <th className="py-2.5 px-4">Hazard & Location</th>
                      <th className="py-2.5 px-4">Triage Score</th>
                      <th className="py-2.5 px-4 text-right">Workflow Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232630] text-xs">
                    {filteredIncidents.map((inc) => {
                      const isSelected = activeIncident?.id === inc.id;
                      const triage = computeLiveTriageForIncident(inc, ambientTempF, plowCorridors);
                      return (
                        <tr
                          key={inc.id}
                          onClick={() => setSelectedIncidentId(inc.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#f2f5ee]' : 'hover:bg-white'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-[#1b1b1b]">{inc.id}</div>
                            <div className={inc.verified ? 'text-[#3d6317]' : 'text-[#946300]'}>
                              {inc.verified ? 'Verified' : 'Unverified'}
                            </div>
                            <div className="text-[11px] text-[#5b616b]">
                              {inc.corroboratedByCount || 1} report(s)
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#1b1b1b]">{inc.title}</div>
                            <div className="text-[#3d4551] mt-0.5">
                              {inc.category} · {inc.locationName}
                            </div>
                            {triage.requiresPlowEscort && (
                              <div className="text-[11px] font-mono text-[#946300] mt-1">
                                [Requires Heavy 511 Plow Escort · ETA {triage.estimatedEtaMinutes}m]
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                            <div
                              className={
                                triage.score >= 75
                                  ? 'text-[#c31c2e] font-semibold'
                                  : triage.score >= 55
                                  ? 'text-[#946300] font-semibold'
                                  : 'text-[#1b1b1b]'
                              }
                            >
                              {triage.score} / 99
                            </div>
                            <div className="text-[11px] text-[#5b616b]">{inc.severity}</div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono whitespace-nowrap">
                            <div className="text-[#1b1b1b]">{inc.status}</div>
                            <div className="text-[11px] text-[#5b616b]">{inc.dataOrigin}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Right 5 Cols: Complete Incident Detail & Responder Operations Inspector */}
          <div className="lg:col-span-5 bg-white border border-[#d6d7d9] rounded-md p-5 flex flex-col justify-between space-y-5">
            {activeIncident && activeIncidentTriage ? (
              <>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d6d7d9] pb-3 text-xs font-mono">
                    <span className="text-[#1b1b1b]">
                      {activeIncident.id} · {activeIncident.dataOrigin}
                    </span>
                    <span
                      className={
                        activeIncident.verified
                          ? 'text-[#3d6317] font-semibold'
                          : 'text-[#946300] font-semibold'
                      }
                    >
                      {activeIncident.verified
                        ? 'RESPONDER-VERIFIED EMERGENCY'
                        : 'UNVERIFIED CITIZEN SUBMISSION'}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs text-[#3d4551] font-medium">
                      <span>
                        {activeIncident.category} · Severity: {activeIncident.severity}
                      </span>
                      <span className="font-mono text-[#1b1b1b]">
                        Corroborations: {activeIncident.corroboratedByCount || 1}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-[#1b1b1b] mt-0.5">
                      {activeIncident.title}
                    </h3>
                    <div className="text-xs text-[#3d4551] mt-1 font-mono tabular-nums">
                      {activeIncident.locationName} ({activeIncident.lat.toFixed(4)},{' '}
                      {activeIncident.lng.toFixed(4)})
                    </div>
                  </div>

                  {/* Deterministic Winter Physics Triage Co-Pilot Box */}
                  <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-2 text-xs">
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-[#3d4551]">Deterministic Winter Triage Engine</span>
                      <span
                        className={
                          activeIncidentTriage.score >= 75
                            ? 'text-[#c31c2e] font-semibold'
                            : 'text-[#946300] font-semibold'
                        }
                      >
                        PRIORITY {activeIncidentTriage.score}/99 · ETA{' '}
                        {activeIncidentTriage.estimatedEtaMinutes} MIN
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#1b1b1b]">
                      <span>
                        Recommended Unit:{' '}
                        <strong className="text-[#1b1b1b]">
                          {activeIncidentTriage.recommendedUnitType}
                        </strong>
                      </span>
                      {activeIncidentTriage.requiresPlowEscort && (
                        <span className="font-mono text-[11px] text-[#946300]">
                          Heavy Plow Escort Required
                        </span>
                      )}
                    </div>
                    {isAuthorizedResponder &&
                      activeIncident.assignedTeam !== activeIncidentTriage.recommendedUnitType && (
                        <button
                          type="button"
                          disabled={updatingIncident}
                          onClick={() =>
                            handleQuickVerifyAndAssign(activeIncidentTriage.recommendedUnitType)
                          }
                          className="w-full py-1.5 px-3 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded transition-colors"
                        >
                          One-Click Dispatch Recommended Unit (
                          {activeIncidentTriage.recommendedUnitType})
                        </button>
                      )}
                  </div>

                  {/* Calibrated Probabilistic Triage & Semantic Corroboration Match */}
                  <div className="pt-3 border-t border-[#d6d7d9] space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#3d4551]">
                        Calibrated Probabilistic Triage &amp; Corroboration Analysis
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={decisionLoading}
                          onClick={handleRunCalibratedTriage}
                          className="px-2.5 py-1 font-mono text-[11px] bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded"
                        >
                          {decisionLoading ? 'Calibrating...' : 'Run Calibrated Probability'}
                        </button>
                        <button
                          type="button"
                          disabled={embeddingLoading}
                          onClick={handleRunSemanticMatch}
                          className="px-2.5 py-1 font-mono text-[11px] bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded"
                        >
                          {embeddingLoading ? 'Matching...' : 'Find Corroborating Reports'}
                        </button>
                      </div>
                    </div>

                    {decisionError && (
                      <div
                        role="alert"
                        className="p-2.5 bg-[#fbf3f4] border border-[#c31c2e] rounded text-[11px] text-[#c31c2e]"
                      >
                        {decisionError}
                      </div>
                    )}

                    {calibratedDecision && (
                      <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5 font-mono text-[11px]">
                        <div className="text-[10px] text-[#3d4551]">
                          Engine: {calibratedDecision.model}
                        </div>
                        <div className="flex items-center justify-between text-[#1b1b1b]">
                          <span>
                            Life-Safety Escalation:{' '}
                            <strong
                              className={
                                calibratedDecision.lifeSafetyEscalation.answer === 'yes'
                                  ? 'text-[#c31c2e]'
                                  : 'text-[#3d6317]'
                              }
                            >
                              {calibratedDecision.lifeSafetyEscalation.answer.toUpperCase()}
                              {calibratedDecision.lifeSafetyEscalation.pYes !== null
                                ? ` (P=${(
                                    calibratedDecision.lifeSafetyEscalation.pYes * 100
                                  ).toFixed(1)}%)`
                                : ' (Rule-Based — Non-Probabilistic)'}
                            </strong>
                          </span>
                          <span className="text-[#3d4551]">
                            Rubric:{' '}
                            {calibratedDecision.severityRubric.expectedScore !== null
                              ? `${calibratedDecision.severityRubric.expectedScore.toFixed(2)}/4.00`
                              : `Level ${calibratedDecision.severityRubric.mostLikelyScore}/4`}
                          </span>
                        </div>
                        <div className="text-[#1b1b1b]">
                          Choice Routing:{' '}
                          <strong className="text-[#1b1b1b]">
                            {calibratedDecision.dispatchRouting.recommendedUnit}
                          </strong>
                        </div>
                      </div>
                    )}

                    {semanticMatches && (
                      <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5 text-[11px]">
                        <div className="font-mono text-[#3d4551]">
                          Top Cosine-Similar Corroborating Records:
                        </div>
                        {semanticMatches.matches.slice(0, 3).map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 text-[#1b1b1b] border-t border-[#d6d7d9] pt-1"
                          >
                            <span className="truncate">
                              [{m.kind}] {m.id}: {m.title}
                            </span>
                            <span className="font-mono text-[#3d6317] shrink-0">
                              {(m.similarity * 100).toFixed(1)}% match
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-[#1b1b1b] leading-relaxed pt-3 border-t border-[#d6d7d9]">
                    {activeIncident.description}
                  </p>

                  <div className="grid grid-cols-2 divide-x divide-[#232630] border border-[#d6d7d9] rounded bg-[#f9f9f7] text-xs font-mono">
                    <div className="p-2.5">
                      <div className="text-[#3d4551] font-sans">Current Status</div>
                      <div className="text-[#1b1b1b] font-semibold mt-0.5">
                        {activeIncident.status}
                      </div>
                    </div>
                    <div className="p-2.5">
                      <div className="text-[#3d4551] font-sans">Assigned Team</div>
                      <div className="text-[#1b1b1b] font-semibold mt-0.5 truncate">
                        {activeIncident.assignedTeam || 'Unassigned'}
                      </div>
                    </div>
                  </div>

                  {/* Witness Corroboration Action */}
                  {onCorroborateIncident && (
                    <div className="flex items-center justify-between p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs">
                      <span className="text-[#3d4551]">
                        Observed this hazard in person? Add witness corroboration:
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onCorroborateIncident(
                            activeIncident.id,
                            `Corroborated by ${currentUser.name} (${currentUser.role}) via Triage Inspector.`
                          )
                        }
                        className="px-2.5 py-1 font-mono text-xs bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded shrink-0"
                      >
                        +1 Corroborate ({activeIncident.corroboratedByCount || 1})
                      </button>
                    </div>
                  )}

                  {/* Chronological Activity History */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#1b1b1b]">
                      Incident Verification & Status History ({activeIncident.updates.length})
                    </div>
                    <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                      {activeIncident.updates.map((upd) => (
                        <div
                          key={upd.id}
                          className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs space-y-0.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#3d4551]">
                            <span>
                              {upd.actorName} ({upd.actorRole}) → {upd.newStatus}
                            </span>
                            <span>{upd.timestamp}</span>
                          </div>
                          <div className="text-[#1b1b1b]">{upd.note}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Role-Protected Responder Operations Controls */}
                <div className="pt-4 border-t border-[#d6d7d9] space-y-3">
                  {isAuthorizedResponder ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#3d6317]">
                          Responder Command Actions Authorized ({currentUser.role})
                        </span>
                        <span className="font-mono text-[11px] text-[#5b616b]">RBAC Verified</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="assignTeamSelect"
                            className="block text-[11px] text-[#3d4551] mb-1"
                          >
                            Assign Operational Unit
                          </label>
                          <select
                            id="assignTeamSelect"
                            value={selectedTeam}
                            onChange={(e) => setSelectedTeam(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                          >
                            {RESPONDER_TEAMS.map((team) => (
                              <option key={team} value={team}>
                                {team}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="severityUpdateSelect"
                            className="block text-[11px] text-[#3d4551] mb-1"
                          >
                            Severity Classification
                          </label>
                          <select
                            id="severityUpdateSelect"
                            value={activeIncident.severity}
                            onChange={(e) =>
                              onManageIncident(activeIncident.id, {
                                severity: e.target.value as IncidentSeverity,
                                note: `Responder updated severity classification to ${e.target.value}.`,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                          >
                            {ALL_SEVERITIES.map((sev) => (
                              <option key={sev} value={sev}>
                                {sev}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="responderFieldNote"
                          className="block text-[11px] text-[#3d4551] mb-1"
                        >
                          Operational Verification / Dispatch Note
                        </label>
                        <input
                          id="responderFieldNote"
                          type="text"
                          value={responderNote}
                          onChange={(e) => setResponderNote(e.target.value)}
                          placeholder="Add verification findings or plow dispatch instructions..."
                          className="w-full px-2.5 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!activeIncident.verified && (
                          <button
                            type="button"
                            disabled={updatingIncident}
                            onClick={() => handleQuickVerifyAndAssign()}
                            className="px-3.5 py-1.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors whitespace-nowrap shrink-0"
                          >
                            Verify & Assign Unit
                          </button>
                        )}

                        {ALL_STATUSES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={updatingIncident || activeIncident.status === st}
                            onClick={() => handleStatusChange(st)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                              activeIncident.status === st
                                ? 'bg-[#3d6317] text-white border border-[#c6c8cb]'
                                : 'bg-white hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#d6d7d9]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-2.5">
                      <div className="text-xs text-[#1b1b1b]">
                        <strong className="text-[#946300]">Responder Authorization Required:</strong>{' '}
                        You are currently viewing as <strong>{currentUser.role}</strong>. Only
                        authorized <strong>Responder</strong> or <strong>Administrator</strong> roles
                        can verify incidents, classify severity, or dispatch response teams.
                      </div>
                      <button
                        type="button"
                        onClick={() => onSwitchRole('Responder')}
                        className="px-3.5 py-1.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors"
                      >
                        Switch to Demo Responder Role to Verify & Assign
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // PAGE 01: COMMAND OVERVIEW & GEOSPATIAL SITUATION MAP
  return (
    <div className="space-y-6">
      {/* Top Situation Banner & Live Weather Integration */}
      <div className="p-5 bg-white border border-[#d6d7d9] rounded-md space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#d6d7d9] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#3d4551]">
              <span>01. Geospatial Situational Overview</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#1b1b1b]">
                Active Role: {currentUser.role} ({currentUser.name})
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {weather?.isLiveApi
                  ? 'Live Open-Meteo Telemetry Connected'
                  : 'Benchmark Winter Dataset'}
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-[#1b1b1b] mt-1">
              Geospatial Situational Awareness & Meteorological Telemetry
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {WINTER_REGIONS.map((region) => (
              <button
                key={region.label}
                type="button"
                disabled={weatherLoading}
                onClick={() => onRefreshWeather(region.lat, region.lng, region.label)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                  weather?.locationLabel.includes(region.label.split(',')[0])
                    ? 'bg-[#3d6317] border-[#3d6317] text-white'
                    : 'bg-[#f9f9f7] hover:bg-[#f2f5ee] text-[#1b1b1b] border-[#d6d7d9]'
                }`}
              >
                {region.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => onNavigateTab('incidents')}
              className="px-3 py-1.5 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded transition-colors whitespace-nowrap shrink-0"
            >
              Incident Triage Queue ({incidents.length}) →
            </button>
          </div>
        </div>

        {/* Live Weather & Advisory Strip */}
        {weather && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 space-y-1">
              <div className="text-xs font-mono text-[#946300]">
                {weather.conditionText} · {weather.locationLabel}
              </div>
              <p className="text-xs text-[#1b1b1b] leading-relaxed">{weather.winterWarning}</p>
              <div className="text-[11px] text-[#5b616b] font-mono">
                Source: {weather.sourceLabel} (Fetched {weather.fetchedAt})
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 border border-[#d6d7d9] rounded bg-[#f9f9f7] divide-y sm:divide-y-0 sm:divide-x divide-[#232630] font-mono tabular-nums">
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">Temperature</div>
                <div className="text-lg font-semibold text-[#1b1b1b] mt-0.5">
                  {weather.temperatureF}°F ({weather.temperatureC}°C)
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">Wind Chill / Apparent</div>
                <div className="text-lg font-semibold text-[#1b1b1b] mt-0.5">
                  {weather.apparentTemperatureF}°F
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">Wind &amp; Gusts</div>
                <div className="text-lg font-semibold text-[#1b1b1b] mt-0.5">
                  {weather.windSpeedMph} / {weather.windGustsMph} mph
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">Unverified Reports</div>
                <div className="text-lg font-semibold text-[#946300] mt-0.5">
                  {unverifiedCount} pending
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live NWS CAP Bulletin Strip */}
        {nwsAlerts.length > 0 && (
          <div className="pt-3 border-t border-[#d6d7d9] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold text-[#3d4551]">NWS / EOC CAP FEED:</span>
              <span className="font-semibold text-[#1b1b1b]">{nwsAlerts[0].event}</span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="text-[#3d4551]">{nwsAlerts[0].headline}</span>
            </div>
            <span className="font-mono text-[11px] text-[#5b616b] shrink-0">{nwsSourceLabel}</span>
          </div>
        )}
      </div>

      {/* Geospatial Command Map (8 Cols) + Situation Trends & Severity Distribution (4 Cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#1b1b1b]">
                Geospatial Situational Awareness Map
              </h2>
              <p className="text-xs text-[#3d4551]">
                Inspect incidents, 511 snowplow corridors, utility substation outage polygons, and
                plow-aware shelter routing
              </p>
            </div>

            {/* Map Engine & Layer Filter Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-white border border-[#d6d7d9] rounded-md">
                <button
                  type="button"
                  onClick={() => setMapEngine('osm')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                    mapEngine === 'osm'
                      ? 'bg-[#3d6317] text-white'
                      : 'text-[#3d4551] hover:text-[#1b1b1b]'
                  }`}
                >
                  OpenStreetMap Tactical Layer
                </button>
                <button
                  type="button"
                  onClick={() => setMapEngine('google')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                    mapEngine === 'google'
                      ? 'bg-[#3d6317] text-white'
                      : 'text-[#3d4551] hover:text-[#1b1b1b]'
                  }`}
                >
                  Google Maps Vector & Routes API
                </button>
              </div>

              {mapEngine === 'osm' && (
                <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#d6d7d9] rounded-md">
                  {(
                    [
                      { id: 'all', label: 'All Layers' },
                      { id: 'incidents', label: `Incidents (${incidents.length})` },
                      { id: 'plows', label: `511 Plows (${plowCorridors.length})` },
                      { id: 'substations', label: `Grid Polygons (${substationPolygons.length})` },
                      { id: 'resources', label: `Shelters (${resources.length})` },
                      { id: 'assistance', label: `Aid Zones (${assistanceRequests.length})` },
                    ] as const
                  ).map((layer) => (
                    <button
                      key={layer.id}
                      type="button"
                      onClick={() => setLayerFilter(layer.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        layerFilter === layer.id
                          ? 'bg-[#3d6317] text-white'
                          : 'text-[#3d4551] hover:text-[#1b1b1b]'
                      }`}
                    >
                      {layer.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {mapEngine === 'google' ? (
            <GoogleMapsCommandLayer
              incidents={filteredIncidents}
              resources={resources}
              selectedIncidentId={activeIncident?.id || null}
              onSelectIncident={(id) => setSelectedIncidentId(id)}
            />
          ) : (
            <LeafletCommandMap
              incidents={filteredIncidents}
              resources={resources}
              assistanceRequests={assistanceRequests}
              plowCorridors={plowCorridors}
              substationPolygons={substationPolygons}
              activeRoutePolyline={
                showRouteOverlay && activeRoutePlan ? activeRoutePlan.routePolyline : null
              }
              layerFilter={layerFilter}
              selectedIncidentId={activeIncident?.id || null}
              onSelectIncident={(id) => {
                setSelectedIncidentId(id);
              }}
              heightClass="h-[440px]"
            />
          )}
        </div>

        {/* Right 4 Cols: Severity Distribution, Forecast Trend & Cryptographic Audit Chain */}
        <div className="lg:col-span-4 bg-white border border-[#d6d7d9] rounded-md p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#1b1b1b]">
                Sector Severity & Verification Summary
              </h2>
              <p className="text-xs text-[#3d4551] mt-0.5">
                Active unresolved reports across municipal sectors
              </p>
            </div>

            {/* Severity Distribution Bar */}
            <div className="space-y-2.5 text-xs font-mono tabular-nums">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#c31c2e]">Critical Severity</span>
                  <span className="text-[#1b1b1b]">{criticalCount} active</span>
                </div>
                <div className="w-full h-1.5 bg-[#f9f9f7] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#c95b5b]"
                    style={{
                      width: `${Math.min(
                        100,
                        (criticalCount / Math.max(1, activeUnresolved.length)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#946300]">High Severity</span>
                  <span className="text-[#1b1b1b]">{highCount} active</span>
                </div>
                <div className="w-full h-1.5 bg-[#f9f9f7] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#c8934b]"
                    style={{
                      width: `${Math.min(
                        100,
                        (highCount / Math.max(1, activeUnresolved.length)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#3d4551]">Moderate / Low Severity</span>
                  <span className="text-[#1b1b1b]">{moderateCount + lowCount} active</span>
                </div>
                <div className="w-full h-1.5 bg-[#f9f9f7] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#8a96b8]"
                    style={{
                      width: `${Math.min(
                        100,
                        ((moderateCount + lowCount) / Math.max(1, activeUnresolved.length)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Hourly Temperature & Snow Chance Trend with SVG Area Curve */}
            {weather && weather.hourlyForecast.length > 0 && (() => {
              const slots = weather.hourlyForecast.slice(0, 6);
              const temps = slots.map((s) => s.tempF);
              const minT = Math.min(...temps) - 3;
              const maxT = Math.max(...temps) + 3;
              const rangeT = Math.max(1, maxT - minT);
              const w = 340;
              const h = 68;
              const pts = slots.map((s, idx) => {
                const x = 18 + (idx / Math.max(1, slots.length - 1)) * (w - 36);
                const y = h - 14 - ((s.tempF - minT) / rangeT) * (h - 28);
                return { x, y, ...s };
              });
              const lineD = pts
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                .join(' ');
              const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`;
              return (
                <div className="pt-4 border-t border-[#d6d7d9] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1b1b1b]">
                      18-Hour Meteorological Trajectory
                    </span>
                    <span className="text-[11px] font-mono text-[#005ea2]">Temp (°F) &amp; Snow %</span>
                  </div>
                  <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-2">
                    <svg
                      viewBox={`0 0 ${w} ${h}`}
                      className="w-full h-16 overflow-visible"
                      role="img"
                      aria-label="18-hour temperature forecast curve"
                    >
                      <defs>
                        <linearGradient id="fgCmdTempGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#3d6317" stopOpacity="0.3" />
                          <stop offset="100%" stopColor="#3d6317" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      <path d={areaD} fill="url(#fgCmdTempGrad)" />
                      <path
                        d={lineD}
                        fill="none"
                        stroke="#3d6317"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      {pts.map((p, idx) => (
                        <g key={idx}>
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r="2.8"
                            fill="#ffffff"
                            stroke="#3d6317"
                            strokeWidth="1.5"
                          />
                          <text
                            x={p.x}
                            y={p.y - 6}
                            textAnchor="middle"
                            fill="#1b1b1b"
                            fontSize="9.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {p.tempF}°
                          </text>
                        </g>
                      ))}
                    </svg>
                    <div className="grid grid-cols-6 divide-x divide-[#232630] border-t border-[#d6d7d9] pt-1.5 text-center font-mono tabular-nums text-[10px]">
                      {slots.map((slot, idx) => (
                        <div key={idx} className="px-1">
                          <div className="text-[#5b616b]">{slot.timeLabel}</div>
                          <div className="text-[#005ea2]">{slot.snowChancePct}%</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Tamper-Evident SHA-256 Hash-Chained Operational Audit Ledger */}
            <div className="pt-4 border-t border-[#d6d7d9] space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-[#1b1b1b]">
                  SHA-256 Hash-Chained Audit Ledger
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAuditVerifiedBanner(
                      auditChainStatus.valid
                        ? `Verified ${auditChainStatus.verifiedCount} chained blocks · Head ${auditChainStatus.headHash}`
                        : `Integrity fault at ${auditChainStatus.brokenAtId}`
                    )
                  }
                  className="px-2 py-0.5 text-[11px] font-mono bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#3d6317] border border-[#c6c8cb] rounded"
                >
                  Verify Chain
                </button>
              </div>
              {auditVerifiedBanner && (
                <div className="p-2 bg-[#f9f9f7] border border-[#c6c8cb] rounded text-[11px] font-mono text-[#3d6317]">
                  {auditVerifiedBanner}
                </div>
              )}
              <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                {auditLogs.slice(0, 3).map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#3d4551]">
                      <span>
                        {log.action} · {log.targetId}
                      </span>
                      <span>{log.timestamp}</span>
                    </div>
                    <div className="text-[#1b1b1b]">{log.detail}</div>
                    <div className="text-[10px] font-mono text-[#5b616b] truncate">
                      Hash: {log.entryHash} ← {log.prevHash.slice(0, 14)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#d6d7d9] flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('incidents')}
              className="w-full py-2 px-3 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors"
            >
              Open Incident Triage & Dispatch Queue →
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Panel: Plow-Aware Emergency & Warming Shelter Route Planner */}
      {activeRoutePlan && (
        <div className="p-5 bg-white border border-[#d6d7d9] rounded-md space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#d6d7d9] pb-3">
            <div>
              <div className="text-xs font-mono text-[#3d4551]">
                01B. Frostline De-Icing Model Plow-Aware Emergency &amp; Warming Shelter Routing
              </div>
              <h2 className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                Winter Travel Time &amp; Heavy Snowplow Escort Route Planner
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setShowRouteOverlay(!showRouteOverlay)}
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                showRouteOverlay
                  ? 'bg-[#3d6317] text-white border-[#3d6317]'
                  : 'bg-[#f9f9f7] text-[#1b1b1b] border-[#d6d7d9]'
              }`}
            >
              {showRouteOverlay ? 'Route Trajectory Visible on Map' : 'Show Route Trajectory on Map'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs min-w-0">
              <div className="min-w-0">
                <label htmlFor="routeOriginSelect" className="block text-[#3d4551] mb-1">
                  Origin Incident / Sector Block
                </label>
                <select
                  id="routeOriginSelect"
                  value={routeOriginIncidentId}
                  onChange={(e) => setRouteOriginIncidentId(e.target.value)}
                  className="w-full max-w-full truncate px-2.5 py-2 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                >
                  {incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      {inc.id} — {inc.locationName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label htmlFor="routeDestSelect" className="block text-[#3d4551] mb-1">
                  Destination Warming Shelter / Trauma Hub
                </label>
                <select
                  id="routeDestSelect"
                  value={routeDestResourceId}
                  onChange={(e) => setRouteDestResourceId(e.target.value)}
                  className="w-full max-w-full truncate px-2.5 py-2 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                >
                  {resources.map((res) => (
                    <option key={res.id} value={res.id}>
                      {res.name} ({res.capacityMax - res.capacityCurrent} open)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 border border-[#d6d7d9] rounded bg-[#f9f9f7] divide-y sm:divide-y-0 sm:divide-x divide-[#232630] font-mono text-xs tabular-nums">
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">Route Distance</div>
                <div className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                  {activeRoutePlan.distanceMiles} mi
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">Winter vs Dry ETA</div>
                <div className="text-base font-semibold text-[#1b1b1b] mt-0.5">
                  {activeRoutePlan.winterPlowAdjustedMinutes}m{' '}
                  <span className="text-xs text-[#5b616b]">
                    (Dry {activeRoutePlan.dryPavementMinutes}m)
                  </span>
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">511 Passability</div>
                <div
                  className={`text-base font-semibold mt-0.5 ${
                    activeRoutePlan.corridorPassability >= 75
                      ? 'text-[#3d6317]'
                      : activeRoutePlan.corridorPassability >= 45
                      ? 'text-[#946300]'
                      : 'text-[#c31c2e]'
                  }`}
                >
                  {activeRoutePlan.corridorPassability} / 100
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#3d4551] font-sans">Plow Escort</div>
                <div
                  className={`text-base font-semibold mt-0.5 ${
                    activeRoutePlan.requiresHeavyPlowEscort ? 'text-[#c31c2e]' : 'text-[#3d6317]'
                  }`}
                >
                  {activeRoutePlan.requiresHeavyPlowEscort ? 'REQUIRED' : 'Clear'}
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs text-[#1b1b1b] font-mono pt-2 border-t border-[#d6d7d9]">
            <strong className="text-[#1b1b1b]">Routing Advisory:</strong>{' '}
            {activeRoutePlan.routingAdvisory}
          </div>
        </div>
      )}
    </div>
  );
};
