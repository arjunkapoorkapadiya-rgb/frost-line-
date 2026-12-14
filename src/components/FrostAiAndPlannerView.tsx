import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, FileText, Globe, MapPin, Send, ShieldAlert, Upload } from 'lucide-react';
import {
  generatePersonalizedPreparednessPlan,
  PreparednessItem,
  PreparednessProfileInput,
  UserProfile,
} from '../utils/frostguardLogic';
import { assessFrostbiteRisk, simulateIndoorHeatLoss } from '../utils/winterPhysics';
import { PrintableEmergencyCard } from './PrintableEmergencyCard';

interface GroundingLink {
  title: string;
  uri: string;
  sourceType: 'web' | 'maps';
  snippet?: string;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'frostai';
  text: string;
  timestamp: string;
  engine?: string;
  groundingLinks?: GroundingLink[];
}

interface FrostAiAndPlannerViewProps {
  currentUser: UserProfile;
  authToken: string | null;
  activeSubMode: 'frostai' | 'planner';
  onSwitchSubMode: (mode: 'frostai' | 'planner') => void;
}

const SUGGESTED_QUESTIONS = [
  'Explain safe actions during a winter power or heating outage',
  'Summarize active incidents and unverified reports for Responder Command',
  'What should I do if my vehicle is stranded on an icy road or snowdrift?',
  'Help me identify accessible warming centers and medical device charging resources',
];

