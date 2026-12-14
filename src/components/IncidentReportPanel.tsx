import React, { useMemo, useRef, useState } from 'react';
import { CloudOff, Mic, MicOff, Send, Wifi } from 'lucide-react';
import {
  AssistanceRequest,
  detectNearbyCorroboratingIncidents,
  EmergencyResource,
  IncidentCategory,
  IncidentRecord,
  IncidentSeverity,
  IncidentSubmissionInput,
  OfflineQueuedIncident,
  validateIncidentSubmission,
} from '../utils/frostguardLogic';
import { LeafletCommandMap } from './LeafletCommandMap';

interface IncidentReportPanelProps {
  authToken?: string | null;
  incidents: IncidentRecord[];
  resources: EmergencyResource[];
  assistanceRequests: AssistanceRequest[];
  offlineQueue: OfflineQueuedIncident[];
  isOfflineMode: boolean;
  onToggleOfflineMode: (offline: boolean) => void;
  onSubmitIncident: (input: IncidentSubmissionInput) => Promise<IncidentRecord | null>;
  onCorroborateIncident?: (incidentId: string, note: string) => Promise<void>;
  onSyncOfflineQueue: () => Promise<void>;
  onNavigateToCommand: () => void;
}

const INCIDENT_CATEGORIES: IncidentCategory[] = [
  'Snow-covered or blocked roads',
  'Dangerous icy surfaces',
  'Power outages',
  'Heating failures',
  'Damaged infrastructure',
  'Flooding caused by winter conditions',
  'People requiring assistance',
  'Other winter-related hazards',
];

const SEVERITY_OPTIONS: Array<{ value: IncidentSeverity; label: string; desc: string }> = [
  {
    value: 'Low',
    label: 'Low',
    desc: 'Minor localized winter nuisance; no immediate road or utility block',
  },
  {
    value: 'Moderate',
    label: 'Moderate',
    desc: 'Partial lane drift or localized icy patch requiring sanding',
  },
  {
    value: 'High',
    label: 'High',
    desc: 'Blocked arterial road, heating loss, or multi-home power outage',
  },
  {
    value: 'Critical',
    label: 'Critical',
    desc: 'Immediate severe hazard obstructing emergency access or life safety',
  },
];

