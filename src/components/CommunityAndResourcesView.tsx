import React, { useRef, useState } from 'react';
import {
  Bell,
  Building2,
  HeartHandshake,
  Languages,
  Mic,
  MicOff,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import {
  AppNotification,
  AssistanceRequest,
  canPerformAction,
  EmergencyResource,
  IncidentRecord,
  UserProfile,
  UserRole,
} from '../utils/frostguardLogic';
import { LeafletCommandMap } from './LeafletCommandMap';

interface CommunityAndResourcesViewProps {
  currentUser: UserProfile;
  authToken?: string | null;
  activeTab: 'community' | 'resources' | 'alerts';
  assistanceRequests: AssistanceRequest[];
  resources: EmergencyResource[];
  incidents: IncidentRecord[];
  notifications: AppNotification[];
  onCreateAssistanceRequest: (payload: {
    category: AssistanceRequest['category'];
    title: string;
    description: string;
    approximateLocation: string;
    urgency: AssistanceRequest['urgency'];
  }) => Promise<void>;
  onRegisterVolunteer: (requestId: string, markCompleted?: boolean) => Promise<void>;
  onMarkNotificationRead: (notifId: string) => void;
  onBroadcastAnnouncement: (title: string, message: string) => Promise<void>;
  onSwitchRole: (role: UserRole) => void;
  onSwitchTab?: (tab: 'community' | 'resources' | 'alerts') => void;
}

const ASSISTANCE_CATEGORIES: AssistanceRequest['category'][] = [
  'Checking on isolated neighbors',
  'Delivering essential supplies',
  'Providing transportation information',
  'Helping locate accessible community resources',
  'Requesting assistance with basic winter preparedness',
];

const RESOURCE_CATEGORIES: EmergencyResource['category'][] = [
  'Emergency shelters',
  'Warming centers',
  'Community support centers',
  'Public assistance locations',
  'Medical facilities',
  'Public information services',
];

const SHELTER_PHRASEBOOK: Record<
  string,
  { label: string; en: string; translated: string }
> = {
  es: {
    label: 'Spanish (Español)',
    en: 'Welcome to North Commons Warming & Microgrid Hub. Heated cots, hot meals, and medical device charging are available 24/7.',
    translated:
      'Bienvenido al Centro de Calefacción y Microrred de North Commons. Hay catres con calefacción, comidas calientes y carga para dispositivos médicos disponibles las 24 horas.',
  },
  so: {
    label: 'Somali (Af-Soomaali)',
    en: 'Welcome to North Commons Warming & Microgrid Hub. Heated cots, hot meals, and medical device charging are available 24/7.',
    translated:
      'Ku soo dhawoow Xarunta Diirimaadka iyo Korontada ee North Commons. Sariiro diiran, cunto kulul, iyo dallacaadda qalabka caafimaadka ayaa diyaar ah 24/7.',
  },
  fr: {
    label: 'French (Français)',
    en: 'Welcome to North Commons Warming & Microgrid Hub. Heated cots, hot meals, and medical device charging are available 24/7.',
    translated:
      'Bienvenue au centre de réchauffement et microréseau North Commons. Lits chauffés, repas chauds et recharge pour appareils médicaux disponibles 24h/24.',
  },
};

export const CommunityAndResourcesView: React.FC<CommunityAndResourcesViewProps> = ({
  currentUser,
  authToken,
  activeTab,
  assistanceRequests,
  resources,
  incidents,
  notifications,
  onCreateAssistanceRequest,
  onRegisterVolunteer,
  onMarkNotificationRead,
  onBroadcastAnnouncement,
  onSwitchRole,
  onSwitchTab,
}) => {
  // Community Assistance State
  const [aidCategoryFilter, setAidCategoryFilter] = useState<string>('All');
  const [showAidForm, setShowAidForm] = useState(false);
  const [newAid, setNewAid] = useState({
    category: ASSISTANCE_CATEGORIES[0],
    title: '',
    description: '',
    approximateLocation: '',
    urgency: 'Elevated' as AssistanceRequest['urgency'],
  });
  const [aidFormError, setAidFormError] = useState<string | null>(null);

  // Resource Directory State
  const [resourceCategoryFilter, setResourceCategoryFilter] = useState<string>('All');
  const [resourceSearch, setResourceSearch] = useState('');
  const [resourceSort, setResourceSort] = useState<'name' | 'availability'>('availability');

  // Notification & Admin Broadcast State
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  // Live Shelter Speech-to-Speech Interpreter State (gemini-4-live-translate)
  const [targetLang, setTargetLang] = useState<'es' | 'so' | 'fr'>('es');
  const [liveSessionActive, setLiveSessionActive] = useState(false);
  const [liveInputTranscript, setLiveInputTranscript] = useState<string>('');
  const [liveOutputTranscript, setLiveOutputTranscript] = useState<string>('');
  const [liveStatusNote, setLiveStatusNote] = useState<string>(
    'Ready for warming-shelter multilingual intake (EN ↔ ES / SO / FR)'
  );
  const wsRef = useRef<WebSocket | null>(null);

  // Acoustic Voice Broadcast State (gemini-3.5-speech)
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsStatus, setTtsStatus] = useState<string | null>(null);

  const playPcm24kBase64 = async (base64: string) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const pcm16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) float32[i] = pcm16[i] / 32768;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ sampleRate: 24000 });
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start();
  };

  const handleSynthesizeBroadcastAudio = async (customText?: string) => {
    const textToSpeak =
      (customText && customText.trim()) ||
      broadcastMsg.trim() ||
      'Frostline Emergency Bulletin: Verify local warming center openings and follow winter carbon monoxide safety guidelines.';
    setTtsLoading(true);
    setTtsStatus(null);
    try {
      const res = await fetch('/api/audio/broadcast-tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ text: textToSpeak, voiceName: 'Kore' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTtsStatus(data.error || 'Unable to synthesize broadcast audio.');
        return;
      }
      setTtsStatus(`${data.engine}${data.unavailableReason ? ` (${data.unavailableReason})` : ''}`);
      if (data.audioBase64) {
        const mime = data.mimeType || 'audio/wav';
        if (mime.includes('wav') || mime.includes('mpeg') || mime.includes('ogg')) {
          const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
          await audio.play();
        } else {
          await playPcm24kBase64(data.audioBase64);
        }
      } else if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(textToSpeak);
        window.speechSynthesis.speak(utter);
      }
    } catch {
      setTtsStatus('Unable to reach acoustic broadcast server endpoint.');
    } finally {
      setTtsLoading(false);
    }
  };

  const handleToggleLiveInterpreter = () => {
    if (liveSessionActive) {
      wsRef.current?.close();
      wsRef.current = null;
      setLiveSessionActive(false);
      setLiveStatusNote('Live interpreter session closed.');
      return;
    }

    if (!authToken) {
      setLiveStatusNote('Authentication required before opening live shelter interpreter stream.');
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/live-translate?source=en&target=${encodeURIComponent(
      targetLang
    )}&token=${encodeURIComponent(authToken)}`;
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      setLiveSessionActive(true);
      setLiveStatusNote(`Connecting to live shelter interpreter (EN ↔ ${targetLang.toUpperCase()})...`);

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'ready') {
            setLiveStatusNote(
              `Connected: ${msg.mode} (EN ↔ ${String(msg.targetLang).toUpperCase()})`
            );
          } else if (msg.type === 'serverContent') {
            const sc = msg.payload?.serverContent;
            if (sc?.inputTranscription?.text) {
              setLiveInputTranscript((prev) => prev + sc.inputTranscription.text);
            }
            if (sc?.outputTranscription?.text) {
              setLiveOutputTranscript((prev) => prev + sc.outputTranscription.text);
            }
            const audioPart = sc?.modelTurn?.parts?.find(
              (p: { inlineData?: { data?: string } }) => p.inlineData?.data
            );
            if (audioPart?.inlineData?.data) {
              playPcm24kBase64(audioPart.inlineData.data).catch(() => {});
            }
          } else if (msg.type === 'error') {
            setLiveStatusNote(
              `Live translation unavailable (${msg.message || 'provider error'}). Showing static reference phrasebook (${SHELTER_PHRASEBOOK[targetLang].label}) — NOT a live translation.`
            );
            setLiveInputTranscript(SHELTER_PHRASEBOOK[targetLang].en);
            setLiveOutputTranscript(SHELTER_PHRASEBOOK[targetLang].translated);
            setLiveSessionActive(false);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        setLiveStatusNote(
          `Live interpreter WebSocket unavailable. Showing static reference phrasebook (${SHELTER_PHRASEBOOK[targetLang].label}) — NOT a live translation.`
        );
        setLiveInputTranscript(SHELTER_PHRASEBOOK[targetLang].en);
        setLiveOutputTranscript(SHELTER_PHRASEBOOK[targetLang].translated);
        setLiveSessionActive(false);
      };
    } catch {
      setLiveStatusNote('Unable to open WebSocket connection for live translation.');
      setLiveSessionActive(false);
    }
  };

  const filteredAssistance = assistanceRequests.filter((req) => {
    if (aidCategoryFilter !== 'All' && req.category !== aidCategoryFilter) return false;
    return true;
  });

  const filteredResources = resources
    .filter((res) => {
      if (resourceCategoryFilter !== 'All' && res.category !== resourceCategoryFilter) return false;
      if (resourceSearch.trim() !== '') {
        const q = resourceSearch.toLowerCase();
        return (
          res.name.toLowerCase().includes(q) ||
          res.address.toLowerCase().includes(q) ||
          res.services.some((s) => s.toLowerCase().includes(q)) ||
          res.accessibilityInfo.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (resourceSort === 'availability') {
        const availA = a.capacityMax - a.capacityCurrent;
        const availB = b.capacityMax - b.capacityCurrent;
        return availB - availA;
      }
      return a.name.localeCompare(b.name);
    });

  const filteredNotifications = notifications.filter((n) =>
    notifFilter === 'unread' ? !n.read : true
  );

  const handleSubmitAidRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      newAid.title.trim().length < 4 ||
      newAid.description.trim().length < 8 ||
      newAid.approximateLocation.trim().length < 3
    ) {
      setAidFormError(
        'Please provide a title (4+ chars), description (8+ chars), and neighborhood location.'
      );
      return;
    }
    setAidFormError(null);
    await onCreateAssistanceRequest(newAid);
    setNewAid({
      category: ASSISTANCE_CATEGORIES[0],
      title: '',
      description: '',
      approximateLocation: '',
      urgency: 'Elevated',
    });
    setShowAidForm(false);
  };

  const handleSubmitBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (broadcastTitle.trim().length < 3 || broadcastMsg.trim().length < 5) {
      setBroadcastError('Enter both an announcement title and message.');
      return;
    }
    setBroadcastError(null);
    await onBroadcastAnnouncement(broadcastTitle, broadcastMsg);
    setBroadcastTitle('');
    setBroadcastMsg('');
  };

  const canVolunteer = canPerformAction(currentUser.role, 'register_volunteer_interest');
  const canBroadcast = canPerformAction(currentUser.role, 'broadcast_admin_announcement');
  const unreadCount = notifications.filter((n) => !n.read).length;

  const renderPageHeaderSwitcher = () => (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#d6d7d9] pb-4">
      <div>
        <div className="text-xs font-mono text-[#3d4551]">
          {activeTab === 'community'
            ? '07A. Privacy-Masked Neighbor Mutual Aid Network'
            : activeTab === 'resources'
            ? '07B. Verified Warming Shelter & Facility Directory'
            : '07C. Operational Bulletins & Notification Center'}
        </div>
        <h1 className="text-xl font-semibold text-[#1b1b1b] tracking-tight mt-0.5">
          {activeTab === 'community'
            ? 'Community Winter Mutual Aid Network'
            : activeTab === 'resources'
            ? 'Searchable Winter Emergency Resource Directory'
            : 'In-App Operational Bulletins & Notification Center'}
        </h1>
        <p className="text-xs text-[#3d4551] mt-1">
          {activeTab === 'community'
            ? 'Connect neighbors requesting non-hazardous winter support with community volunteers. Exact addresses are masked to 100-block zones.'
            : activeTab === 'resources'
            ? 'Find emergency shelters, warming centers, medical facilities, and public assistance locations with real-time berth capacity.'
            : 'Track incident reports, verification status transitions, community assistance updates, and administrative bulletins.'}
        </p>
      </div>

      {onSwitchTab && (
        <div className="flex items-center gap-1 p-1 bg-white border border-[#d6d7d9] rounded">
          <button
            type="button"
            onClick={() => onSwitchTab('community')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'community'
                ? 'bg-[#3d6317] text-white font-semibold'
                : 'text-[#3d4551] hover:text-[#1b1b1b]'
            }`}
          >
            <HeartHandshake className="w-3.5 h-3.5" />
            Mutual Aid ({assistanceRequests.length})
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('resources')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'resources'
                ? 'bg-[#3d6317] text-white font-semibold'
                : 'text-[#3d4551] hover:text-[#1b1b1b]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Warming Shelters ({resources.length})
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('alerts')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'alerts'
                ? 'bg-[#3d6317] text-white font-semibold'
                : 'text-[#3d4551] hover:text-[#1b1b1b]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            Bulletins ({unreadCount} Unread)
          </button>
        </div>
      )}
    </div>
  );

  if (activeTab === 'community') {
    return (
      <div className="space-y-6">
        {renderPageHeaderSwitcher()}

        {/* Volunteer Safety & Privacy Boundary Notice + Action Bar */}
        <div className="p-4 bg-white border border-[#d6d7d9] rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 text-xs text-[#3d4551]">
            <ShieldAlert className="w-4 h-4 text-[#946300] shrink-0 mt-0.5" />
            <div>
              <strong className="text-[#1b1b1b]">Volunteer Safety & Privacy Policy:</strong>{' '}
              Community volunteers perform non-hazardous assistance only (porch supply drop-offs,
              sidewalk ramp clearing, sharing transit info, or daytime wellness check-ins). Do not
              attempt medical, electrical, or structural rescue operations.
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAidForm(!showAidForm)}
            className="px-4 py-2 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors whitespace-nowrap shrink-0"
          >
            {showAidForm ? 'Close Request Form' : 'Request Community Assistance'}
          </button>
        </div>

        {/* Multilingual Warming-Shelter Live Interpreter (gemini-4-live-translate) */}
        <div className="p-4 bg-white border border-[#d6d7d9] rounded-md space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Languages className="w-4 h-4 text-[#3d6317]" />
              <div>
                <h2 className="text-sm font-medium text-[#1b1b1b]">
                  Multilingual Warming-Shelter Live Interpreter
                </h2>
                <p className="text-xs text-[#3d4551] font-mono">{liveStatusNote}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={targetLang}
                onChange={(e) => {
                  const next = e.target.value as 'es' | 'so' | 'fr';
                  setTargetLang(next);
                  if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                    wsRef.current.send(
                      JSON.stringify({
                        type: 'switchLang',
                        sourceLanguage: 'en',
                        targetLanguage: next,
                      })
                    );
                  }
                }}
                className="px-2.5 py-1.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              >
                <option value="es">English ↔ Spanish (Español)</option>
                <option value="so">English ↔ Somali (Af-Soomaali)</option>
                <option value="fr">English ↔ French (Français)</option>
              </select>

              <button
                type="button"
                onClick={handleToggleLiveInterpreter}
                className={`px-3 py-1.5 font-medium rounded inline-flex items-center gap-1.5 border transition-colors ${
                  liveSessionActive
                    ? 'bg-[#dc7676]/20 text-[#c31c2e] border-[#c31c2e]'
                    : 'bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#3d6317] border-[#c6c8cb]'
                }`}
              >
                {liveSessionActive ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>Stop Live Stream</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Start Live Interpreter</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setLiveInputTranscript(SHELTER_PHRASEBOOK[targetLang].en);
                  setLiveOutputTranscript(SHELTER_PHRASEBOOK[targetLang].translated);
                  handleSynthesizeBroadcastAudio(SHELTER_PHRASEBOOK[targetLang].translated);
                }}
                className="px-2.5 py-1.5 font-mono bg-[#f9f9f7] hover:bg-[#f2f5ee] text-[#1b1b1b] border border-[#d6d7d9] rounded inline-flex items-center gap-1"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#3d6317]" />
                <span>Translate & Speak Shelter Greeting</span>
              </button>
            </div>
          </div>

          {(liveInputTranscript || liveOutputTranscript) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#d6d7d9] text-xs">
              <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded">
                <div className="font-mono text-[11px] text-[#5b616b]">
                  ENGLISH SHELTER COORDINATOR
                </div>
                <div className="text-[#1b1b1b] mt-1">{liveInputTranscript}</div>
              </div>
              <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded">
                <div className="font-mono text-[11px] text-[#3d6317]">
                  TRANSLATED OUTPUT ({SHELTER_PHRASEBOOK[targetLang].label.toUpperCase()})
                </div>
                <div className="text-[#1b1b1b] mt-1">{liveOutputTranscript}</div>
              </div>
            </div>
          )}
        </div>

        {showAidForm && (
          <form
            onSubmit={handleSubmitAidRequest}
            noValidate
            className="p-5 bg-white border border-[#c6c8cb] rounded-md space-y-4"
          >
            <h2 className="text-sm font-medium text-[#1b1b1b]">
              Submit Community Winter Assistance Request (Privacy-Masked)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="aidCat" className="block text-xs text-[#3d4551] mb-1">
                  Assistance Category
                </label>
                <select
                  id="aidCat"
                  value={newAid.category}
                  onChange={(e) =>
                    setNewAid({
                      ...newAid,
                      category: e.target.value as AssistanceRequest['category'],
                    })
                  }
                  className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                >
                  {ASSISTANCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="aidLoc" className="block text-xs text-[#3d4551] mb-1">
                  Street or Neighborhood (Auto-Masked to Block) *
                </label>
                <input
                  id="aidLoc"
                  type="text"
                  value={newAid.approximateLocation}
                  onChange={(e) => setNewAid({ ...newAid, approximateLocation: e.target.value })}
                  placeholder="e.g. 418 Birchwood Ave"
                  className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                />
              </div>

              <div>
                <label htmlFor="aidUrgency" className="block text-xs text-[#3d4551] mb-1">
                  Urgency Level
                </label>
                <select
                  id="aidUrgency"
                  value={newAid.urgency}
                  onChange={(e) =>
                    setNewAid({
                      ...newAid,
                      urgency: e.target.value as AssistanceRequest['urgency'],
                    })
                  }
                  className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                >
                  <option value="Standard">Standard</option>
                  <option value="Elevated">Elevated</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="aidTitle" className="block text-xs text-[#3d4551] mb-1">
                Short Request Title *
              </label>
              <input
                id="aidTitle"
                type="text"
                value={newAid.title}
                onChange={(e) => setNewAid({ ...newAid, title: e.target.value })}
                placeholder="e.g. Porch Drop-Off of Bottled Water & Battery Lanterns"
                className="w-full px-3 py-1.5 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              />
            </div>

            <div>
              <label htmlFor="aidDescription" className="block text-xs text-[#3d4551] mb-1">
                Request Details & Safe Drop-Off Instructions *
              </label>
              <textarea
                id="aidDescription"
                rows={2}
                value={newAid.description}
                onChange={(e) => setNewAid({ ...newAid, description: e.target.value })}
                placeholder="Describe non-hazardous supplies or preparedness help needed..."
                className="w-full px-3 py-1.5 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              />
            </div>

            {aidFormError && (
              <p role="alert" className="text-xs text-[#c31c2e]">
                {aidFormError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded"
              >
                Publish Community Request
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAidCategoryFilter('All')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              aidCategoryFilter === 'All'
                ? 'bg-[#3d6317] text-white font-semibold'
                : 'bg-white text-[#3d4551] hover:text-[#1b1b1b] border border-[#d6d7d9]'
            }`}
          >
            All Categories ({assistanceRequests.length})
          </button>
          {ASSISTANCE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setAidCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                aidCategoryFilter === cat
                  ? 'bg-[#3d6317] text-white font-semibold'
                  : 'bg-white text-[#3d4551] hover:text-[#1b1b1b] border border-[#d6d7d9]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Assistance Requests List */}
        <div className="divide-y divide-[#232630] border border-[#d6d7d9] bg-white rounded-md">
          {filteredAssistance.map((req) => (
            <div
              key={req.id}
              className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#5b616b]">
                  <span>{req.id}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      req.urgency === 'Urgent'
                        ? 'text-[#c31c2e] font-medium'
                        : req.urgency === 'Elevated'
                        ? 'text-[#946300] font-medium'
                        : 'text-[#005ea2]'
                    }
                  >
                    {req.urgency} Urgency
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#3d4551]">{req.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{req.createdAt}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#3d6317]">
                    {req.moderationVerified ? 'Moderated & Safe' : 'Pending Moderation'}
                  </span>
                </div>

                <h3 className="text-base font-medium text-[#1b1b1b]">{req.title}</h3>
                <div className="text-xs font-mono text-[#005ea2]">
                  Location Zone: {req.approximateLocation} · Requested by {req.requesterDisplayName}
                </div>
                <p className="text-sm text-[#3d4551] leading-relaxed">{req.description}</p>
                <p className="text-[11px] text-[#5b616b]">Safety Boundary: {req.safetyNotice}</p>

                {req.assignedVolunteers.length > 0 && (
                  <div className="text-xs font-mono text-[#3d6317] pt-1">
                    Registered Volunteers: {req.assignedVolunteers.join(', ')}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 shrink-0">
                {req.status === 'Completed' ? (
                  <span className="text-xs font-mono text-[#3d6317]">Status: Completed</span>
                ) : canVolunteer ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onRegisterVolunteer(req.id, false)}
                      className="px-3.5 py-2 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      Register Volunteer Interest
                    </button>
                    <button
                      type="button"
                      onClick={() => onRegisterVolunteer(req.id, true)}
                      className="px-3 py-2 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      Mark Completed
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSwitchRole('Volunteer')}
                    className="px-3.5 py-2 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    Switch to Volunteer Role to Assist
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (activeTab === 'resources') {
    return (
      <div className="space-y-6">
        {renderPageHeaderSwitcher()}

        {/* Search & Category Filter Toolbar */}
        <div className="p-4 bg-white border border-[#d6d7d9] rounded-md space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="resourceDirectorySearch" className="sr-only">
                Search resources by name, service, accessibility feature, or address
              </label>
              <input
                id="resourceDirectorySearch"
                type="search"
                value={resourceSearch}
                onChange={(e) => setResourceSearch(e.target.value)}
                placeholder="Search shelters, warming centers, ADA accessibility, generator charging, pet-friendly..."
                className="w-full px-3.5 py-2 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b] focus:outline-none focus:border-[#9ca1b0]"
              />
            </div>

            <div className="flex items-center gap-2 text-xs shrink-0">
              <label htmlFor="resourceSortSelect" className="text-[#3d4551]">
                Sort By:
              </label>
              <select
                id="resourceSortSelect"
                value={resourceSort}
                onChange={(e) => setResourceSort(e.target.value as 'name' | 'availability')}
                className="px-3 py-2 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              >
                <option value="availability">Available Capacity (Highest First)</option>
                <option value="name">Facility Name (A–Z)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setResourceCategoryFilter('All')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                resourceCategoryFilter === 'All'
                  ? 'bg-[#3d6317] text-white font-semibold'
                  : 'bg-[#f9f9f7] text-[#3d4551] hover:text-[#1b1b1b] border border-[#d6d7d9]'
              }`}
            >
              All Facilities ({resources.length})
            </button>
            {RESOURCE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setResourceCategoryFilter(cat)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  resourceCategoryFilter === cat
                    ? 'bg-[#3d6317] text-white font-semibold'
                    : 'bg-[#f9f9f7] text-[#3d4551] hover:text-[#1b1b1b] border border-[#d6d7d9]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Map Integration + Resource Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5">
            <LeafletCommandMap
              incidents={incidents}
              resources={filteredResources}
              assistanceRequests={assistanceRequests}
              layerFilter="resources"
              heightClass="h-[480px]"
            />
          </div>

          <div className="lg:col-span-7 space-y-3 max-h-[540px] overflow-y-auto pr-1">
            {filteredResources.map((res) => {
              const availableBerths = res.capacityMax - res.capacityCurrent;
              return (
                <div
                  key={res.id}
                  className="p-5 bg-white border border-[#d6d7d9] rounded-md space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#5b616b]">
                    <span>
                      {res.id} · {res.category}
                    </span>
                    <span className="text-[#3d6317]">
                      {res.verificationStatus} ({res.dataOrigin})
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-medium text-[#1b1b1b]">{res.name}</h3>
                    <div className="text-xs text-[#3d4551] mt-0.5">
                      {res.address} · {res.operatingHours}
                    </div>
                  </div>

                  <div className="text-xs text-[#3d4551] space-y-1">
                    <div>
                      <strong className="text-[#1b1b1b]">Available Services:</strong>{' '}
                      {res.services.join(' · ')}
                    </div>
                    <div>
                      <strong className="text-[#1b1b1b]">Accessibility:</strong>{' '}
                      {res.accessibilityInfo}
                    </div>
                    <div>
                      <strong className="text-[#1b1b1b]">Contact:</strong> {res.contactDetails}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#d6d7d9] flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-[#5b616b]">
                      Current Occupancy: {res.capacityCurrent} / {res.capacityMax}
                    </span>
                    <span className="text-[#3d6317] font-medium">
                      {availableBerths} spaces open
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  /* ALERT AND NOTIFICATION CENTER + ADMIN ANNOUNCEMENT CONSOLE */
  return (
    <div className="space-y-6">
      {renderPageHeaderSwitcher()}

      <div className="flex items-center justify-between gap-4">
        <div className="text-xs font-mono text-[#3d4551]">
          Showing {filteredNotifications.length} operational log notifications
        </div>
        <div className="flex items-center gap-1 p-1 bg-white border border-[#d6d7d9] rounded">
          <button
            type="button"
            onClick={() => setNotifFilter('all')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              notifFilter === 'all'
                ? 'bg-[#3d6317] text-white font-semibold'
                : 'text-[#3d4551] hover:text-[#1b1b1b]'
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setNotifFilter('unread')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              notifFilter === 'unread'
                ? 'bg-[#3d6317] text-white font-semibold'
                : 'text-[#3d4551] hover:text-[#1b1b1b]'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 divide-y divide-[#232630] border border-[#d6d7d9] bg-white rounded-md">
          {filteredNotifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                !n.read ? 'bg-[#f2f5ee]' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="text-xs font-mono text-[#5b616b]">
                  <span>{n.category}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{n.timestamp}</span>
                  {!n.read && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="text-[#946300] font-medium">UNREAD</span>
                    </>
                  )}
                </div>
                <h3 className="text-sm font-medium text-[#1b1b1b]">{n.title}</h3>
                <p className="text-xs text-[#3d4551] leading-relaxed">{n.message}</p>
              </div>

              {!n.read && (
                <button
                  type="button"
                  onClick={() => onMarkNotificationRead(n.id)}
                  className="px-2.5 py-1 text-xs bg-[#f9f9f7] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded whitespace-nowrap shrink-0"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Right 4 Cols: Administrator Announcement Broadcast Console */}
        <div className="lg:col-span-4 bg-white border border-[#d6d7d9] rounded-md p-5 space-y-4 h-fit">
          <div>
            <div className="text-xs font-mono text-[#3d4551]">
              Role-Gated EOC Broadcast
            </div>
            <h2 className="text-sm font-medium text-[#1b1b1b] mt-0.5">
              Administrative Bulletin Console
            </h2>
            <p className="text-xs text-[#3d4551] mt-1">
              Publish verified in-app winter preparedness or warming transit updates
            </p>
          </div>

          {canBroadcast ? (
            <form onSubmit={handleSubmitBroadcast} noValidate className="space-y-3">
              <div>
                <label htmlFor="broadcastTitleInput" className="block text-xs text-[#3d4551] mb-1">
                  Announcement Title *
                </label>
                <input
                  id="broadcastTitleInput"
                  type="text"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="e.g. Extended Warming Shuttle Hours in North Sector"
                  className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                />
              </div>

              <div>
                <label htmlFor="broadcastMsgInput" className="block text-xs text-[#3d4551] mb-1">
                  Bulletin Message *
                </label>
                <textarea
                  id="broadcastMsgInput"
                  rows={3}
                  value={broadcastMsg}
                  onChange={(e) => setBroadcastMsg(e.target.value)}
                  placeholder="Provide clear, actionable winter safety or facility information..."
                  className="w-full px-3 py-1.5 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                />
              </div>

              {broadcastError && (
                <p role="alert" className="text-xs text-[#c31c2e]">
                  {broadcastError}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2 px-4 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors"
              >
                Publish In-App Bulletin
              </button>
            </form>
          ) : (
            <div className="p-3.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-2.5 text-xs text-[#3d4551]">
              <p>
                Publishing system-wide announcements requires an authorized{' '}
                <strong className="text-[#1b1b1b]">Administrator</strong> or{' '}
                <strong className="text-[#1b1b1b]">Responder</strong> role.
              </p>
              <button
                type="button"
                onClick={() => onSwitchRole('Administrator')}
                className="px-3 py-1.5 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded"
              >
                Switch to Demo Administrator Role
              </button>
            </div>
          )}

          {/* EOC Acoustic Voice Broadcast Synthesis (gemini-3.5-speech) */}
          <div className="pt-3 border-t border-[#d6d7d9] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#3d4551]">
              <span>Acoustic Emergency Broadcast</span>
              <span className="text-[#3d6317]">24kHz PCM Audio</span>
            </div>
            <button
              type="button"
              disabled={ttsLoading}
              onClick={() => handleSynthesizeBroadcastAudio()}
              className="w-full py-2 px-3 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#3d6317]" />
              <span>
                {ttsLoading
                  ? 'Synthesizing 24kHz Broadcast Audio...'
                  : 'Synthesize & Play Acoustic Shelter Broadcast'}
              </span>
            </button>
            {ttsStatus && (
              <div className="text-[11px] font-mono text-[#3d6317]">{ttsStatus}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
