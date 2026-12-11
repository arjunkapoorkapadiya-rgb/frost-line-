import React, { useState } from 'react';
import {
  AssistanceRequest,
  EmergencyResource,
  IncidentRecord,
  UserRole,
  WeatherSnapshot,
} from '../utils/frostguardLogic';
import {
  assessFrostbiteRisk,
  calculateClothingInsulationClo,
  calculateWindChillF,
} from '../utils/winterPhysics';

interface LandingPageProps {
  incidents: IncidentRecord[];
  resources: EmergencyResource[];
  assistanceRequests: AssistanceRequest[];
  weather: WeatherSnapshot | null;
  onOpenCommandCenter: (initialTab?: string) => void;
  onSelectDemoRoleAndEnter: (role: UserRole) => void;
}

const LANGUAGES = [
  { code: 'ar', label: 'العربية', active: false },
  { code: 'en', label: 'English', active: true },
  { code: 'es', label: 'Español', active: false },
  { code: 'fr', label: 'Français', active: false },
  { code: 'ht', label: 'Kreyòl', active: false },
  { code: 'ja', label: '日本語', active: false },
  { code: 'ko', label: '한국어', active: false },
  { code: 'ru', label: 'Русский', active: false },
  { code: 'tl', label: 'Tagalog', active: false },
  { code: 'vi', label: 'Tiếng Việt', active: false },
  { code: 'zh', label: '简体中文', active: false },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  incidents,
  resources,
  assistanceRequests,
  weather,
  onOpenCommandCenter,
  onSelectDemoRoleAndEnter,
}) => {
  const [selectedLang, setSelectedLang] = useState<string>('English');
  const [quickTempF, setQuickTempF] = useState<number>(weather ? weather.temperatureF : 12);
  const [quickWindMph, setQuickWindMph] = useState<number>(weather ? weather.windSpeedMph : 24);
  const [quickActivity, setQuickActivity] = useState<'resting' | 'light_walking' | 'heavy_shoveling'>('light_walking');

  const quickWindChill = calculateWindChillF(quickTempF, quickWindMph);
  const quickFrostbite = assessFrostbiteRisk(quickTempF, quickWindMph);
  const quickClothing = calculateClothingInsulationClo({
    ambientTempF: quickTempF,
    windSpeedMph: quickWindMph,
    activityLevel: quickActivity,
  });

  const activeIncidents = incidents.filter((i) => i.status !== 'Resolved');
  const verifiedIncidents = activeIncidents.filter((i) => i.verified);
  const openAssistance = assistanceRequests.filter((a) => a.status === 'Open');

  const frostlineTools = [
    {
      id: 'command',
      code: '01',
      title: 'Frostline Command Map & Multi-Sector Telemetry',
      desc: 'Interactive Google Maps Vector & OpenStreetMap canvas with layer filtering across winter incidents, 511 snowplow corridors, warming shelters, and live weather advisories.',
      metric: `${activeIncidents.length} Active Sector Markers · Live Telemetry (${weather ? `${weather.temperatureF}°F / Wind Chill ${weather.apparentTemperatureF}°F` : '14°F / Wind Chill -5°F'})`,
    },
    {
      id: 'incidents',
      code: '02',
      title: 'Frostline Responder Incident Triage & Dispatch Queue',
      desc: 'Master-detail triage ledger separating unverified citizen reports from responder-verified emergencies, with calibrated triage scoring (0–99), corroboration matching, and unit dispatch.',
      metric: `${verifiedIncidents.length} Verified · ${activeIncidents.length - verifiedIncidents.length} Pending Triage`,
    },
    {
      id: 'plowgrid',
      code: '03',
      title: 'Frostline 511 Snowplow Digital Twin & Curb Compliance',
      desc: 'Interactive 3D WebGL snowplow corridor simulation, arterial snow depth, pavement temperature, pre-wet MgCl₂ brine prescriber, and 3-Day Snow Emergency parking rules.',
      metric: 'WASD Steerable 3D Snowplow Twin · Frostline De-Icing Model',
    },
    {
      id: 'lifelines',
      code: '04',
      title: 'Frostline Medical Power Lifelines & 36-Hour Thermal Lab',
      desc: 'Compares backup battery runtime for oxygen and dialysis devices against substation outage ETR alongside a 36-hour Newtonian indoor cooling and pipe-freeze model.',
      metric: 'Battery vs. ETR Matrix · 36h Indoor Cooling Curve',
    },
    {
      id: 'report',
      code: '05',
      title: 'Frostline Citizen Hazard Reporting & Offline Queue',
      desc: 'Validated intake form with interactive map coordinate pinning, field voice transcription, spatial duplicate clustering, and local store-and-forward outage queuing.',
      metric: 'Spatial Deduplication · Offline Store-and-Forward',
    },
    {
      id: 'frostai',
      code: '06',
      title: 'Frostline FrostAI Advisory & 72-Hour Household Planner',
      desc: 'Safety-bounded winter decision support with live grounding, operational document extraction, and tailored 7-category household preparedness checklists.',
      metric: '7 Readiness Categories · Grounded Winter Briefs',
    },
    {
      id: 'community',
      code: '07',
      title: 'Frostline Neighbor Mutual Aid, Warming Shelters & Alerts',
      desc: 'Privacy-masked 100-block neighborhood assistance requests, warming-shelter live multilingual interpreter, real-time berth capacity directory, and acoustic bulletins.',
      metric: `${resources.length} Warming & Medical Hubs · ${openAssistance.length} Mutual Aid Requests`,
    },
    {
      id: 'calculators',
      code: '08',
      title: 'Frostline Winter Safety Calculators (6 Physics Engines)',
      desc: 'Interactive calculators for Wind Chill & Clothing Clo Layers, Roof Snow Load (psf), Portable Generator Wattage & 20-ft CO Setback, Stranded Vehicle Fuel Runtime, Driveway De-Icer Chemistry, and Pipe-Freeze Drip Rate.',
      metric: '6 Deterministic Winter Physics Calculators',
    },
    {
      id: 'audit',
      code: '09',
      title: 'Frostline 100-Item Engineering & UI/UX Audit Ledger',
      desc: 'Complete, searchable 100-item engineering ledger documenting every tool addition, UI/UX improvement, notice removal, and physics upgrade with 1-click live inspection.',
      metric: '100 Verified Engineering & UX Items (#001–#100)',
    },
  ];

  return (
    <article className="text-[#1b1b1b] leading-relaxed">
      {/* H1 Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="font-serif text-[2.25rem] sm:text-[2.5rem] font-bold text-[#1b1b1b] tracking-tight leading-tight">
          Winter Weather
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenCommandCenter('calculators')}
            className="border border-[#3d6317] bg-[#f2f5ee] hover:bg-[#3d6317] text-[#3d6317] hover:text-white px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer"
          >
            08. Winter Safety Calculators →
          </button>
          <button
            type="button"
            onClick={() => onOpenCommandCenter('audit')}
            className="bg-[#3d6317] hover:bg-[#2d4a10] text-white px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer"
          >
            09. View 100-Item Audit Ledger →
          </button>
        </div>
      </div>

      {/* Multilingual Selector Row */}
      <div className="flex items-start gap-2.5 mb-7 text-[15px]">
        <svg
          className="w-5 h-5 text-[#1b1b1b] shrink-0 mt-0.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-label="world globe"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
        <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
          {LANGUAGES.map((lang) => {
            const isSelected = selectedLang === lang.label;
            return (
              <li key={lang.code}>
                {isSelected ? (
                  <span className="font-normal text-[#1b1b1b]">{lang.label}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLang(lang.label);
                      if (lang.code !== 'en') {
                        onOpenCommandCenter('community');
                      }
                    }}
                    className="text-[#3d6317] underline hover:text-[#243d0c] transition-colors cursor-pointer"
                  >
                    {lang.label}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Outlined Anchor Jump Buttons */}
      <div className="flex flex-wrap gap-3 mb-8">
        <a
          href="#prepare"
          className="border border-[#d6d7d9] bg-white hover:bg-[#f4f7f0] px-4 py-3 text-[15px] font-bold text-[#3d6317] transition-colors"
        >
          Prepare for Winter Weather
        </a>
        <a
          href="#safe"
          className="border border-[#d6d7d9] bg-white hover:bg-[#f4f7f0] px-4 py-3 text-[15px] font-bold text-[#3d6317] transition-colors"
        >
          Stay Safe During
        </a>
        <a
          href="#generator"
          className="border border-[#d6d7d9] bg-white hover:bg-[#f4f7f0] px-4 py-3 text-[15px] font-bold text-[#3d6317] transition-colors"
        >
          Generator Safety
        </a>
        <button
          type="button"
          onClick={() => onOpenCommandCenter('calculators')}
          className="border border-[#d6d7d9] bg-white hover:bg-[#f4f7f0] px-4 py-3 text-[15px] font-bold text-[#3d6317] transition-colors cursor-pointer"
        >
          Winter Safety Calculators (6)
        </button>
        <a
          href="#frostline-tools"
          className="border border-[#d6d7d9] bg-white hover:bg-[#f4f7f0] px-4 py-3 text-[15px] font-bold text-[#3d6317] transition-colors"
        >
          Frostline Operational Tools (01–09)
        </a>
        <button
          type="button"
          onClick={() => onOpenCommandCenter('audit')}
          className="border border-[#3d6317] bg-[#f2f5ee] hover:bg-[#3d6317] hover:text-white px-4 py-3 text-[15px] font-bold text-[#3d6317] transition-colors cursor-pointer"
        >
          100-Item Engineering Audit
        </button>
      </div>

      {/* Lead Paragraphs */}
      <p className="text-[16px] text-[#1b1b1b] mb-5 leading-[1.65]">
        Winter storms create a higher risk of car accidents, hypothermia, frostbite, carbon
        monoxide poisoning, and heart attacks from overexertion. Winter storms, including
        blizzards, can bring extreme cold, freezing rain, snow, ice and high winds.
      </p>

      <p className="text-[16px] text-[#1b1b1b] mb-6">A winter storm can:</p>

      {/* Three Green Icon Rows */}
      <div className="space-y-7 mb-10 pl-2 sm:pl-4">
        {/* Icon 1: Green Clock */}
        <div className="flex items-center gap-6">
          <figure className="w-14 h-14 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 64 64" className="w-12 h-12" aria-label="Duration clock icon">
              <circle cx="32" cy="32" r="26" fill="#538200" />
              <polyline
                points="32,16 32,33 44,39"
                fill="none"
                stroke="#ffffff"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </figure>
          <p className="text-[16px] font-bold text-[#1b1b1b]">
            Last a few hours or several days.
          </p>
        </div>

        {/* Icon 2: Green Power/Utility Tower */}
        <div className="flex items-center gap-6">
          <figure className="w-14 h-14 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 64 64" className="w-12 h-12" aria-label="Utility power icon">
              <path
                d="M32 6 L32 18 M22 18 L42 18 M25 18 L20 36 L44 36 L39 18 M18 26 L46 26"
                fill="none"
                stroke="#538200"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="32" cy="44" r="14" fill="#538200" />
              <path
                d="M23 41 C27 38, 37 38, 41 41 M21 47 C27 44, 37 44, 43 47"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </figure>
          <p className="text-[16px] font-bold text-[#1b1b1b]">
            Cut off heat, power and communication services.
          </p>
        </div>

        {/* Icon 3: Green Older Adult with Cane */}
        <div className="flex items-center gap-6">
          <figure className="w-14 h-14 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 64 64" className="w-12 h-12" aria-label="Vulnerable residents icon">
              <circle cx="29" cy="12" r="5.5" fill="#538200" />
              <path
                d="M22 25 C22 20, 31 19, 34 24 L39 34 L35 36 L31 28 L28 38 L32 56 L27 56 L24 41 L21 56 L16 56 L20 36 Z"
                fill="#538200"
              />
              <path
                d="M38 35 L42 56 M36 35 C38 33, 41 33, 42 36"
                fill="none"
                stroke="#538200"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </figure>
          <p className="text-[16px] font-bold text-[#1b1b1b]">
            Put older adults, children, sick individuals and pets at greater risk.
          </p>
        </div>
      </div>

      {/* INLINE INTERACTIVE QUICK WIND CHILL & CLOTHING CHECKER */}
      <section className="mb-10 border border-[#d6d7d9] bg-[#f9f9f7] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#e5e3dc] pb-3 mb-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#3d6317]">
              FROSTLINE INTERACTIVE WINTER SAFETY WIDGET
            </div>
            <h2 className="font-serif text-lg font-bold text-[#1b1b1b]">
              Instant Wind Chill, Frostbite Window &amp; Clothing Layer Checker
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenCommandCenter('calculators')}
            className="bg-[#3d6317] hover:bg-[#2d4a10] text-white px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer self-start sm:self-auto"
          >
            Open All 6 Winter Physics Calculators →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4 text-xs">
          <div>
            <label className="block font-bold text-[#1b1b1b] mb-1">
              Air Temperature: <span className="font-mono text-[#3d6317]">{quickTempF}°F</span>
            </label>
            <input
              type="range"
              min={-35}
              max={40}
              value={quickTempF}
              onChange={(e) => setQuickTempF(Number(e.target.value))}
              className="w-full accent-[#3d6317]"
            />
          </div>
          <div>
            <label className="block font-bold text-[#1b1b1b] mb-1">
              Sustained Wind Speed: <span className="font-mono text-[#3d6317]">{quickWindMph} mph</span>
            </label>
            <input
              type="range"
              min={0}
              max={60}
              value={quickWindMph}
              onChange={(e) => setQuickWindMph(Number(e.target.value))}
              className="w-full accent-[#3d6317]"
            />
          </div>
          <div>
            <label className="block font-bold text-[#1b1b1b] mb-1">Outdoor Activity Level</label>
            <select
              value={quickActivity}
              onChange={(e) =>
                setQuickActivity(
                  e.target.value as 'resting' | 'light_walking' | 'heavy_shoveling'
                )
              }
              className="w-full px-2.5 py-1.5 bg-white border border-[#5b616b] text-[#1b1b1b]"
            >
              <option value="resting">Resting / Standing</option>
              <option value="light_walking">Light Walking</option>
              <option value="heavy_shoveling">Active Snow Shoveling</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-white border border-[#d6d7d9] p-3">
            <div className="text-[11px] font-bold uppercase text-[#5b616b]">Wind Chill Index</div>
            <div className="text-xl font-bold font-mono text-[#1b1b1b] mt-0.5">
              {quickWindChill}°F
            </div>
            <div className="text-[11px] text-[#3d4551] mt-0.5">
              Thermal sensation on exposed skin
            </div>
          </div>
          <div className="bg-white border border-[#d6d7d9] p-3">
            <div className="text-[11px] font-bold uppercase text-[#5b616b]">
              Frostbite Risk &amp; Onset
            </div>
            <div
              className={`text-sm font-bold mt-0.5 ${
                quickFrostbite.riskTier === 'Extreme' || quickFrostbite.riskTier === 'Severe'
                  ? 'text-[#c31c2e]'
                  : 'text-[#3d6317]'
              }`}
            >
              {quickFrostbite.riskTier} Risk (
              {quickFrostbite.minutesToFrostbite
                ? `~${quickFrostbite.minutesToFrostbite} min onset`
                : 'No rapid frostbite onset'}
              )
            </div>
            <div className="text-[11px] text-[#3d4551] mt-0.5">
              {quickFrostbite.advisory}
            </div>
          </div>
          <div className="bg-white border border-[#d6d7d9] p-3">
            <div className="text-[11px] font-bold uppercase text-[#5b616b]">
              Recommended Clothing ({quickClothing.requiredCloUnits} Clo)
            </div>
            <div className="text-xs font-bold text-[#1b1b1b] mt-0.5">
              {quickClothing.recommendedLayers.length}-Layer System Recommended
            </div>
            <div className="text-[11px] text-[#3d6317] mt-0.5">
              {quickClothing.recommendedLayers[0]}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION: How to Protect Yourself from Winter Weather */}
      <section id="prepare" className="scroll-mt-6 pt-2">
        <h2 className="font-serif text-[1.75rem] sm:text-[1.9rem] font-bold text-[#1b1b1b] mb-3 leading-snug">
          How to Protect Yourself from Winter Weather
        </h2>
        <p className="text-[14px] font-bold uppercase tracking-wide text-[#1b1b1b] mb-6">
          IF YOU ARE UNDER A WINTER STORM WARNING, FIND SHELTER RIGHT AWAY
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6 mb-10">
          {/* Left Column: Terms & Risk */}
          <div className="space-y-4">
            <p className="text-[16px] text-[#1b1b1b]">Know your winter weather terms:</p>

            <div>
              <h3 className="font-serif text-[1.3rem] font-bold text-[#1b1b1b] mb-2">
                Winter Storm Warning
              </h3>
              <p className="text-[16px] text-[#1b1b1b] leading-[1.65]">
                Issued when hazardous winter weather in the form of heavy snow, heavy freezing
                rain, or heavy sleet is imminent or occurring. Winter Storm Warnings are usually
                issued 12 to 24 hours before the event is expected to begin.
              </p>
            </div>

            <div className="pt-2">
              <h3 className="font-serif text-[1.3rem] font-bold text-[#1b1b1b] mb-2">
                Winter Storm Watch
              </h3>
              <p className="text-[16px] text-[#1b1b1b] leading-[1.65]">
                Alerts the public to the possibility of a blizzard, heavy snow, heavy freezing
                rain, or heavy sleet. Winter Storm Watches are usually issued 12 to 48 hours before
                the beginning of a Winter Storm.
              </p>
            </div>

            <div className="pt-2">
              <h3 className="font-serif text-[1.3rem] font-bold text-[#1b1b1b] mb-2">
                Winter Weather Advisory
              </h3>
              <p className="text-[16px] text-[#1b1b1b] leading-[1.65]">
                Issued for accumulations of snow, freezing rain, freezing drizzle, and sleet which
                will cause significant inconveniences and, if caution is not exercised, could lead
                to life-threatening situations.
              </p>
            </div>

            <div className="pt-2">
              <h3 className="font-serif text-[1.3rem] font-bold text-[#1b1b1b] mb-2">
                Know Your Risk for Winter Storms
              </h3>
              <p className="text-[16px] text-[#1b1b1b] leading-[1.65]">
                Pay attention to weather reports and warnings of freezing weather and winter
                storms. Listen for emergency information and alerts. Sign up for your community’s
                warning system. The{' '}
                <a
                  href="#command"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('command');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline Command Map &amp; Live Weather Alert Feed
                </a>{' '}
                and{' '}
                <a
                  href="#alerts"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('alerts');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline Acoustic Emergency Broadcast &amp; Weather Radio Center
                </a>{' '}
                provide real-time winter weather alerts.
              </p>
            </div>
          </div>

          {/* Right Column: Preparing & In Case of Emergency */}
          <div className="space-y-5">
            <div>
              <h3 className="font-serif text-[1.3rem] font-bold text-[#1b1b1b] mb-2">
                Preparing for Winter Weather
              </h3>
              <p className="text-[16px] text-[#1b1b1b] leading-[1.65]">
                Prepare your home to keep out the cold with insulation, caulking and weather
                stripping. Learn how to keep pipes from freezing with the{' '}
                <a
                  href="#lifelines"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('lifelines');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline 36-Hour Thermal Heat-Loss &amp; Pipe-Freeze Lab
                </a>
                . Install and test smoke alarms and carbon monoxide detectors with battery backups.
                Gather supplies in case you need to stay home for several days without power using
                the{' '}
                <a
                  href="#frostai"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('frostai');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline 72-Hour Household Readiness Planner
                </a>
                . Keep in mind each person’s specific needs, including medication. Remember the
                needs of your pets. Have extra batteries for radios and flashlights. If you need
                warming assistance or neighbor heating support, check the{' '}
                <a
                  href="#community"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('community');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline Neighbor Mutual Aid &amp; Warming Shelter Directory
                </a>
                .
              </p>
            </div>

            <div className="pt-2">
              <h3 className="font-serif text-[1.3rem] font-bold text-[#1b1b1b] mb-2">
                In Case of Emergency
              </h3>
              <p className="text-[16px] text-[#1b1b1b] leading-[1.65]">
                Be prepared for winter weather at home, at work and in your car. Create an
                emergency supply kit for your car using the{' '}
                <a
                  href="#calculators"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('calculators');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline Stranded Vehicle Fuel Runtime &amp; Car Kit Calculator
                </a>
                . Include jumper cables, sand, a flashlight, warm clothes, blankets, bottled water
                and non-perishable snacks. Keep a full tank of gas. Before driving or parking
                during a snow emergency, check live corridor passability and curb rules with{' '}
                <a
                  href="#plowgrid"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('plowgrid');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline 511 Snowplow Digital Twin &amp; Curb Compliance
                </a>{' '}
                or report road hazards through{' '}
                <a
                  href="#report"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenCommandCenter('report');
                  }}
                  className="text-[#3d6317] underline hover:text-[#243d0c] font-medium"
                >
                  Frostline Hazard Intake
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION: Stay Safe During Winter Weather */}
      <section id="safe" className="scroll-mt-6 pt-2">
        <h2 className="font-serif text-[1.75rem] sm:text-[1.9rem] font-bold text-[#1b1b1b] mb-4 leading-snug">
          Stay Safe During Winter Weather
        </h2>

        {/* Red Warning Callout Box */}
        <div
          role="alert"
          className="bg-[#fbf3f4] px-6 py-6 mb-6 flex items-center gap-5 rounded-none"
        >
          <div
            className="w-11 h-11 rounded-full bg-[#c31c2e] text-white flex items-center justify-center shrink-0 font-serif font-bold text-2xl"
            aria-label="alert - warning"
          >
            !
          </div>
          <p className="text-[15.5px] font-bold text-[#c31c2e] leading-[1.55]">
            Avoid carbon monoxide poisoning. Only use generators and grills outdoors and away from
            windows and never heat your home with a gas stovetop or oven. Using an oven or stovetop
            for heat can also increase the risk of fires, burns and could damage the appliance.
          </p>
        </div>

        {/* Bulleted Safety Instructions */}
        <ul className="list-disc pl-6 space-y-3 text-[16px] text-[#1b1b1b] mb-8">
          <li>Stay off roads if at all possible. If trapped in your car, then stay inside.</li>
          <li>
            Limit your time outside. If you need to go outside, wear layers of warm clothing. Watch
            for signs of frostbite and hypothermia.
          </li>
          <li>
            Reduce the risk of a heart attack by avoiding overexertion when shoveling snow and
            walking in the snow.
          </li>
        </ul>

        <h3 className="font-serif text-[1.35rem] font-bold text-[#1b1b1b] mb-6">
          <strong>
            Learn the signs of, and basic treatments for, frostbite and hypothermia.
          </strong>
        </h3>

        {/* Two-Column Frostbite & Hypothermia Grid with Green Clinical Illustrations */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 mb-12">
          {/* Frostbite Column */}
          <div>
            <figure className="mb-4 flex items-center justify-start">
              <svg viewBox="0 0 80 80" className="w-16 h-16" aria-label="Frostbite hand diagram">
                <path
                  d="M26 44 L26 22 C26 19, 31 19, 31 22 L31 38 M33 38 L33 16 C33 13, 38 13, 38 16 L38 38 M40 38 L40 18 C40 15, 45 15, 45 18 L45 39 M47 40 L47 25 C47 22, 52 22, 52 25 L52 48 C52 58, 44 65, 34 65 C25 65, 20 58, 20 49 L20 36 C20 33, 25 33, 25 36 L25 44"
                  fill="none"
                  stroke="#538200"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="28.5" cy="21" r="2.5" fill="#538200" />
                <circle cx="35.5" cy="15" r="2.5" fill="#538200" />
                <circle cx="42.5" cy="17" r="2.5" fill="#538200" />
                <circle cx="49.5" cy="24" r="2.5" fill="#538200" />
              </svg>
            </figure>
            <p className="text-[16px] text-[#1b1b1b] mb-3 leading-[1.6]">
              <strong>Frostbite</strong> causes loss of feeling and color around the face, fingers
              and toes.
            </p>
            <ul className="list-disc pl-6 space-y-2.5 text-[16px] text-[#1b1b1b] leading-[1.6]">
              <li>
                <strong>Signs</strong>: Numbness, white or grayish-yellow skin, firm or waxy skin.
              </li>
              <li>
                <strong>Actions</strong>: Go to a warm room. Soak in warm water. Use body heat to
                warm. Do not massage or use a heating pad.
              </li>
            </ul>
          </div>

          {/* Hypothermia Column */}
          <div>
            <figure className="mb-4 flex items-center justify-start">
              <svg
                viewBox="0 0 80 80"
                className="w-16 h-16"
                aria-label="Hypothermia thermometer diagram"
              >
                <path
                  d="M34 16 C34 11, 42 11, 42 16 L42 46 C46 49, 48 53, 48 58 C48 65, 43 70, 38 70 C33 70, 28 65, 28 58 C28 53, 30 49, 34 46 Z"
                  fill="none"
                  stroke="#538200"
                  strokeWidth="2.8"
                />
                <circle cx="38" cy="58" r="6" fill="#538200" />
                <line x1="38" y1="36" x2="38" y2="54" stroke="#538200" strokeWidth="3.5" />
                <line x1="46" y1="22" x2="52" y2="22" stroke="#538200" strokeWidth="2.4" />
                <line x1="46" y1="30" x2="50" y2="30" stroke="#538200" strokeWidth="2.4" />
                <line x1="46" y1="38" x2="52" y2="38" stroke="#538200" strokeWidth="2.4" />
              </svg>
            </figure>
            <p className="text-[16px] text-[#1b1b1b] mb-3 leading-[1.6]">
              <strong>Hypothermia</strong> is an unusually low body temperature. A temperature
              below 95 degrees is an emergency.
            </p>
            <ul className="list-disc pl-6 space-y-2.5 text-[16px] text-[#1b1b1b] leading-[1.6]">
              <li>
                <strong>Signs</strong>: Shivering, exhaustion, confusion, fumbling hands, memory
                loss, slurred speech or drowsiness.
              </li>
              <li>
                <strong>Actions</strong>: Go to a warm room. Warm the center of the body
                first—chest, neck, head and groin. Keep dry and wrapped up in warm blankets,
                including the head and neck.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* SECTION: Generator Safety */}
      <section id="generator" className="scroll-mt-6 pt-2 mb-10">
        <h2 className="font-serif text-[1.75rem] sm:text-[1.9rem] font-bold text-[#1b1b1b] mb-4 leading-snug">
          <strong>Generator Safety</strong>
        </h2>

        <div className="flex items-center gap-6 mb-5">
          <figure className="w-16 h-16 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 64 64" className="w-14 h-14" aria-label="Portable generator icon">
              <rect
                x="10"
                y="16"
                width="44"
                height="34"
                rx="4"
                fill="none"
                stroke="#538200"
                strokeWidth="3.2"
              />
              <rect x="16" y="22" width="32" height="22" rx="2" fill="#538200" />
              <path
                d="M33 25 L26 34 L32 34 L29 41 L38 31 L32 31 Z"
                fill="#ffffff"
              />
              <line x1="16" y1="54" x2="22" y2="54" stroke="#538200" strokeWidth="3.5" />
              <line x1="42" y1="54" x2="48" y2="54" stroke="#538200" strokeWidth="3.5" />
            </svg>
          </figure>
          <p className="text-[16px] text-[#1b1b1b] leading-[1.65]">
            Generators can be helpful when the power goes out. It is important to know how to use
            them safely to prevent carbon monoxide (CO) poisoning and other hazards. Use the{' '}
            <button
              type="button"
              onClick={() => onOpenCommandCenter('calculators')}
              className="text-[#3d6317] underline hover:text-[#243d0c] font-bold cursor-pointer"
            >
              Frostline Generator Wattage &amp; 20-Foot Setback Calculator
            </button>{' '}
            to verify appliance surge wattage and safe outdoor placement.
          </p>
        </div>

        <ul className="list-disc pl-6 space-y-2.5 text-[16px] text-[#1b1b1b] leading-[1.65]">
          <li>
            Generators and fuel should always be used outdoors and <em>at least</em> 20 feet away
            from windows, doors and attached garages.
          </li>
          <li>
            <strong>
              Install working carbon monoxide detectors on every level of your home.
            </strong>{' '}
            Carbon monoxide is a colorless, odorless gas that can kill you, your family and pets.
          </li>
          <li>
            Keep the generator dry and protected from rain or flooding. Touching a wet generator or
            devices connected to one can cause electrical shock.
          </li>
          <li>Always connect the generator to appliances with heavy-duty extension cords.</li>
          <li>
            Let the generator cool before refueling. Fuel spilled on hot engine parts can ignite.
          </li>
          <li>
            Follow manufacturer’s instructions <em>carefully</em>.
          </li>
        </ul>
      </section>

      {/* SECTION: Frostline Operational Tools (01-09) */}
      <section
        id="frostline-tools"
        className="scroll-mt-6 pt-4 pb-6 mb-10 border-t border-b border-[#d6d7d9]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-serif text-[1.75rem] font-bold text-[#1b1b1b] leading-snug">
              Frostline Winter Weather Operational Tools (01–09)
            </h2>
            <p className="text-[15px] text-[#3d4551] mt-1">
              Launch any of our nine integrated Frostline winter preparedness, physics calculator,
              and audit tools below, or switch your active operational role.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['Citizen', 'Responder', 'Volunteer', 'Administrator'] as const).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => onSelectDemoRoleAndEnter(role)}
                className="border border-[#3d6317] bg-white hover:bg-[#3d6317] text-[#3d6317] hover:text-white px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer"
              >
                Enter as {role}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          {frostlineTools.map((tool) => (
            <div
              key={tool.id}
              className="border border-[#d6d7d9] bg-[#f9f9f7] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317] mb-1">
                  Frostline Tool {tool.code} · {tool.metric}
                </div>
                <h3 className="font-serif text-[1.1rem] font-bold text-[#1b1b1b] mb-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenCommandCenter(tool.id)}
                    className="text-left hover:text-[#3d6317] underline decoration-[#3d6317]/60 cursor-pointer"
                  >
                    {tool.title}
                  </button>
                </h3>
                <p className="text-[14px] text-[#3d4551] leading-relaxed">{tool.desc}</p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onOpenCommandCenter(tool.id)}
                  className="bg-[#3d6317] hover:bg-[#2d4a10] text-white px-4 py-2 text-xs font-bold transition-colors cursor-pointer"
                >
                  Open {tool.title.split('&')[0].trim()} →
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION: Associated Content */}
      <section id="associated" className="scroll-mt-6 pt-2 mb-8">
        <h2 className="font-serif text-[1.75rem] sm:text-[1.9rem] font-bold text-[#1b1b1b] mb-4 leading-snug">
          Associated Content
        </h2>
        <ul className="list-disc pl-6 space-y-2.5 text-[16px] text-[#1b1b1b]">
          <li>
            <button
              type="button"
              onClick={() => onOpenCommandCenter('calculators')}
              className="text-[#3d6317] underline hover:text-[#243d0c] text-left font-bold cursor-pointer"
            >
              Frostline Winter Safety Calculators (Wind Chill, Roof Snow Load, Generator Setback, Car Fuel Runtime, De-Icer &amp; Pipe Freeze)
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => onOpenCommandCenter('audit')}
              className="text-[#3d6317] underline hover:text-[#243d0c] text-left font-bold cursor-pointer"
            >
              Frostline 100-Item Engineering &amp; UI/UX Audit Ledger (#001–#100)
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => onOpenCommandCenter('frostai')}
              className="text-[#3d6317] underline hover:text-[#243d0c] text-left cursor-pointer"
            >
              Winter Safety Toolkit (Frostline FrostAI &amp; 72-Hour Planner)
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => onOpenCommandCenter('command')}
              className="text-[#3d6317] underline hover:text-[#243d0c] text-left cursor-pointer"
            >
              Winter Storm Information Sheet &amp; Frostline Command Map
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => onOpenCommandCenter('plowgrid')}
              className="text-[#3d6317] underline hover:text-[#243d0c] text-left cursor-pointer"
            >
              Frostline 511 Snowplow Digital Twin &amp; Curb Compliance
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => onOpenCommandCenter('lifelines')}
              className="text-[#3d6317] underline hover:text-[#243d0c] text-left cursor-pointer"
            >
              Frostline Medical Power Lifelines &amp; 36-Hour Indoor Heat-Loss Lab
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => onOpenCommandCenter('community')}
              className="text-[#3d6317] underline hover:text-[#243d0c] text-left cursor-pointer"
            >
              Frostline Neighbor Mutual Aid &amp; Warming Shelter Directory
            </button>
          </li>
        </ul>
      </section>

      {/* Last Updated & Return to Top */}
      <div className="pt-4 space-y-4 text-[15px] text-[#1b1b1b]">
        <p>Last Updated: 12/10/2026</p>
        <p>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-[#3d6317] underline hover:text-[#243d0c]"
          >
            Return to top
          </a>
        </p>
      </div>
    </article>
  );
};