export const IncidentReportPanel: React.FC<IncidentReportPanelProps> = ({
  authToken,
  incidents,
  resources,
  assistanceRequests,
  offlineQueue,
  isOfflineMode,
  onToggleOfflineMode,
  onSubmitIncident,
  onCorroborateIncident,
  onSyncOfflineQueue,
  onNavigateToCommand,
}) => {
  const [formState, setFormState] = useState<IncidentSubmissionInput>({
    category: 'Snow-covered or blocked roads',
    title: '',
    description: '',
    locationName: '',
    lat: 44.9795,
    lng: -93.2635,
    severity: 'High',
    photoCaption: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<IncidentRecord | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);

  // Voice Memo Transcription State (gemini-3.5-transcribe)
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [transcribingAudio, setTranscribingAudio] = useState(false);
  const [voiceEngineLabel, setVoiceEngineLabel] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const transcribeBase64Audio = async (base64Audio: string, mimeType: string) => {
    setTranscribingAudio(true);
    setVoiceError(null);
    try {
      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ audioData: base64Audio, mimeType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVoiceError(
          data.error || 'Voice transcription failed. Your form inputs were preserved — enter details manually.'
        );
        return;
      }
      if (data.transcript) {
        setVoiceEngineLabel(data.engine || 'Live Audio Transcription (gemini-3.5-transcribe)');
        setFormState((prev) => ({
          ...prev,
          title:
            prev.title.trim().length > 0
              ? prev.title
              : data.transcript.slice(0, 72) + (data.transcript.length > 72 ? '...' : ''),
          description: data.transcript,
          category: (INCIDENT_CATEGORIES.includes(data.suggestedCategory)
            ? data.suggestedCategory
            : prev.category) as IncidentCategory,
          severity: (data.suggestedSeverity || prev.severity) as IncidentSeverity,
        }));
      }
    } catch {
      setVoiceError('Unable to reach audio transcription endpoint. Please enter your report manually.');
    } finally {
      setTranscribingAudio(false);
    }
  };

  const handleToggleVoiceRecording = async () => {
    setVoiceError(null);
    if (isRecordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingAudio(false);
      return;
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setVoiceError(
        'Microphone capture is not supported in this browser context. Please type your incident report manually.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64 = String(reader.result || '').split(',')[1] || '';
          transcribeBase64Audio(base64, blob.type || 'audio/webm');
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
    } catch {
      setVoiceError(
        'Microphone permission denied or unavailable. Your existing form inputs are preserved — please enter the report manually.'
      );
    }
  };

  const nearbyClusterMatches = useMemo(
    () =>
      detectNearbyCorroboratingIncidents(
        formState.lat,
        formState.lng,
        formState.category,
        incidents,
        0.85
      ),
    [formState.lat, formState.lng, formState.category, incidents]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateIncidentSubmission(formState);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    setQueuedNotice(null);

    try {
      const created = await onSubmitIncident(formState);
      if (created) {
        setLastSubmitted(created);
      } else if (isOfflineMode) {
        setQueuedNotice(
          `Report "${formState.title}" saved to persistent browser offline resilience queue (Pending Synchronization).`
        );
      }
      setFormState({
        category: 'Snow-covered or blocked roads',
        title: '',
        description: '',
        locationName: '',
        lat: 44.9795,
        lng: -93.2635,
        severity: 'High',
        photoCaption: '',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#d6d7d9] pb-4">
        <div>
          <div className="text-xs font-mono text-[#3d4551]">
            05. Citizen Hazard Intake, Spatial Duplicate Detector &amp; Offline Queue
          </div>
          <h1 className="text-2xl font-semibold text-[#1b1b1b] mt-1">
            Citizen Winter Incident Reporting & Status Tracker
          </h1>
          <p className="text-xs text-[#3d4551] mt-0.5">
            Submit winter road hazards, power outages, or heating failures. All citizen reports
            enter the responder verification queue as unverified submissions.
          </p>
        </div>

        {/* Offline-Tolerant Experience Toggle */}
        <div className="flex items-center gap-2 p-1.5 bg-white border border-[#d6d7d9] rounded-md">
          <button
            type="button"
            onClick={() => onToggleOfflineMode(!isOfflineMode)}
            className={`px-3 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              isOfflineMode
                ? 'bg-[#3d6317] text-white'
                : 'bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#d6d7d9]'
            }`}
          >
            {isOfflineMode ? (
              <>
                <CloudOff className="w-3.5 h-3.5" />
                <span>Offline Queue Mode Active</span>
              </>
            ) : (
              <>
                <Wifi className="w-3.5 h-3.5 text-[#3d6317]" />
                <span>Online Direct Sync (Simulate Outage)</span>
              </>
            )}
          </button>

          {offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={onSyncOfflineQueue}
              className="px-3 py-1.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors whitespace-nowrap shrink-0"
            >
              Sync {offlineQueue.length} Queued Report(s) Now
            </button>
          )}
        </div>
      </div>

      {/* Confirmation or Offline Queue Alert */}
      {lastSubmitted && (
        <div
          role="status"
          className="p-4 bg-white border border-[#2e4238] rounded-md flex flex-wrap items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="text-xs font-mono text-[#3d6317]">
              REPORT CONFIRMED · ID: {lastSubmitted.id} · STATUS:{' '}
              {lastSubmitted.status.toUpperCase()} (UNVERIFIED)
            </div>
            <div className="text-sm font-semibold text-[#1b1b1b]">
              &ldquo;{lastSubmitted.title}&rdquo; logged at {lastSubmitted.locationName}
            </div>
            <p className="text-xs text-[#3d4551]">
              Your report is now visible in the Incident Triage Queue awaiting Responder
              verification.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToCommand}
            className="px-4 py-2 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            View in Incident Triage Queue →
          </button>
        </div>
      )}

      {queuedNotice && (
        <div
          role="status"
          className="p-4 bg-white border border-[#b45309] rounded-md flex flex-wrap items-center justify-between gap-4 text-xs text-[#1b1b1b]"
        >
          <div>
            <strong className="font-semibold text-[#946300]">
              PENDING SYNCHRONIZATION (PERSISTENT OFFLINE QUEUE):
            </strong>{' '}
            {queuedNotice}
          </div>
          <button
            type="button"
            onClick={onSyncOfflineQueue}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors whitespace-nowrap shrink-0"
          >
            Reconnect & Synchronize Now
          </button>
        </div>
      )}

      {/* Spatial Proximity / Duplicate Cluster Detector Banner */}
      {nearbyClusterMatches.length > 0 && (
        <div className="p-4 bg-white border border-[#c6c8cb] rounded-md space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="text-[#946300]">
              SPATIAL PROXIMITY DETECTOR · {nearbyClusterMatches.length} ACTIVE INCIDENT(S) NEAR{' '}
              {formState.lat.toFixed(4)}°N, {formState.lng.toFixed(4)}°W
            </span>
            <span className="text-[#3d4551]">Prevent Duplicate Dispatch</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {nearbyClusterMatches.slice(0, 2).map(({ incident, distanceMiles }) => (
              <div
                key={incident.id}
                className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-mono text-[11px] text-[#3d4551]">
                    {incident.id} · {distanceMiles} mi away · {incident.corroboratedByCount || 1}{' '}
                    witness(es)
                  </div>
                  <div className="font-medium text-[#1b1b1b] mt-0.5">{incident.title}</div>
                  <div className="text-[#5b616b] text-[11px]">{incident.locationName}</div>
                </div>
                {onCorroborateIncident && (
                  <button
                    type="button"
                    onClick={() =>
                      onCorroborateIncident(
                        incident.id,
                        formState.description.trim() ||
                          `Witness corroborated hazard at ${
                            formState.locationName || incident.locationName
                          }.`
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded whitespace-nowrap shrink-0"
                  >
                    +1 Corroborate Report
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Columns: Structured Intake Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-7 bg-white border border-[#d6d7d9] rounded-md p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d6d7d9] pb-3">
            <div>
              <h2 className="text-base font-semibold text-[#1b1b1b]">
                Submit New Winter Incident Report
              </h2>
              <p className="text-xs text-[#3d4551]">
                Type details below or use Field Voice Memo &amp; Radio Transcription
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={transcribingAudio}
                onClick={handleToggleVoiceRecording}
                className={`px-3 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 border transition-colors ${
                  isRecordingAudio
                    ? 'bg-[#dc7676]/20 text-[#c31c2e] border-[#c31c2e]'
                    : 'bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border-[#c6c8cb]'
                }`}
              >
                {isRecordingAudio ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>Stop & Transcribe Mic</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5 text-[#3d6317]" />
                    <span>{transcribingAudio ? 'Transcribing...' : 'Voice Memo Mic'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {voiceError && (
            <div
              role="alert"
              className="px-3 py-2 bg-[#fbf3f4] border border-[#c31c2e] rounded text-xs text-[#c31c2e]"
            >
              {voiceError}
            </div>
          )}

          {voiceEngineLabel && (
            <div className="px-3 py-2 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[11px] font-mono text-[#3d6317] flex items-center justify-between">
              <span>Voice Intake Auto-Populated via {voiceEngineLabel}</span>
              <span className="text-[#3d4551]">Verify fields before submitting</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="reportCategory"
                className="block text-xs font-medium text-[#1b1b1b] mb-1.5"
              >
                Incident Category *
              </label>
              <select
                id="reportCategory"
                value={formState.category}
                onChange={(e) =>
                  setFormState({ ...formState, category: e.target.value as IncidentCategory })
                }
                className="w-full px-3 py-2 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded-md text-[#1b1b1b] focus:outline-none focus:border-zinc-500"
              >
                {INCIDENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {errors.category && (
                <p role="alert" className="text-xs text-[#c31c2e] mt-1">
                  {errors.category}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="reportLocationName"
                className="block text-xs font-medium text-[#1b1b1b] mb-1.5"
              >
                Intersection, Landmark, or Corridor *
              </label>
              <input
                id="reportLocationName"
                type="text"
                value={formState.locationName}
                onChange={(e) => setFormState({ ...formState, locationName: e.target.value })}
                placeholder="e.g. Washington Ave & 3rd Ave N"
                className="w-full px-3 py-2 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded-md text-[#1b1b1b] focus:outline-none focus:border-zinc-500"
              />
              {errors.locationName && (
                <p role="alert" className="text-xs text-[#c31c2e] mt-1">
                  {errors.locationName}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="reportTitle" className="block text-xs font-medium text-[#1b1b1b] mb-1.5">
              Short Incident Summary *
            </label>
            <input
              id="reportTitle"
              type="text"
              value={formState.title}
              onChange={(e) => setFormState({ ...formState, title: e.target.value })}
              placeholder="e.g. Snowdrift & Stalled Transit Bus Blocking Northbound Lanes"
              className="w-full px-3 py-2 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded-md text-[#1b1b1b] focus:outline-none focus:border-zinc-500"
            />
            {errors.title && (
              <p role="alert" className="text-xs text-[#c31c2e] mt-1">
                {errors.title}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="reportDescription"
              className="block text-xs font-medium text-[#1b1b1b] mb-1.5"
            >
              Detailed Hazard Description & Observed Conditions *
            </label>
            <textarea
              id="reportDescription"
              rows={3}
              value={formState.description}
              onChange={(e) => setFormState({ ...formState, description: e.target.value })}
              placeholder="Describe road blockage depth, icing extent, number of affected homes, or safety risks..."
              className="w-full px-3 py-2 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded-md text-[#1b1b1b] focus:outline-none focus:border-zinc-500"
            />
            {errors.description && (
              <p role="alert" className="text-xs text-[#c31c2e] mt-1">
                {errors.description}
              </p>
            )}
          </div>

          <div>
            <span className="block text-xs font-medium text-[#1b1b1b] mb-1.5">
              Observed Severity Level *
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SEVERITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFormState({ ...formState, severity: opt.value })}
                  className={`p-3 text-left rounded-md border transition-colors ${
                    formState.severity === opt.value
                      ? 'bg-[#f2f5ee] border-zinc-400 text-[#1b1b1b]'
                      : 'bg-[#f9f9f7] border-[#d6d7d9] text-[#3d4551] hover:border-[#c6c8cb]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1b1b1b]">{opt.label}</div>
                  <div className="text-[11px] text-[#3d4551] mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="reportLat" className="block text-xs font-medium text-[#1b1b1b] mb-1">
                Latitude (Click map to set)
              </label>
              <input
                id="reportLat"
                type="number"
                step="0.0001"
                value={formState.lat}
                onChange={(e) => setFormState({ ...formState, lat: Number(e.target.value) })}
                className="w-full px-3 py-1.5 text-xs font-mono bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              />
            </div>

            <div>
              <label htmlFor="reportLng" className="block text-xs font-medium text-[#1b1b1b] mb-1">
                Longitude (Click map to set)
              </label>
              <input
                id="reportLng"
                type="number"
                step="0.0001"
                value={formState.lng}
                onChange={(e) => setFormState({ ...formState, lng: Number(e.target.value) })}
                className="w-full px-3 py-1.5 text-xs font-mono bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              />
            </div>

            <div>
              <label
                htmlFor="reportPhotoCaption"
                className="block text-xs font-medium text-[#1b1b1b] mb-1"
              >
                Optional Photo Evidence Note
              </label>
              <input
                id="reportPhotoCaption"
                type="text"
                value={formState.photoCaption || ''}
                onChange={(e) => setFormState({ ...formState, photoCaption: e.target.value })}
                placeholder="e.g. Photo of iced transformer"
                className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-[#d6d7d9]">
            <p className="text-xs text-[#3d4551]">
              For immediate life-threatening emergencies, always contact local emergency services
              directly.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isOfflineMode
                  ? 'Queue Report Locally (Offline Mode)'
                  : submitting
                  ? 'Submitting Report...'
                  : 'Submit Winter Incident Report'}
              </span>
            </button>
          </div>
        </form>

        {/* Right 5 Columns: Interactive Coordinate Picker Map & Live Status Tracker */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#d6d7d9] rounded-md p-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1b1b1b]">
                Click Map to Pinpoint Exact Hazard Coordinates
              </h3>
              <p className="text-xs text-[#3d4551] font-mono mt-0.5">
                Selected Coordinates: {formState.lat.toFixed(4)}°N, {formState.lng.toFixed(4)}°W
              </p>
            </div>
            <LeafletCommandMap
              incidents={incidents}
              resources={resources}
              assistanceRequests={assistanceRequests}
              layerFilter="incidents"
              onPickCoordinates={(lat, lng) => setFormState({ ...formState, lat, lng })}
              heightClass="h-[240px]"
            />
          </div>

          {/* Pending Offline Sync Queue + Recent Submitted Reports Tracker */}
          <div className="bg-white border border-[#d6d7d9] rounded-md p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#1b1b1b]">
              Incident Status Tracking & Synchronization Ledger
            </h3>

            {offlineQueue.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-mono text-[#946300]">
                  PERSISTENT BROWSER OFFLINE QUEUE ({offlineQueue.length})
                </div>
                {offlineQueue.map((item) => (
                  <div
                    key={item.idempotencyKey}
                    className="p-2.5 bg-[#f9f9f7] border border-[#b45309] rounded text-xs space-y-0.5"
                  >
                    <div className="font-semibold text-[#1b1b1b]">{item.payload.title}</div>
                    <div className="text-[#3d4551]">
                      {item.payload.category} · {item.payload.locationName} · Status:{' '}
                      {item.status.toUpperCase()} (Key: {item.idempotencyKey.slice(0, 8)}
                      {item.attempts > 0 ? ` · Retries: ${item.attempts}` : ''})
                    </div>
                    {item.lastError && (
                      <div className="text-[11px] text-[#c31c2e]">{item.lastError}</div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {incidents.slice(0, 5).map((inc) => (
                <div
                  key={inc.id}
                  className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#3d4551]">
                    <span>
                      {inc.id} · {inc.reportedAt} · {inc.corroboratedByCount || 1} report(s)
                    </span>
                    <span className={inc.verified ? 'text-[#3d6317]' : 'text-[#946300]'}>
                      {inc.status} ({inc.verified ? 'Verified' : 'Unverified'})
                    </span>
                  </div>
                  <div className="font-medium text-[#1b1b1b]">{inc.title}</div>
                  <div className="text-[#3d4551]">
                    {inc.locationName}
                    {inc.assignedTeam ? ` · Assigned: ${inc.assignedTeam}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