function renderInlineBold(line: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#1b1b1b]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderFormattedMessage(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-semibold text-[#1b1b1b] pt-1">
              {renderInlineBold(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('* ') || line.startsWith('- ')) {
          return (
            <div key={idx} className="pl-3 flex items-start gap-2">
              <span className="text-[#3d4551] shrink-0">·</span>
              <span>{renderInlineBold(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

export const FrostAiAndPlannerView: React.FC<FrostAiAndPlannerViewProps> = ({
  currentUser,
  authToken,
  activeSubMode,
  onSwitchSubMode,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'MSG-INIT',
      sender: 'frostai',
      text: `Welcome to **FrostAI Decision Support** (active role: **${currentUser.role}**). I can help explain winter weather hazards, generate household preparedness guidance, outline power-outage and icy-road safety steps, or summarize incoming incident patterns for responders.\n\n**Important Safety Notice:** FrostAI is an informational decision-support tool, not an emergency dispatcher, medical provider, or substitute for trained emergency professionals. For any immediate life-safety danger, contact your local emergency services immediately.`,
      timestamp: 'System Ready',
      engine: 'FrostAI Safety-Hardened Decision Support',
    },
  ]);
  const [inputPrompt, setInputPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [modelTier, setModelTier] = useState<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'>(
    'gemini-4-hydrogen'
  );
  const [groundingMode, setGroundingMode] = useState<'none' | 'googleSearch' | 'googleMaps'>(
    'none'
  );

  // EOC Document & Schematic Analyzer State (gemini-4-hydrogen)
  const [docAnalysis, setDocAnalysis] = useState<{
    fileName: string;
    engine: string;
    summary: string;
  } | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [docLoading, setDocLoading] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, aiLoading]);

  const [profile, setProfile] = useState<PreparednessProfileInput>({
    generalLocation: 'Minneapolis / North Sector',
    householdSize: 3,
    hasChildren: true,
    hasOlderAdults: true,
    primaryHeating: 'Natural Gas Furnace',
    transportationNeed: 'Personal Vehicle',
    accessibilityNeeds: false,
  });

  const [planItems, setPlanItems] = useState<PreparednessItem[]>(() =>
    generatePersonalizedPreparednessPlan({
      generalLocation: 'Minneapolis / North Sector',
      householdSize: 3,
      hasChildren: true,
      hasOlderAdults: true,
      primaryHeating: 'Natural Gas Furnace',
      transportationNeed: 'Personal Vehicle',
      accessibilityNeeds: false,
    })
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [planSavedTimestamp, setPlanSavedTimestamp] = useState<string>(
    'Cached locally for offline access'
  );
  const [showPocketSheet, setShowPocketSheet] = useState<boolean>(false);
  const [showEmergencyCard, setShowEmergencyCard] = useState<boolean>(false);

  const [outdoorTempF, setOutdoorTempF] = useState(-10);
  const [windSpeedMph, setWindSpeedMph] = useState(28);
  const [singleRoomSealed, setSingleRoomSealed] = useState(true);

  const heatSim = simulateIndoorHeatLoss({
    initialIndoorTempF: 68,
    outdoorTempF,
    windSpeedMph,
    insulation: 'standard',
    singleRoomSealed,
    windowBlanketsApplied: true,
    occupantCount: profile.householdSize,
  });
  const frostbite = assessFrostbiteRisk(outdoorTempF, windSpeedMph);

  const sendPromptToFrostAi = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || aiLoading) return;

    const userMsg: ChatMessage = {
      id: `USR-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historyPayload = messages.slice(-6).map((m) => ({
      role: m.sender === 'user' ? ('user' as const) : ('model' as const),
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInputPrompt('');
    setAiLoading(true);
    setAiError(null);

    try {
      const response = await fetch('/api/frostai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          prompt: trimmed,
          modelTier,
          groundingMode,
          lat: 44.9778,
          lng: -93.265,
          history: historyPayload,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'FrostAI request failed.');
      }

      const aiMsg: ChatMessage = {
        id: `AI-${Date.now()}`,
        sender: 'frostai',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        engine: data.engine,
        groundingLinks: data.groundingLinks || [],
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to reach FrostAI server endpoint. Please try again.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleAnalyzeDocument = async (file: File) => {
    setDocLoading(true);
    setDocError(null);
    try {
      const reader = new FileReader();
      reader.onerror = () => {
        setDocError('Unable to read the selected file from disk.');
        setDocLoading(false);
      };
      reader.onloadend = async () => {
        try {
          const base64 = String(reader.result || '').split(',')[1] || '';
          const res = await fetch('/api/docs/analyze', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            body: JSON.stringify({
              fileName: file.name,
              mimeType: file.type || 'application/pdf',
              fileData: base64,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setDocAnalysis(null);
            setDocError(data.error || `Document analysis failed (HTTP ${res.status}).`);
          } else {
            setDocAnalysis(data);
          }
        } catch (err) {
          setDocAnalysis(null);
          setDocError(
            err instanceof Error ? err.message : 'Unable to reach document analysis endpoint.'
          );
        } finally {
          setDocLoading(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document upload failed.');
      setDocLoading(false);
    }
  };

  const handleRegeneratePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = generatePersonalizedPreparednessPlan(profile);
    setPlanItems(updated);
    setPlanSavedTimestamp(
      `Plan updated & saved at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    );
  };

  const handleTogglePlanItem = (id: string) => {
    setPlanItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, completed: !item.completed } : item))
    );
    setPlanSavedTimestamp(
      `Progress saved at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    );
  };

  const completedCount = planItems.filter((i) => i.completed).length;
  const filteredPlanItems =
    categoryFilter === 'All'
      ? planItems
      : planItems.filter((i) => i.category === categoryFilter);

  const uniqueCategories = Array.from(new Set(planItems.map((i) => i.category)));

  return (
    <div className="space-y-6">
      {/* Header & Sub-Page Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#d6d7d9] pb-4">
        <div>
          <div className="text-xs font-mono text-[#3d4551]">
            {activeSubMode === 'frostai'
              ? '06A. Winter Emergency Decision Support'
              : '06B. Household 72-Hour Winter Preparedness Planner'}
          </div>
          <h1 className="text-2xl font-semibold text-[#1b1b1b] mt-1">
            {activeSubMode === 'frostai'
              ? 'FrostAI Winter Decision-Support Assistant'
              : 'Smart 7-Category Household Preparedness Planner'}
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#d6d7d9] rounded-md">
          <button
            type="button"
            onClick={() => onSwitchSubMode('frostai')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              activeSubMode === 'frostai'
                ? 'bg-[#3d6317] text-white'
                : 'text-[#3d4551] hover:text-[#1b1b1b]'
            }`}
          >
            FrostAI Assistant
          </button>
          <button
            type="button"
            onClick={() => onSwitchSubMode('planner')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              activeSubMode === 'planner'
                ? 'bg-[#3d6317] text-white'
                : 'text-[#3d4551] hover:text-[#1b1b1b]'
            }`}
          >
            Smart Preparedness Planner ({completedCount}/{planItems.length})
          </button>
        </div>
      </div>

      {activeSubMode === 'frostai' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 8 Cols: Conversational Interface */}
          <div className="lg:col-span-8 bg-white border border-[#d6d7d9] rounded-md flex flex-col overflow-hidden">
            {/* Mandatory Non-Dispatcher Safety Header + Model Tier & Grounding Bar */}
            <div className="px-5 py-3 bg-[#f9f9f7] border-b border-[#d6d7d9] space-y-2.5 text-xs text-[#1b1b1b]">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-4 h-4 text-[#946300] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#1b1b1b]">Decision-Support Boundary:</strong> FrostAI is not
                  an emergency dispatcher or medical professional and cannot contact emergency services
                  on your behalf. For immediate danger, contact your local emergency services directly.
                </div>
              </div>

              <div className="pt-2 border-t border-[#d6d7d9] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-[#3d4551]">Analysis Depth:</span>
                  <select
                    value={modelTier}
                    onChange={(e) =>
                      setModelTier(
                        e.target.value as 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'
                      )
                    }
                    className="bg-white border border-[#d6d7d9] rounded px-2 py-1 text-xs text-[#1b1b1b]"
                  >
                    <option value="gemini-4-hydrogen">
                      Deep Multimodal &amp; Grounded Analysis
                    </option>
                    <option value="gemini-3.5-flash-lite">
                      Rapid Low-Latency Field Triage
                    </option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] text-[#3d4551]">GROUNDING:</span>
                  <button
                    type="button"
                    onClick={() => setGroundingMode('none')}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                      groundingMode === 'none'
                        ? 'bg-[#3d6317] text-white'
                        : 'bg-white text-[#3d4551] border border-[#d6d7d9]'
                    }`}
                  >
                    EOC Telemetry
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroundingMode('googleSearch')}
                    className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                      groundingMode === 'googleSearch'
                        ? 'bg-[#3d6317] text-white'
                        : 'bg-white text-[#3d4551] border border-[#d6d7d9]'
                    }`}
                  >
                    <Globe className="w-3 h-3" />
                    <span>Google Search</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroundingMode('googleMaps')}
                    className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                      groundingMode === 'googleMaps'
                        ? 'bg-[#3d6317] text-white'
                        : 'bg-white text-[#3d4551] border border-[#d6d7d9]'
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Google Maps</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Chat History */}
            <div
              ref={chatScrollRef}
              className="p-5 space-y-4 max-h-[440px] overflow-y-auto flex-1"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-4 rounded-md border text-sm leading-relaxed space-y-2 ${
                    msg.sender === 'user'
                      ? 'bg-[#f2f5ee] border-[#c6c8cb] ml-8 text-[#1b1b1b]'
                      : 'bg-[#f9f9f7] border-[#d6d7d9] mr-4 text-[#1b1b1b]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-mono text-[#3d4551]">
                    <span>
                      {msg.sender === 'user'
                        ? `${currentUser.name} (${currentUser.role})`
                        : `FrostAI · ${msg.engine || 'Decision Support'}`}
                    </span>
                    <span>{msg.timestamp}</span>
                  </div>
                  <div className="text-xs sm:text-sm">{renderFormattedMessage(msg.text)}</div>

                  {msg.groundingLinks && msg.groundingLinks.length > 0 && (
                    <div className="pt-2 mt-2 border-t border-[#d6d7d9] space-y-1.5">
                      <div className="text-[11px] font-mono text-[#3d6317]">
                        VERIFIED GROUNDING SOURCES ({msg.groundingLinks.length}):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.groundingLinks.map((g, i) => (
                          <a
                            key={i}
                            href={g.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 bg-white hover:bg-[#f2f5ee] border border-[#d6d7d9] rounded text-[11px] text-[#3d6317] inline-flex items-center gap-1"
                          >
                            {g.sourceType === 'maps' ? (
                              <MapPin className="w-3 h-3" />
                            ) : (
                              <Globe className="w-3 h-3" />
                            )}
                            <span className="truncate max-w-[210px]">{g.title}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {aiLoading && (
                <div className="p-4 bg-[#f9f9f7] border border-[#d6d7d9] rounded-md text-xs font-mono text-[#1b1b1b]">
                  FrostAI is analyzing current platform telemetry and winter safety protocols...
                </div>
              )}

              {aiError && (
                <div
                  role="alert"
                  className="p-3 bg-[#fbf3f4] border border-[#c31c2e] rounded text-xs text-[#c31c2e]"
                >
                  {aiError}
                </div>
              )}
            </div>

            {/* Suggested Prompts */}
            <div className="px-5 py-3 bg-[#f9f9f7] border-t border-[#d6d7d9] space-y-2">
              <div className="text-[11px] font-mono text-[#3d4551]">
                SUGGESTED WINTER PREPAREDNESS & OPERATIONAL PROMPTS:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendPromptToFrostAi(q)}
                    className="px-2.5 py-1 text-xs bg-white hover:bg-[#f2f5ee] text-[#1b1b1b] border border-[#d6d7d9] rounded transition-colors text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {/* Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendPromptToFrostAi(inputPrompt);
              }}
              className="p-4 bg-white border-t border-[#d6d7d9] flex items-center gap-2"
            >
              <label htmlFor="frostAiPromptInput" className="sr-only">
                Ask FrostAI a winter preparedness or operational question
              </label>
              <input
                id="frostAiPromptInput"
                type="text"
                value={inputPrompt}
                onChange={(e) => setInputPrompt(e.target.value)}
                placeholder="Ask FrostAI about power-outage safety, icy roads, warming shelters, or active incident patterns..."
                className="flex-1 px-3.5 py-2 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded-md text-[#1b1b1b] focus:outline-none focus:border-zinc-500"
              />
              <button
                type="submit"
                disabled={aiLoading || inputPrompt.trim().length === 0}
                className="px-4 py-2 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] disabled:opacity-40 text-white rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send to FrostAI</span>
              </button>
            </form>
          </div>

          {/* Right 4 Cols: EOC Document & Schematic Analyzer + Quick Thermal Physics Reference */}
          <div className="lg:col-span-4 space-y-5">
            <div className="p-5 bg-white border border-[#d6d7d9] rounded-md space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#1b1b1b] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#3d6317]" />
                  <span>EOC Document &amp; Schematic Analyzer</span>
                </h2>
                <span className="font-mono text-[11px] text-[#3d4551]">Multimodal Extraction</span>
              </div>
              <p className="text-xs text-[#3d4551]">
                Upload PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) Emergency Action
                Plans, utility feeder schematics, or shelter manifests for structured extraction.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 text-xs font-medium bg-[#f2f5ee] hover:bg-[#e8ede0] text-[#1b1b1b] border border-[#c6c8cb] rounded cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#3d6317]" />
                  <span>{docLoading ? 'Analyzing Uploaded File...' : 'Upload PDF/Docx/Xlsx/Txt'}</span>
                  <input
                    type="file"
                    disabled={docLoading}
                    accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAnalyzeDocument(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {docError && (
                <div
                  role="alert"
                  className="p-3 bg-[#fbf3f4] border border-[#c31c2e] rounded text-xs text-[#c31c2e]"
                >
                  {docError}
                </div>
              )}

              {docAnalysis && (
                <div className="p-3 bg-[#f9f9f7] border border-[#d6d7d9] rounded space-y-1.5 text-xs text-[#1b1b1b]">
                  <div className="font-mono text-[11px] text-[#3d6317]">
                    {docAnalysis.engine} · {docAnalysis.fileName}
                  </div>
                  <div>{renderFormattedMessage(docAnalysis.summary)}</div>
                </div>
              )}
            </div>

            <div className="p-5 bg-white border border-[#d6d7d9] rounded-md space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#1b1b1b]">
                  Live Indoor Heat-Loss & Frostbite Reference
                </h3>
                <p className="text-xs text-[#3d4551] mt-0.5">
                  Newtonian cooling model during grid loss (Start: 68°F)
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="quickOutdoorTemp">Outdoor Temp</label>
                    <span className="font-mono text-[#1b1b1b]">{outdoorTempF}°F</span>
                  </div>
                  <input
                    id="quickOutdoorTemp"
                    type="range"
                    min={-30}
                    max={25}
                    value={outdoorTempF}
                    onChange={(e) => setOutdoorTempF(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="quickWindSpeed">Wind Speed</label>
                    <span className="font-mono text-[#1b1b1b]">{windSpeedMph} mph</span>
                  </div>
                  <input
                    id="quickWindSpeed"
                    type="range"
                    min={0}
                    max={55}
                    value={windSpeedMph}
                    onChange={(e) => setWindSpeedMph(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <label className="flex items-center justify-between p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded cursor-pointer">
                  <span>Seal Single Interior Micro-Climate Room</span>
                  <input
                    type="checkbox"
                    checked={singleRoomSealed}
                    onChange={(e) => setSingleRoomSealed(e.target.checked)}
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums pt-1">
                  <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded">
                    <div className="text-[11px] text-[#3d4551] font-sans">Time to 50°F</div>
                    <div className="text-sm font-semibold text-[#1b1b1b] mt-0.5">
                      {heatSim.hoursTo50F !== null ? `${heatSim.hoursTo50F} hrs` : '> 36h'}
                    </div>
                  </div>
                  <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded">
                    <div className="text-[11px] text-[#3d4551] font-sans">Time to 32°F (Pipes)</div>
                    <div className="text-sm font-semibold text-[#946300] mt-0.5">
                      {heatSim.hoursTo32F !== null ? `${heatSim.hoursTo32F} hrs` : '> 36h'}
                    </div>
                  </div>
                </div>

                <div className="p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded font-mono text-[11px] text-[#1b1b1b]">
                  NWS Wind Chill: {frostbite.windChillF}°F ({frostbite.riskTier} Frostbite Risk)
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* SMART WINTER PREPAREDNESS PLANNER */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 5 Cols: Household Profile Configuration */}
          <form
            onSubmit={handleRegeneratePlan}
            className="lg:col-span-5 bg-white border border-[#d6d7d9] rounded-md p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-[#1b1b1b]">
                Household Winter Preparedness Profile
              </h2>
              <p className="text-xs text-[#3d4551] mt-0.5">
                Customize parameters to calculate water, caloric reserves, heating safety, and
                medical backup actions
              </p>
            </div>

            <div>
              <label htmlFor="prepLocation" className="block text-xs font-medium text-[#1b1b1b] mb-1">
                General Location / Neighborhood
              </label>
              <input
                id="prepLocation"
                type="text"
                value={profile.generalLocation}
                onChange={(e) => setProfile({ ...profile, generalLocation: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="prepHouseholdSize"
                  className="block text-xs font-medium text-[#1b1b1b] mb-1"
                >
                  Household Size
                </label>
                <input
                  id="prepHouseholdSize"
                  type="number"
                  min={1}
                  max={16}
                  value={profile.householdSize}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      householdSize: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                />
              </div>

              <div>
                <label htmlFor="prepHeating" className="block text-xs font-medium text-[#1b1b1b] mb-1">
                  Primary Heating Source
                </label>
                <select
                  id="prepHeating"
                  value={profile.primaryHeating}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      primaryHeating: e.target.value as PreparednessProfileInput['primaryHeating'],
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
                >
                  <option value="Natural Gas Furnace">Natural Gas Furnace</option>
                  <option value="Electric Heat Pump / Baseboard">Electric Heat Pump / Baseboard</option>
                  <option value="Oil / Propane Boiler">Oil / Propane Boiler</option>
                  <option value="Wood / Pellet Stove">Wood / Pellet Stove</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="prepTransit" className="block text-xs font-medium text-[#1b1b1b] mb-1">
                Transportation & Mobility Requirement
              </label>
              <select
                id="prepTransit"
                value={profile.transportationNeed}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    transportationNeed: e.target
                      .value as PreparednessProfileInput['transportationNeed'],
                  })
                }
                className="w-full px-3 py-2 text-xs bg-[#f9f9f7] border border-[#d6d7d9] rounded text-[#1b1b1b]"
              >
                <option value="Personal Vehicle">Personal Vehicle</option>
                <option value="Public Transit Dependent">Public Transit Dependent</option>
                <option value="Medical Transport / Para-Transit">
                  Medical Transport / Para-Transit
                </option>
              </select>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs cursor-pointer">
                <span>Children or Infants in Household</span>
                <input
                  type="checkbox"
                  checked={profile.hasChildren}
                  onChange={(e) => setProfile({ ...profile, hasChildren: e.target.checked })}
                />
              </label>

              <label className="flex items-center justify-between p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs cursor-pointer">
                <span>Older Adults (65+) in Household</span>
                <input
                  type="checkbox"
                  checked={profile.hasOlderAdults}
                  onChange={(e) => setProfile({ ...profile, hasOlderAdults: e.target.checked })}
                />
              </label>

              <label className="flex items-center justify-between p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] rounded text-xs cursor-pointer">
                <span>Power-Dependent Medical or Accessibility Needs</span>
                <input
                  type="checkbox"
                  checked={profile.accessibilityNeeds}
                  onChange={(e) => setProfile({ ...profile, accessibilityNeeds: e.target.checked })}
                />
              </label>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 text-xs font-medium bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded-md transition-colors"
            >
              Update & Recalculate Preparedness Plan
            </button>
          </form>

          {/* Right 7 Cols: Structured 7-Category Preparedness Checklist */}
          <div className="lg:col-span-7 bg-white border border-[#d6d7d9] rounded-md overflow-hidden flex flex-col">
            <div className="p-4 border-b border-[#d6d7d9] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#1b1b1b]">
                  Tailored 7-Category Winter Readiness Checklist
                </h2>
                <p className="text-xs text-[#3d4551] font-mono mt-0.5">
                  {completedCount} of {planItems.length} completed (
                  {Math.round((completedCount / planItems.length) * 100)}%) · {planSavedTimestamp}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPocketSheet((prev) => !prev)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-mono bg-[#f9f9f7] hover:bg-[#f2f5ee] text-[#1b1b1b] border border-[#d6d7d9] rounded transition-colors cursor-pointer"
                >
                  {showPocketSheet ? 'Hide Offline Pocket Sheet' : '72h Offline Pocket Sheet'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmergencyCard(true)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-bold bg-[#3d6317] hover:bg-[#2d4a10] text-white rounded transition-colors cursor-pointer"
                >
                  Print / Save PDF Lifeline Card
                </button>
              </div>
            </div>

            {showPocketSheet && (
              <div className="p-4 bg-[#f9f9f7] border-b border-[#d6d7d9] space-y-2.5 text-xs">
                <div className="flex items-center justify-between font-mono text-[11px] text-[#3d6317]">
                  <span>FROSTGUARD 72-HOUR OFFLINE POCKET EMERGENCY SHEET</span>
                  <span>SECTOR: {profile.generalLocation.toUpperCase()}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono text-[11px]">
                  <div className="p-2.5 bg-white border border-[#d6d7d9] rounded">
                    <div className="text-[#3d4551]">Water & Caloric Reserve</div>
                    <div className="text-[#1b1b1b] font-semibold mt-0.5">
                      {profile.householdSize * 3} Gal Water · {profile.householdSize * 6000} kcal
                    </div>
                  </div>
                  <div className="p-2.5 bg-white border border-[#d6d7d9] rounded">
                    <div className="text-[#3d4551]">Nearest Microgrid Shelters</div>
                    <div className="text-[#1b1b1b] font-semibold mt-0.5">
                      North Commons (FG-RES-01) · Central Library (FG-RES-02)
                    </div>
                  </div>
                  <div className="p-2.5 bg-white border border-[#d6d7d9] rounded">
                    <div className="text-[#3d4551]">Heating & CO Protocol</div>
                    <div className="text-[#1b1b1b] font-semibold mt-0.5">
                      {profile.primaryHeating} · Keep Generator &ge; 20ft Outdoors
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Category Filter Tabs */}
            <div className="px-4 py-2.5 bg-[#f9f9f7] border-b border-[#d6d7d9] flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('All')}
                className={`px-2.5 py-1 text-xs rounded transition-colors ${
                  categoryFilter === 'All'
                    ? 'bg-[#3d6317] text-white font-medium'
                    : 'bg-white text-[#3d4551] hover:text-[#1b1b1b] border border-[#d6d7d9]'
                }`}
              >
                All Categories ({planItems.length})
              </button>
              {uniqueCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-xs rounded transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#3d6317] text-white font-medium'
                      : 'bg-white text-[#3d4551] hover:text-[#1b1b1b] border border-[#d6d7d9]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="divide-y divide-[#232630] flex-1 overflow-y-auto max-h-[500px]">
              {filteredPlanItems.map((item) => (
                <label
                  key={item.id}
                  className="p-4 flex items-start gap-3.5 hover:bg-white transition-colors cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => handleTogglePlanItem(item.id)}
                    className="mt-1 rounded border-zinc-600"
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-[#3d4551]">
                      <span>{item.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span
                        className={
                          item.priority === 'Tailored' ? 'text-[#3d6317]' : 'text-[#1b1b1b]'
                        }
                      >
                        {item.priority} Action
                      </span>
                    </div>
                    <div
                      className={`text-sm font-medium ${
                        item.completed ? 'line-through text-[#5b616b]' : 'text-[#1b1b1b]'
                      }`}
                    >
                      {item.title}
                    </div>
                    <p className="text-xs text-[#3d4551] leading-relaxed">{item.detail}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      <PrintableEmergencyCard
        open={showEmergencyCard}
        onClose={() => setShowEmergencyCard(false)}
        profile={profile}
        planItems={planItems}
        outdoorTempF={outdoorTempF}
        windChillF={Math.round(frostbite.windChillF)}
        indoorDropSummary={
          heatSim.hoursTo32F !== null
            ? `~${heatSim.hoursTo32F}h to 32°F pipe-freeze threshold`
            : `Remains above 32°F over 36h (${heatSim.tempAt24HoursF}°F at 24h)`
        }
      />
    </div>
  );
};
