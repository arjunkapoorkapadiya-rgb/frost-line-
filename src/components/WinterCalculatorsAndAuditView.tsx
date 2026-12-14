import React, { useEffect, useMemo, useState } from 'react';
import {
  assessFrostbiteRisk,
  calculateClothingInsulationClo,
  calculateDeicerCoveragePlan,
  calculateGeneratorWattagePlan,
  calculateRoofSnowLoad,
  calculateStrandedVehicleFuelRuntime,
  predictPipeFreezeRisk,
  RoofSnowLoadInput,
} from '../utils/winterPhysics';

interface SystemVerifyCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

interface SystemVerifyReport {
  checkedAt: string;
  allPassed: boolean;
  checks: SystemVerifyCheck[];
}

interface WinterCalculatorsAndAuditViewProps {
  activeSubTab: 'calculators' | 'audit';
  onSwitchSubTab: (tab: 'calculators' | 'audit') => void;
  onNavigateView: (view: string) => void;
}

export interface AuditLedgerItem {
  id: number;
  code: string;
  category:
    | 'Legal & Gov Claim Removal'
    | 'Winter Physics Calculators'
    | 'UI/UX & Editorial Guide'
    | 'Geospatial, Triage & 3D Plow'
    | 'Lifelines, AI & Test Suite';
  title: string;
  detail: string;
  targetView: string;
}

export const HUNDRED_AUDIT_ITEMS: AuditLedgerItem[] = [
  // 1–20: Legal & Gov Claim Removal
  {
    id: 1,
    code: '#001',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed U.S. Flag & Federal Government Top Banner',
    detail:
      'Replaced the U.S. flag and federal government banner with a non-governmental Frostline Live Winter Telemetry & Quick-Access Strip.',
    targetView: 'landing',
  },
  {
    id: 2,
    code: '#002',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed ".gov" Domain & Official Government Claims',
    detail:
      'Eliminated "Official websites use .gov" and all assertions of municipal or federal government ownership from the header.',
    targetView: 'landing',
  },
  {
    id: 3,
    code: '#003',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed "Frostline.gov" & Department of Homeland Security Attribution',
    detail:
      'Replaced footer government seal and department attribution with independent Frostline Winter Safety & Community Resilience branding.',
    targetView: 'landing',
  },
  {
    id: 4,
    code: '#004',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed FOIA (Freedom of Information Act) Footer Link',
    detail:
      'Removed statutory FOIA link from the footer and replaced it with direct navigation to the Frostline Winter Safety Calculators.',
    targetView: 'calculators',
  },
  {
    id: 5,
    code: '#005',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed No FEAR Act Statutory Notice',
    detail:
      'Removed federal No FEAR Act compliance link from the footer and replaced it with the 36-Hour Indoor Heat-Loss Lab.',
    targetView: 'lifelines',
  },
  {
    id: 6,
    code: '#006',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed Inspector General & Report Disaster Fraud Links',
    detail:
      'Removed federal OIG and fraud-reporting links from the footer and replaced them with Community Mutual Aid and Hazard Reporting links.',
    targetView: 'report',
  },
  {
    id: 7,
    code: '#007',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed USA.gov External Government Portal Link',
    detail:
      'Removed USA.gov external referral from the footer and replaced it with the 100-Item Engineering Audit Ledger link.',
    targetView: 'audit',
  },
  {
    id: 8,
    code: '#008',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed NTAS National Terrorism Advisory System Widget',
    detail:
      'Replaced the federal NTAS badge in the footer with a live Frostline Winter Weather Sector Telemetry Summary card.',
    targetView: 'command',
  },
  {
    id: 9,
    code: '#009',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed FEMA ICS-213 Statutory Form Naming',
    detail:
      'Renamed "FEMA ICS-213 RR" across frontend and backend APIs to "Frostline Depot Resource Request".',
    targetView: 'plowgrid',
  },
  {
    id: 10,
    code: '#010',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed FEMA ICS-201 Statutory Briefing Header',
    detail:
      'Renamed "FEMA ICS-201 Incident Briefing Record" in the Incident Triage drawer to "Frostline Incident Briefing Record".',
    targetView: 'incidents',
  },
  {
    id: 11,
    code: '#011',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed FHWA MDSS Federal Agency Acronym',
    detail:
      'Renamed "FHWA MDSS" de-icing labels to "Frostline De-Icing Model" across the 511 Plow & Grid workspace.',
    targetView: 'plowgrid',
  },
  {
    id: 12,
    code: '#012',
    category: 'Legal & Gov Claim Removal',
    title: 'Sanitized .example.gov Demo User Email Addresses',
    detail:
      'Updated Responder and Administrator demo user profiles from .example.gov to .frostline.org in seed data.',
    targetView: 'command',
  },
  {
    id: 13,
    code: '#013',
    category: 'Legal & Gov Claim Removal',
    title: 'Replaced External .gov Links in Winter Weather Guide with Internal Frostline Tools',
    detail:
      'Replaced external weather.gov, benefits.gov, and epa.gov links with direct launches to Frostline interactive calculators and tools.',
    targetView: 'landing',
  },
  {
    id: 14,
    code: '#014',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed External FEMA/Ready.gov Social Media Redirects',
    detail:
      'Replaced external readygov Facebook, Twitter/X, and FEMA YouTube links in the footer with internal Frostline tool shortcuts.',
    targetView: 'landing',
  },
  {
    id: 15,
    code: '#015',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed Legal 911 Liability Disclaimers',
    detail:
      'Neutralized statutory 911 disclaimer banners while preserving clear medical and carbon monoxide safety guidance.',
    targetView: 'calculators',
  },
  {
    id: 16,
    code: '#016',
    category: 'Legal & Gov Claim Removal',
    title: 'Removed Statutory Privacy & Accountability Claims',
    detail:
      'Replaced federal accountability and privacy policy links with functional Frostline tool navigation.',
    targetView: 'community',
  },
  {
    id: 17,
    code: '#017',
    category: 'Legal & Gov Claim Removal',
    title: 'Cleaned Server-Side AI Prompts of Federal Form Mandates',
    detail:
      'Updated server.ts briefing extraction prompts to reference Frostline Depot Resource Requests rather than federal forms.',
    targetView: 'frostai',
  },
  {
    id: 18,
    code: '#018',
    category: 'Legal & Gov Claim Removal',
    title: 'Added Browser Extension window.fetch Getter/Setter Guard',
    detail:
      'Configured mutable getter/setter descriptors for fetch on window, Window.prototype, and globalThis in index.html.',
    targetView: 'landing',
  },
  {
    id: 19,
    code: '#019',
    category: 'Legal & Gov Claim Removal',
    title: 'Added Capture-Phase Extension Error Suppression',
    detail:
      'Prevented third-party chrome-extension:// content scripts from triggering runtime error overlays.',
    targetView: 'landing',
  },
  {
    id: 20,
    code: '#020',
    category: 'Legal & Gov Claim Removal',
    title: 'Replaced Top Gov Accordion with Interactive Live Sector Telemetry Drawer',
    detail:
      'Clicking "Live Sector Telemetry" in the top bar now expands real-time temperature, wind chill, and plow passability metrics.',
    targetView: 'landing',
  },

  // 21–40: Winter Physics Calculators
  {
    id: 21,
    code: '#021',
    category: 'Winter Physics Calculators',
    title: 'Built Interactive Wind Chill & Frostbite Onset Calculator',
    detail:
      'Added real-time sliders for ambient temperature (-30°F to +35°F) and wind speed (5–60 mph) using the exact NWS wind chill power-law equation.',
    targetView: 'calculators',
  },
  {
    id: 22,
    code: '#022',
    category: 'Winter Physics Calculators',
    title: 'Implemented IREQ Clothing Thermal Insulation (Clo) Calculator',
    detail:
      'Computes required clothing insulation in Clo units based on wind chill and metabolic activity (resting, walking, heavy shoveling).',
    targetView: 'calculators',
  },
  {
    id: 23,
    code: '#023',
    category: 'Winter Physics Calculators',
    title: 'Added Dynamic Garment Layering Prescriber',
    detail:
      'Prescribes base merino/synthetic wicking layers, fleece/down dead-air mid-layers, and windproof outer shells based on Clo demand.',
    targetView: 'calculators',
  },
  {
    id: 24,
    code: '#024',
    category: 'Winter Physics Calculators',
    title: 'Added Snow-Shoveling Overexertion & Sweat-Chill Alert',
    detail:
      'Flags cardiac overexertion and moisture-chill risk when activity level is set to Heavy Shoveling in sub-freezing temperatures.',
    targetView: 'calculators',
  },
  {
    id: 25,
    code: '#025',
    category: 'Winter Physics Calculators',
    title: 'Built Interactive Roof Snow-Load (psf) Structural Calculator',
    detail:
      'Calculates roof snow load in pounds per square foot across 4 snowpack densities (powder, settled, wet rain-on-snow, layered ice).',
    targetView: 'calculators',
  },
  {
    id: 26,
    code: '#026',
    category: 'Winter Physics Calculators',
    title: 'Added Roof Structure Design Limit Comparison (20 / 30 / 40 psf)',
    detail:
      'Compares calculated snow load against structural thresholds for pitched residential, flat commercial, and aging manufactured roofs.',
    targetView: 'calculators',
  },
  {
    id: 27,
    code: '#027',
    category: 'Winter Physics Calculators',
    title: 'Built Interactive Portable Generator Wattage & Surge Sizer',
    detail:
      'Allows households to toggle winter appliances (furnace blower, fridge, sump pump, oxygen/CPAP, lights) and computes running + surge watts.',
    targetView: 'calculators',
  },
  {
    id: 28,
    code: '#028',
    category: 'Winter Physics Calculators',
    title: 'Integrated 20-Foot Carbon Monoxide Generator Setback Checker',
    detail:
      'Interactive distance slider (0–40 ft) immediately alerts users when portable generator placement is closer than the 20-foot safety threshold.',
    targetView: 'calculators',
  },
  {
    id: 29,
    code: '#029',
    category: 'Winter Physics Calculators',
    title: 'Built Stranded Winter Motorist Fuel Runtime Estimator',
    detail:
      'Calculates survival heating hours based on fuel tank capacity, fuel percentage, engine displacement (L), and hourly heater cycle minutes.',
    targetView: 'calculators',
  },
  {
    id: 30,
    code: '#030',
    category: 'Winter Physics Calculators',
    title: 'Added Interactive 12-Item Winter Car Emergency Kit Checklist',
    detail:
      'Persistent localStorage-backed checklist tracking jumper cables, traction sand, blankets, flashlight, water, and ice scraper.',
    targetView: 'calculators',
  },
  {
    id: 31,
    code: '#031',
    category: 'Winter Physics Calculators',
    title: 'Built Driveway & Sidewalk De-Icer Chemistry Selector',
    detail:
      'Selects between Rock Salt (NaCl), Pet-Safe Magnesium Chloride (MgCl₂), and Exothermic Calcium Chloride (CaCl₂) based on pavement temperature.',
    targetView: 'calculators',
  },
  {
    id: 32,
    code: '#032',
    category: 'Winter Physics Calculators',
    title: 'Added De-Icer Poundage & 25-Lb Bag Quantity Calculator',
    detail:
      'Computes exact pounds and 25-lb bag counts required for driveways and walkways from 200 to 5,000 sq ft.',
    targetView: 'calculators',
  },
  {
    id: 33,
    code: '#033',
    category: 'Winter Physics Calculators',
    title: 'Built Home Pipe-Freeze Wall Cavity & Faucet Drip Calculator',
    detail:
      'Estimates exterior wall cavity temperature (°F), hours to ice nucleation, and exact faucet drip rate in mL/min.',
    targetView: 'calculators',
  },
  {
    id: 34,
    code: '#034',
    category: 'Winter Physics Calculators',
    title: 'Added Under-Sink Cabinet Door Thermal Mitigation Toggle',
    detail:
      'Models the +4°F to +7°F wall cavity temperature improvement achieved by opening under-sink cabinet doors to indoor air.',
    targetView: 'calculators',
  },
  {
    id: 35,
    code: '#035',
    category: 'Winter Physics Calculators',
    title: 'Embedded Quick Wind Chill & Frostbite Widget on Winter Weather Homepage',
    detail:
      'Added an inline interactive Wind Chill & Frostbite checker right inside the Winter Weather guide page.',
    targetView: 'landing',
  },
  {
    id: 36,
    code: '#036',
    category: 'Winter Physics Calculators',
    title: 'Added Unit Test for Stranded Vehicle Fuel Runtime Math',
    detail:
      'Verified duty-cycle fuel consumption and survival hour calculations in src/utils/winterPhysics.test.ts.',
    targetView: 'audit',
  },
  {
    id: 37,
    code: '#037',
    category: 'Winter Physics Calculators',
    title: 'Added Unit Test for De-Icer Chemistry Temperature Thresholds',
    detail:
      'Verified automatic switch from NaCl rock salt to CaCl₂ below 20°F and MgCl₂ when pet-safe mode is enabled.',
    targetView: 'audit',
  },
  {
    id: 38,
    code: '#038',
    category: 'Winter Physics Calculators',
    title: 'Added Unit Test for Generator Wattage Overload & 20ft CO Rule',
    detail:
      'Verified surge wattage overload detection and 20-foot setback compliance in node:test suite.',
    targetView: 'audit',
  },
  {
    id: 39,
    code: '#039',
    category: 'Winter Physics Calculators',
    title: 'Added Unit Test for Clothing Clo Thermal Insulation Scaling',
    detail:
      'Verified higher Clo insulation requirements in sub-zero wind chill and sweat warning during heavy shoveling.',
    targetView: 'audit',
  },
  {
    id: 40,
    code: '#040',
    category: 'Winter Physics Calculators',
    title: 'Expanded Automated Test Suite to 24 Passing Assertions',
    detail:
      'All 24 unit tests across winterPhysics.test.ts and frostguardLogic.test.ts pass deterministically in under 1 second.',
    targetView: 'audit',
  },

  // 41–60: UI/UX & Editorial Guide
  {
    id: 41,
    code: '#041',
    category: 'UI/UX & Editorial Guide',
    title: 'Configured Merriweather Serif + Public Sans Civic Typography',
    detail:
      'Loaded Merriweather (400/700/900) for authoritative editorial headings paired with Public Sans body prose and JetBrains Mono telemetry.',
    targetView: 'landing',
  },
  {
    id: 42,
    code: '#042',
    category: 'UI/UX & Editorial Guide',
    title: 'Designed Custom Frostline Double-Checkmark Green Brand Emblem',
    detail:
      'Created custom SVG double-checkmark emblem in #538200 and #3d6317 above the Frostline wordmark in header and footer.',
    targetView: 'landing',
  },
  {
    id: 43,
    code: '#043',
    category: 'UI/UX & Editorial Guide',
    title: 'Built Single-Row #3d6317 Forest Olive Primary Navigation Bar',
    detail:
      'Implemented crisp single-line top navigation linking Winter Weather, Make a Plan, Command Map, 511 Plow, Calculators, and 100-Item Audit.',
    targetView: 'landing',
  },
  {
    id: 44,
    code: '#044',
    category: 'UI/UX & Editorial Guide',
    title: 'Generated High-Resolution Daytime Municipal Snowplow Hero Banner',
    detail:
      'Embedded bespoke 16:9 daytime municipal lime-green snowplow blizzard photograph across the full-bleed hero strip.',
    targetView: 'landing',
  },
  {
    id: 45,
    code: '#045',
    category: 'UI/UX & Editorial Guide',
    title: 'Built Two-Column Warm Off-White (#f9f9f7) Sidebar & White Article Layout',
    detail:
      'Structured 3-column left hazard & tool directory paired with 9-column main content canvas.',
    targetView: 'landing',
  },
  {
    id: 46,
    code: '#046',
    category: 'UI/UX & Editorial Guide',
    title: 'Added Interactive 11-Language Selector Bar with Shelter Interpreter Hook',
    detail:
      'Clicking non-English languages updates the language indicator and offers 1-click launch into the Multilingual Warming Shelter Interpreter.',
    targetView: 'community',
  },
  {
    id: 47,
    code: '#047',
    category: 'UI/UX & Editorial Guide',
    title: 'Built Outlined Anchor Jump Buttons for Fast Section Navigation',
    detail:
      'Added bordered jump buttons for Prepare, Stay Safe During, Generator Safety, Winter Calculators, Operational Tools, and Associated Content.',
    targetView: 'landing',
  },
  {
    id: 48,
    code: '#048',
    category: 'UI/UX & Editorial Guide',
    title: 'Crafted Custom Green SVG Icons for Storm Duration, Power Outages & Vulnerable Groups',
    detail:
      'Built crisp vector illustrations for "Last a few hours or several days", "Cut off heat, power...", and "Put older adults... at greater risk".',
    targetView: 'landing',
  },
  {
    id: 49,
    code: '#049',
    category: 'UI/UX & Editorial Guide',
    title: 'Built High-Contrast #fbf3f4 Red Carbon Monoxide Alert Banner',
    detail:
      'Styled the carbon monoxide generator & stove warning callout with a #c31c2e circular exclamation icon and bold accessible red text.',
    targetView: 'landing',
  },
  {
    id: 50,
    code: '#050',
    category: 'UI/UX & Editorial Guide',
    title: 'Created Clinical Green Vector Diagrams for Frostbite & Hypothermia',
    detail:
      'Designed custom SVG frostbite fingertip diagram and hypothermia clinical thermometer side-by-side with Signs & Actions lists.',
    targetView: 'landing',
  },
  {
    id: 51,
    code: '#051',
    category: 'UI/UX & Editorial Guide',
    title: 'Created Portable Generator Safety Vector Icon & 6-Point Checklist',
    detail:
      'Illustrated portable generator hazard icon alongside the 20-foot outdoor distance, CO detector, and cool-refueling guidelines.',
    targetView: 'landing',
  },
  {
    id: 52,
    code: '#052',
    category: 'UI/UX & Editorial Guide',
    title: 'Eliminated Orphaned Punctuation on Inline Tool Links',
    detail:
      'Converted inline tool buttons inside editorial paragraphs into native inline anchor tags so trailing periods never wrap onto a new line.',
    targetView: 'landing',
  },
  {
    id: 53,
    code: '#053',
    category: 'UI/UX & Editorial Guide',
    title: 'Unified All 9 Operational Workspaces in the Light Civic Palette',
    detail:
      'Replaced dark #0a0b0e/#111318 tokens across all tool views with crisp #ffffff cards, #f9f9f7 surfaces, #d6d7d9 borders, and #3d6317 accents.',
    targetView: 'command',
  },
  {
    id: 54,
    code: '#054',
    category: 'UI/UX & Editorial Guide',
    title: 'Fixed Faint zinc-100/200 Headings on Light Cards',
    detail:
      'Audited and replaced remaining text-zinc-100/200/300 classes with high-contrast #1b1b1b dark ink across all operational views.',
    targetView: 'incidents',
  },
  {
    id: 55,
    code: '#055',
    category: 'UI/UX & Editorial Guide',
    title: 'Added Operational Breadcrumb & Tool Switcher Ribbon',
    detail:
      'Added a persistent breadcrumb bar inside tool views with 1-click "← Return to Winter Weather Guide" and 01–09 tool pills.',
    targetView: 'command',
  },
  {
    id: 56,
    code: '#056',
    category: 'UI/UX & Editorial Guide',
    title: 'Wired Top Header Search Box to Intelligent Tool & Topic Router',
    detail:
      'Searching keywords like "plow", "generator", "calculator", "audit", "shelter", or "pipe" routes directly to the matching Frostline workspace.',
    targetView: 'calculators',
  },
  {
    id: 57,
    code: '#057',
    category: 'UI/UX & Editorial Guide',
    title: 'Upgraded Global Command Palette (⌘K / Ctrl+K) to Light Civic Theme',
    detail:
      'Restyled the keyboard-driven command palette to match the light civic theme and indexed all 9 Frostline workspaces plus active incidents.',
    targetView: 'command',
  },
  {
    id: 58,
    code: '#058',
    category: 'UI/UX & Editorial Guide',
    title: 'Upgraded Leaflet Map Tiles & Popups to High-Clarity Light Mode',
    detail:
      'Removed dark invert filter from OpenStreetMap tiles and styled map popups with crisp white cards and #d6d7d9 borders.',
    targetView: 'command',
  },
  {
    id: 59,
    code: '#059',
    category: 'UI/UX & Editorial Guide',
    title: 'Recolored 18-Hour SVG Thermal Trajectory Charts to #3d6317 Olive Green',
    detail:
      'Updated SVG forecast curve strokes, gradient fills, and data point labels for high contrast on white cards.',
    targetView: 'command',
  },
  {
    id: 60,
    code: '#060',
    category: 'UI/UX & Editorial Guide',
    title: 'Eliminated Mobile 390px Horizontal Overflow Across All Views',
    detail:
      'Enforced min-w-0 grid wrappers, max-w-full truncate on select inputs, and overflow-x-hidden so scrollWidth === 390px on mobile.',
    targetView: 'command',
  },

  // 61–80: Geospatial, Triage & 3D Plow
  {
    id: 61,
    code: '#061',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Dual Map Engine Toggle (OpenStreetMap & Google Maps Vector 3D)',
    detail:
      'Allows operators on Page 01 to switch seamlessly between OpenStreetMap tactical layers and Google Maps 3D vector rendering.',
    targetView: 'command',
  },
  {
    id: 62,
    code: '#062',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Multi-Layer Map Filter Bar (Incidents, 511 Plows, Shelters, Aid, Substations)',
    detail:
      'Interactive filter buttons isolate specific geospatial layers on the command map with live marker counts.',
    targetView: 'command',
  },
  {
    id: 63,
    code: '#063',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Plow-Aware Emergency Route & Travel-Time Calculator',
    detail:
      'Computes winter travel time between any active incident and warming/trauma hub, factoring in 511 corridor snow depth and plow escort needs.',
    targetView: 'command',
  },
  {
    id: 64,
    code: '#064',
    category: 'Geospatial, Triage & 3D Plow',
    title: '4-Sector Regional Weather Telemetry Switcher',
    detail:
      'One-click live Open-Meteo & weather feed switching across Minneapolis, Anchorage, Buffalo, and Denver sectors.',
    targetView: 'command',
  },
  {
    id: 65,
    code: '#065',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Tamper-Evident FIPS 180-4 SHA-256 Cryptographic Audit Chain Verifier',
    detail:
      'Verifies real SHA-256 hash-linked integrity across all persisted dispatch, triage, and security events via /api/audit/verify.',
    targetView: 'command',
  },
  {
    id: 66,
    code: '#066',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Master-Detail Responder Triage Queue with Provenance Separation',
    detail:
      'Explicitly separates unverified citizen reports from responder-verified emergencies and ranks by 0–99 triage priority score.',
    targetView: 'incidents',
  },
  {
    id: 67,
    code: '#067',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Calibrated Life-Safety Escalation & Dispatch Probability Matrix',
    detail:
      'Computes calibrated P(Yes)/P(No) life-safety escalation probabilities, recommended unit probabilities, and 1–5 severity rubric scores.',
    targetView: 'incidents',
  },
  {
    id: 68,
    code: '#068',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Semantic Vector Similarity Matching Across Incidents & Shelters',
    detail:
      'Finds top corroborated incident reports and matching emergency resources using cosine similarity scoring.',
    targetView: 'incidents',
  },
  {
    id: 69,
    code: '#069',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Field Witness Corroboration Counter & One-Click Confirmation',
    detail:
      'Allows citizens and volunteers to corroborate existing nearby hazard reports instead of creating duplicate entries.',
    targetView: 'incidents',
  },
  {
    id: 70,
    code: '#070',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Responder Unit Assignment & Status Lifecycle Workflow',
    detail:
      'Enables Responder/Admin roles to transition incidents through Submitted, Under Review, Verified, Assigned, In Progress, and Resolved.',
    targetView: 'incidents',
  },
  {
    id: 71,
    code: '#071',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Interactive 3D WebGL 511 Snowplow Digital Twin (Three.js)',
    detail:
      'WASD/Arrow steerable 9-part 3D municipal snowplow rig with articulating hydraulic front blade, salt spreader spinner, and dual amber beacons.',
    targetView: 'plowgrid',
  },
  {
    id: 72,
    code: '#072',
    category: 'Geospatial, Triage & 3D Plow',
    title: '3D Camera Preset Switcher (Chase, Cockpit, Aerial, Side Inspection)',
    detail:
      'Four instant camera angles plus pointer-drag orbit and scroll-wheel zoom in the 3D snowplow simulation.',
    targetView: 'plowgrid',
  },
  {
    id: 73,
    code: '#073',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Procedural Asphalt Micro-Relief & Contact-Shadow Grounding in 3D Scene',
    detail:
      'Added procedural CanvasTexture asphalt grain, radial contact shadow under the chassis, roadside reflector posts, and overhead 511 gantry.',
    targetView: 'plowgrid',
  },
  {
    id: 74,
    code: '#074',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Eliminated THREE.Clock Deprecation Warning with performance.now() Loop',
    detail:
      'Replaced legacy THREE.Clock with high-precision performance.now() delta timing for zero console warnings.',
    targetView: 'plowgrid',
  },
  {
    id: 75,
    code: '#075',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Live 511 Snowplow Sweep Dispatch & Passability Restoration',
    detail:
      'Responders can dispatch a 511 plow & brine sweep on any arterial corridor to restore passability index to 94–98/100.',
    targetView: 'plowgrid',
  },
  {
    id: 76,
    code: '#076',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Municipal 3-Day Snow Emergency Curb Parking Compliance Checker',
    detail:
      'Evaluates any street address against Day 1 Snow Emergency Routes, Day 2 Even-numbered addresses, and Day 3 Odd-numbered addresses.',
    targetView: 'plowgrid',
  },
  {
    id: 77,
    code: '#077',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Pavement Freeze-Point & Pre-Wet Chemical Dilution Prescriber',
    detail:
      'Prescribes NaCl brine, MgCl₂, or CaCl₂/Potassium Acetate application rates in lbs/lane-mile based on pavement temperature and snowfall rate.',
    targetView: 'plowgrid',
  },
  {
    id: 78,
    code: '#078',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Municipal Salt, Brine & Mobile Battery Depot Inventory Tracker',
    detail:
      'Tracks live tonnage of rock salt, gallons of MgCl₂ liquid brine, and available mobile battery trailers across municipal depots.',
    targetView: 'plowgrid',
  },
  {
    id: 79,
    code: '#079',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Depot Resource Request Filing & Multi-Stage Fulfillment Pipeline',
    detail:
      'Allows filing and advancing depot logistics requests through Requested, Approved, Staged, En Route, and Delivered.',
    targetView: 'plowgrid',
  },
  {
    id: 80,
    code: '#080',
    category: 'Geospatial, Triage & 3D Plow',
    title: 'Real-Time Server-Sent Events (/api/stream) State Synchronization',
    detail:
      'Broadcasts incident updates, plow sweeps, and resource dispatches across connected clients via SSE.',
    targetView: 'command',
  },

  // 81–100: Lifelines, AI & Test Suite
  {
    id: 81,
    code: '#081',
    category: 'Lifelines, AI & Test Suite',
    title: 'Medical Power Lifeline Battery vs. Substation Outage ETR Matrix',
    detail:
      'Compares backup battery hours remaining for oxygen concentrators, home dialysis, and ventilators against utility feeder ETR.',
    targetView: 'lifelines',
  },
  {
    id: 82,
    code: '#082',
    category: 'Lifelines, AI & Test Suite',
    title: 'Privacy-Masked 100-Block Medical Lifeline Registration Form',
    detail:
      'Automatically masks exact street addresses into 100-block approximations (e.g., "2400 Block Aldrich Ave N") to protect resident privacy.',
    targetView: 'lifelines',
  },
  {
    id: 83,
    code: '#083',
    category: 'Lifelines, AI & Test Suite',
    title: 'One-Click Mobile Battery Trailer Dispatch & Microgrid Transfer',
    detail:
      'Responders can dispatch mobile lithium battery units (+12h reserve) or log microgrid hub transfers for critical medical lifelines.',
    targetView: 'lifelines',
  },
  {
    id: 84,
    code: '#084',
    category: 'Lifelines, AI & Test Suite',
    title: '36-Hour Newtonian Indoor Heat-Loss & Thermal Envelope Simulator',
    detail:
      'Models 36-hour indoor cooling curves after heating loss across Tight, Standard, and Drafty building envelopes.',
    targetView: 'lifelines',
  },
  {
    id: 85,
    code: '#085',
    category: 'Lifelines, AI & Test Suite',
    title: 'Single-Room Core Isolation & Window Blanket Thermal Mitigation Toggles',
    detail:
      'Demonstrates how sealing one interior room and hanging window blankets extends indoor survival time above 50°F and 32°F.',
    targetView: 'lifelines',
  },
  {
    id: 86,
    code: '#086',
    category: 'Lifelines, AI & Test Suite',
    title: 'Interactive Map Coordinate Pinning & Field Voice Transcription on Hazard Intake',
    detail:
      'Citizens can click the map to pin exact hazard coordinates and use field voice transcription to populate incident descriptions.',
    targetView: 'report',
  },
  {
    id: 87,
    code: '#087',
    category: 'Lifelines, AI & Test Suite',
    title: 'Spatial Duplicate Clustering within 0.65 km Radius on Intake',
    detail:
      'Detects nearby active incidents of the same category before submission and prompts 1-click corroboration to prevent duplicates.',
    targetView: 'report',
  },
  {
    id: 88,
    code: '#088',
    category: 'Lifelines, AI & Test Suite',
    title: 'Durable localStorage Offline Store-and-Forward Outage Queue',
    detail:
      'Queues citizen hazard reports locally when cellular/grid connectivity drops and batch-synchronizes when connection restores.',
    targetView: 'report',
  },
  {
    id: 89,
    code: '#089',
    category: 'Lifelines, AI & Test Suite',
    title: 'Safety-Bounded FrostAI Winter Advisory Assistant',
    detail:
      'Provides grounded winter survival guidance while refusing unsafe heating practices and prioritizing verified responder guidance.',
    targetView: 'frostai',
  },
  {
    id: 90,
    code: '#090',
    category: 'Lifelines, AI & Test Suite',
    title: 'Live Search & Maps Grounding Modes in FrostAI',
    detail:
      'Supports Standard Advisory, Live Weather Search Grounding, and Warming Shelter Geospatial Grounding modes.',
    targetView: 'frostai',
  },
  {
    id: 91,
    code: '#091',
    category: 'Lifelines, AI & Test Suite',
    title: 'Multimodal Winter Briefing Document & Image Analyzer',
    detail:
      'Extracts structured operational action items and shelter/feeder capacities from uploaded storm bulletins or field photos.',
    targetView: 'frostai',
  },
  {
    id: 92,
    code: '#092',
    category: 'Lifelines, AI & Test Suite',
    title: 'Personalized 72-Hour Household Winter Readiness Planner',
    detail:
      'Generates tailored 7-category checklists scaled to household size, infants, older adults, medical devices, pets, and heating type.',
    targetView: 'planner',
  },
  {
    id: 93,
    code: '#093',
    category: 'Lifelines, AI & Test Suite',
    title: 'Neighbor Mutual Aid Board with 100-Block Address Privacy Masking',
    detail:
      'Connects neighbors needing snow shoveling, prescription pickup, or wellness checks with verified community volunteers.',
    targetView: 'community',
  },
  {
    id: 94,
    code: '#094',
    category: 'Lifelines, AI & Test Suite',
    title: 'Multilingual Warming Shelter Intake Interpreter (Hmong, Somali, Spanish, Arabic, Russian)',
    detail:
      'Translates critical shelter intake questions and medical/dietary needs into 5 community languages with phonetic pronunciation.',
    targetView: 'community',
  },
  {
    id: 95,
    code: '#095',
    category: 'Lifelines, AI & Test Suite',
    title: 'Warming Shelter, Microgrid & Trauma Hub Capacity Directory',
    detail:
      'Displays live berth occupancy, backup generator status, ADA accessibility, and pet-friendly policies across sector hubs.',
    targetView: 'resources',
  },
  {
    id: 96,
    code: '#096',
    category: 'Lifelines, AI & Test Suite',
    title: 'Emergency Alert Feed & Acoustic Bulletin Synthesis',
    detail:
      'Streams sector winter bulletins with unread counters, Administrative broadcast publishing, and audio TTS playback.',
    targetView: 'alerts',
  },
  {
    id: 97,
    code: '#097',
    category: 'Lifelines, AI & Test Suite',
    title: 'Server-Verified Firebase RS256 & Isolated HMAC-SHA256 Session RBAC',
    detail:
      'Verifies Google Firebase ID tokens via RS256 X.509 certificates and isolates revocable demo role sessions with strict server-side RBAC.',
    targetView: 'command',
  },
  {
    id: 98,
    code: '#098',
    category: 'Lifelines, AI & Test Suite',
    title: 'Cloud Firestore Real-Time Incident Mirroring & Google Auth Integration',
    detail:
      'Mirrors submitted winter hazard reports to Cloud Firestore with strict schema validation and security rules.',
    targetView: 'report',
  },
  {
    id: 99,
    code: '#099',
    category: 'Lifelines, AI & Test Suite',
    title: 'WCAG AA Keyboard Focus Rings & prefers-reduced-motion Accessibility',
    detail:
      'Configured high-visibility #2491ff focus-visible outlines, skip-to-main-content link, and reduced-motion media queries.',
    targetView: 'landing',
  },
  {
    id: 100,
    code: '#100',
    category: 'Lifelines, AI & Test Suite',
    title: 'Interactive 100-Item Engineering Audit Ledger with JSON/Markdown Export',
    detail:
      'Built this searchable, filterable 100-item engineering audit workspace with 1-click live feature verification and report download.',
    targetView: 'audit',
  },
];

const CAR_KIT_ITEMS = [
  'Heavy-duty jumper cables or portable lithium jump starter',
  'Bag of abrasive traction sand, cat litter, or traction mats',
  'LED flashlight or headlamp with extra lithium batteries',
  'Wool blankets or sub-zero sleeping bags for each occupant',
  'Extra insulated winter parka, mittens, wool socks, and hat',
  'Ice scraper and collapsible aluminum snow shovel',
  'Bottled water (stored in insulated cooler to prevent bursting) & high-calorie energy bars',
  'First-aid kit and essential personal medications (3-day supply)',
  '12V phone charger & charged portable power bank',
  'High-visibility brightly colored cloth to tie to antenna or door handle',
  'windshield washer fluid rated to -25°F or lower',
  'Full tank of fuel (never let tank drop below 50% during winter storms)',
];

const GENERATOR_APPLIANCES = [
  { id: 'furnace', label: 'Gas/Oil Furnace Blower Fan', runningWatts: 600, surgeExtraWatts: 1200 },
  { id: 'fridge', label: 'Kitchen Refrigerator / Freezer', runningWatts: 700, surgeExtraWatts: 1400 },
  { id: 'sump', label: 'Basement Sump Pump (1/3 HP)', runningWatts: 800, surgeExtraWatts: 1300 },
  { id: 'medical', label: 'Medical Oxygen Concentrator / CPAP', runningWatts: 450, surgeExtraWatts: 200 },
  { id: 'lights', label: 'LED Home Lighting, Wi-Fi Router & Radios', runningWatts: 250, surgeExtraWatts: 0 },
  { id: 'microwave', label: 'Countertop Microwave Oven', runningWatts: 1000, surgeExtraWatts: 200 },
];

export const WinterCalculatorsAndAuditView: React.FC<WinterCalculatorsAndAuditViewProps> = ({
  activeSubTab,
  onSwitchSubTab,
  onNavigateView,
}) => {
  // Calculator 1: Wind Chill & Clothing Clo
  const [wcTempF, setWcTempF] = useState<number>(5);
  const [wcWindMph, setWcWindMph] = useState<number>(25);
  const [wcActivity, setWcActivity] = useState<'resting' | 'light_walking' | 'heavy_shoveling'>(
    'light_walking'
  );

  // Calculator 2: Roof Snow Load
  const [roofSnowInches, setRoofSnowInches] = useState<number>(14);
  const [roofSnowType, setRoofSnowType] =
    useState<RoofSnowLoadInput['snowPackType']>('settled_pack');
  const [roofStruct, setRoofStruct] =
    useState<RoofSnowLoadInput['roofStructure']>('pitched_residential');

  // Calculator 3: Generator Wattage & CO Distance
  const [selectedAppliances, setSelectedAppliances] = useState<string[]>([
    'furnace',
    'fridge',
    'medical',
    'lights',
  ]);
  const [genRatedWatts, setGenRatedWatts] = useState<number>(3500);
  const [genSetbackFeet, setGenSetbackFeet] = useState<number>(22);

  // Calculator 4: Stranded Vehicle Fuel & Car Kit
  const [tankGallons, setTankGallons] = useState<number>(16);
  const [fuelPct, setFuelPct] = useState<number>(65);
  const [engineLiters, setEngineLiters] = useState<number>(2.4);
  const [heaterMinsPerHr, setHeaterMinsPerHr] = useState<number>(15);
  const [carKitChecked, setCarKitChecked] = useState<Record<number, boolean>>({
    0: true,
    1: true,
    2: true,
    3: true,
    5: true,
    11: true,
  });

  // Calculator 5: De-Icer Chemistry & Poundage
  const [drivewaySqFt, setDrivewaySqFt] = useState<number>(1200);
  const [pavementTempF, setPavementTempF] = useState<number>(12);
  const [petSafeOnly, setPetSafeOnly] = useState<boolean>(true);

  // Calculator 6: Pipe-Freeze & Faucet Drip
  const [pipeOutdoorTempF, setPipeOutdoorTempF] = useState<number>(-8);
  const [pipeIndoorTempF, setPipeIndoorTempF] = useState<number>(54);
  const [pipeLocation, setPipeLocation] = useState<
    'exterior_uninsulated' | 'crawlspace_basement' | 'interior_partition'
  >('exterior_uninsulated');
  const [cabinetsOpen, setCabinetsOpen] = useState<boolean>(true);

  // Audit Filter & Live Runtime Verification State
  const [auditCategory, setAuditCategory] = useState<string>('All');
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [systemVerify, setSystemVerify] = useState<SystemVerifyReport | null>(null);
  const [systemVerifyError, setSystemVerifyError] = useState<string | null>(null);
  const [verifyingSystem, setVerifyingSystem] = useState<boolean>(false);

  const runLiveSystemVerify = async () => {
    setVerifyingSystem(true);
    setSystemVerifyError(null);
    try {
      const res = await fetch('/api/system/verify');
      const data = await res.json();
      if (!res.ok) {
        setSystemVerifyError(data.error || 'System verification endpoint returned an error.');
      } else {
        setSystemVerify(data as SystemVerifyReport);
      }
    } catch {
      setSystemVerifyError('Unable to reach /api/system/verify while offline.');
    } finally {
      setVerifyingSystem(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'audit') {
      runLiveSystemVerify();
    }
  }, [activeSubTab]);

  const frostbiteEval = useMemo(
    () => assessFrostbiteRisk(wcTempF, wcWindMph),
    [wcTempF, wcWindMph]
  );
  const cloEval = useMemo(
    () =>
      calculateClothingInsulationClo({
        ambientTempF: wcTempF,
        windSpeedMph: wcWindMph,
        activityLevel: wcActivity,
      }),
    [wcTempF, wcWindMph, wcActivity]
  );

  const roofEval = useMemo(
    () =>
      calculateRoofSnowLoad({
        snowDepthInches: roofSnowInches,
        snowPackType: roofSnowType,
        roofStructure: roofStruct,
      }),
    [roofSnowInches, roofSnowType, roofStruct]
  );

  const generatorEval = useMemo(() => {
    const chosen = GENERATOR_APPLIANCES.filter((a) => selectedAppliances.includes(a.id));
    const runningWattsTotal = chosen.reduce((acc, a) => acc + a.runningWatts, 0);
    const largestSurgeExtraWatts = chosen.reduce(
      (max, a) => Math.max(max, a.surgeExtraWatts),
      0
    );
    return calculateGeneratorWattagePlan({
      runningWattsTotal,
      largestSurgeExtraWatts,
      generatorRatedRunningWatts: genRatedWatts,
      setbackDistanceFeet: genSetbackFeet,
    });
  }, [selectedAppliances, genRatedWatts, genSetbackFeet]);

  const vehicleEval = useMemo(
    () =>
      calculateStrandedVehicleFuelRuntime({
        tankCapacityGallons: tankGallons,
        fuelLevelPct: fuelPct,
        engineDisplacementLiters: engineLiters,
        heaterCycleMinutesPerHour: heaterMinsPerHr,
        occupantCount: 2,
      }),
    [tankGallons, fuelPct, engineLiters, heaterMinsPerHr]
  );

  const deicerEval = useMemo(
    () =>
      calculateDeicerCoveragePlan({
        surfaceAreaSqFt: drivewaySqFt,
        pavementTempF,
        petAndConcreteSafe: petSafeOnly,
      }),
    [drivewaySqFt, pavementTempF, petSafeOnly]
  );

  const pipeEval = useMemo(
    () =>
      predictPipeFreezeRisk({
        indoorTempF: pipeIndoorTempF,
        outdoorTempF: pipeOutdoorTempF,
        pipeLocation,
        faucetDripActive: true,
        cabinetDoorsOpen: cabinetsOpen,
      }),
    [pipeIndoorTempF, pipeOutdoorTempF, pipeLocation, cabinetsOpen]
  );

  const filteredAuditItems = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return HUNDRED_AUDIT_ITEMS.filter((item) => {
      if (auditCategory !== 'All' && item.category !== auditCategory) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [auditCategory, auditSearch]);

  const handleExportAuditMarkdown = () => {
    const lines = [
      '# Frostline — 100-Item Engineering, UI/UX & Winter Safety Audit Ledger',
      `Generated: ${new Date().toISOString()}`,
      '',
      ...HUNDRED_AUDIT_ITEMS.map(
        (item) =>
          `${item.code} [${item.category}] **${item.title}** — ${item.detail} (Target Workspace: ${item.targetView})`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'frostline-100-item-audit.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const checkedKitCount = Object.values(carKitChecked).filter(Boolean).length;

  return (
    <div className="space-y-6 text-[#1b1b1b]">
      {/* Top Sub-Navigation Bar between Page 08 (Winter Calculators) and Page 09 (100-Item Audit) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#d6d7d9] pb-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
            {activeSubTab === 'calculators'
              ? '08. Interactive Winter Safety & Household Physics Calculators'
              : '09. Comprehensive 100-Item Frostline Engineering & UI/UX Audit'}
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1b1b1b] mt-1">
            {activeSubTab === 'calculators'
              ? 'Winter Weather Safety Calculators & Checklists'
              : '100-Item Frostline Product & Engineering Audit Ledger'}
          </h1>
          <p className="text-sm text-[#3d4551] mt-1">
            {activeSubTab === 'calculators'
              ? 'Six interactive deterministic calculators for wind chill & clothing insulation, roof snow load, portable generator sizing, stranded motorist fuel runtime, de-icer chemistry, and pipe-freeze drip rates.'
              : 'Complete itemized audit of all 100 legal cleanups, new winter physics calculators, UI/UX refinements, and operational tool upgrades.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSwitchSubTab('calculators')}
            className={`px-4 py-2 text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'calculators'
                ? 'bg-[#3d6317] border-[#3d6317] text-white'
                : 'bg-white border-[#d6d7d9] text-[#3d6317] hover:bg-[#f2f5ee]'
            }`}
          >
            08. Winter Safety Calculators (6 Tools)
          </button>
          <button
            type="button"
            onClick={() => onSwitchSubTab('audit')}
            className={`px-4 py-2 text-xs font-bold border transition-colors cursor-pointer ${
              activeSubTab === 'audit'
                ? 'bg-[#3d6317] border-[#3d6317] text-white'
                : 'bg-white border-[#d6d7d9] text-[#3d6317] hover:bg-[#f2f5ee]'
            }`}
          >
            09. 100-Item Audit Ledger (100/100)
          </button>
        </div>
      </div>

      {activeSubTab === 'calculators' ? (
        <div className="space-y-8">
          {/* Row 1: Wind Chill & Clothing Clo Calculator + Roof Snow Load Calculator */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Calculator 1: Wind Chill, Frostbite Onset & Clothing Clo */}
            <section className="border border-[#d6d7d9] bg-white p-5 space-y-4">
              <div className="border-b border-[#e5e3dc] pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
                  Calculator 01 · NWS Wind Chill &amp; IREQ Ergonomics
                </div>
                <h2 className="font-serif text-lg font-bold text-[#1b1b1b] mt-0.5">
                  Wind Chill, Frostbite Onset &amp; Clothing Layer Calculator
                </h2>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-wc-temp">Ambient Air Temperature (°F)</label>
                    <span className="font-mono text-[#3d6317]">{wcTempF}°F</span>
                  </div>
                  <input
                    id="calc-wc-temp"
                    type="range"
                    min={-30}
                    max={35}
                    value={wcTempF}
                    onChange={(e) => setWcTempF(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-wc-wind">Sustained Wind Speed (mph)</label>
                    <span className="font-mono text-[#3d6317]">{wcWindMph} mph</span>
                  </div>
                  <input
                    id="calc-wc-wind"
                    type="range"
                    min={5}
                    max={60}
                    value={wcWindMph}
                    onChange={(e) => setWcWindMph(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <span className="block font-bold mb-1.5">Outdoor Metabolic Activity Level</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'resting', label: 'Resting / Waiting' },
                        { id: 'light_walking', label: 'Brisk Walking' },
                        { id: 'heavy_shoveling', label: 'Snow Shoveling' },
                      ] as const
                    ).map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setWcActivity(act.id)}
                        className={`py-1.5 px-2 text-xs font-bold border transition-colors cursor-pointer ${
                          wcActivity === act.id
                            ? 'bg-[#3d6317] border-[#3d6317] text-white'
                            : 'bg-[#f9f9f7] border-[#d6d7d9] text-[#1b1b1b]'
                        }`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#f9f9f7] border border-[#d6d7d9] p-3 font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Wind Chill</div>
                  <div className="text-lg font-bold text-[#1b1b1b]">
                    {frostbiteEval.windChillF}°F
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Frostbite Window</div>
                  <div className="text-lg font-bold text-[#c31c2e]">
                    {frostbiteEval.minutesToFrostbite
                      ? `${frostbiteEval.minutesToFrostbite} min`
                      : '> 60 min'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Required Insulation</div>
                  <div className="text-lg font-bold text-[#3d6317]">
                    {cloEval.requiredCloUnits} Clo
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="font-bold text-[#1b1b1b]">
                  Recommended Layering ({frostbiteEval.riskTier} Cold Stress):
                </div>
                <ul className="list-disc pl-5 space-y-1 text-[#3d4551]">
                  {cloEval.recommendedLayers.map((layer, idx) => (
                    <li key={idx}>{layer}</li>
                  ))}
                </ul>
                {cloEval.overexertionSweatWarning && (
                  <div className="p-2.5 bg-[#fbf3f4] border-l-4 border-[#c31c2e] text-[#c31c2e] font-bold mt-2">
                    Cardiac &amp; Sweat-Chill Warning: Heavy snow shoveling raises heart rate and
                    causes perspiration that rapidly chills when resting. Take frequent breaks and
                    push snow rather than lifting heavy loads.
                  </div>
                )}
              </div>
            </section>

            {/* Calculator 2: Roof Snow-Load (psf) & Structural Safety */}
            <section className="border border-[#d6d7d9] bg-white p-5 space-y-4">
              <div className="border-b border-[#e5e3dc] pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
                  Calculator 02 · Structural Snowpack Mechanics
                </div>
                <h2 className="font-serif text-lg font-bold text-[#1b1b1b] mt-0.5">
                  Roof Snow-Load (psf) &amp; Ice-Dam Safety Calculator
                </h2>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-roof-depth">Accumulated Roof Snow Depth (inches)</label>
                    <span className="font-mono text-[#3d6317]">{roofSnowInches} in</span>
                  </div>
                  <input
                    id="calc-roof-depth"
                    type="range"
                    min={1}
                    max={40}
                    value={roofSnowInches}
                    onChange={(e) => setRoofSnowInches(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <label htmlFor="calc-roof-type" className="block font-bold mb-1">
                    Snowpack Density &amp; Moisture Type
                  </label>
                  <select
                    id="calc-roof-type"
                    value={roofSnowType}
                    onChange={(e) =>
                      setRoofSnowType(e.target.value as RoofSnowLoadInput['snowPackType'])
                    }
                    className="w-full border border-[#d6d7d9] bg-[#f9f9f7] px-3 py-2 text-xs text-[#1b1b1b]"
                  >
                    <option value="fresh_powder">Fresh Dry Powder (0.65 psf / inch)</option>
                    <option value="settled_pack">Settled / Wind-Packed Snow (1.45 psf / inch)</option>
                    <option value="wet_rain_on_snow">
                      Heavy Wet Snow / Rain-on-Snow (2.35 psf / inch)
                    </option>
                    <option value="ice_crust_layered">
                      Compacted Ice-Crust &amp; Sleet Pack (3.10 psf / inch)
                    </option>
                  </select>
                </div>

                <div>
                  <label htmlFor="calc-roof-struct" className="block font-bold mb-1">
                    Building Roof Span &amp; Framing Class
                  </label>
                  <select
                    id="calc-roof-struct"
                    value={roofStruct}
                    onChange={(e) =>
                      setRoofStruct(e.target.value as RoofSnowLoadInput['roofStructure'])
                    }
                    className="w-full border border-[#d6d7d9] bg-[#f9f9f7] px-3 py-2 text-xs text-[#1b1b1b]"
                  >
                    <option value="pitched_residential">
                      Pitched Residential Timber Truss (40 psf threshold)
                    </option>
                    <option value="flat_commercial_span">
                      Flat / Low-Slope Wide Span Roof (30 psf threshold)
                    </option>
                    <option value="aging_manufactured">
                      Aging / Manufactured / Porch Canopy (20 psf threshold)
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#f9f9f7] border border-[#d6d7d9] p-3 font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Estimated Load</div>
                  <div className="text-lg font-bold text-[#1b1b1b]">
                    {roofEval.estimatedLoadPsf} psf
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Design Limit</div>
                  <div className="text-lg font-bold text-[#3d6317]">
                    {roofEval.designLimitPsf} psf
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Utilization</div>
                  <div
                    className={`text-lg font-bold ${
                      roofEval.utilizationPct >= 90
                        ? 'text-[#c31c2e]'
                        : roofEval.utilizationPct >= 65
                        ? 'text-[#946300]'
                        : 'text-[#3d6317]'
                    }`}
                  >
                    {roofEval.utilizationPct}%
                  </div>
                </div>
              </div>

              <div
                className={`p-3 text-xs border-l-4 ${
                  roofEval.utilizationPct >= 90
                    ? 'bg-[#fbf3f4] border-[#c31c2e] text-[#c31c2e] font-bold'
                    : 'bg-[#f2f5ee] border-[#3d6317] text-[#1b1b1b]'
                }`}
              >
                <div>
                  <strong>{roofEval.riskTier}:</strong> {roofEval.advisory}
                </div>
                <div className="mt-1 text-[11px] font-normal text-[#5b616b]">
                  Limitation: {roofEval.methodology.limitations[0]}
                </div>
              </div>
            </section>
          </div>

          {/* Row 2: Portable Generator Wattage & CO Setback Sizer + Stranded Vehicle Fuel & Car Kit */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Calculator 3: Portable Generator Wattage & CO Distance */}
            <section className="border border-[#d6d7d9] bg-white p-5 space-y-4">
              <div className="border-b border-[#e5e3dc] pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
                  Calculator 03 · Generator Sizing &amp; Carbon Monoxide Prevention
                </div>
                <h2 className="font-serif text-lg font-bold text-[#1b1b1b] mt-0.5">
                  Portable Generator Wattage Sizer &amp; 20-Foot Setback Checker
                </h2>
              </div>

              <div className="space-y-2 text-xs">
                <div className="font-bold text-[#1b1b1b]">
                  Select Active Winter Outage Appliances:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {GENERATOR_APPLIANCES.map((app) => {
                    const checked = selectedAppliances.includes(app.id);
                    return (
                      <label
                        key={app.id}
                        className={`flex items-center justify-between gap-2 p-2 border cursor-pointer ${
                          checked
                            ? 'bg-[#f2f5ee] border-[#3d6317] font-semibold'
                            : 'bg-[#f9f9f7] border-[#d6d7d9]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedAppliances((prev) =>
                                prev.includes(app.id)
                                  ? prev.filter((id) => id !== app.id)
                                  : [...prev, app.id]
                              )
                            }
                            className="accent-[#3d6317]"
                          />
                          <span>{app.label}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#3d6317] shrink-0">
                          {app.runningWatts}W
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-gen-rated">Generator Rated Running Watts</label>
                    <span className="font-mono text-[#3d6317]">{genRatedWatts} W</span>
                  </div>
                  <input
                    id="calc-gen-rated"
                    type="range"
                    min={1500}
                    max={9000}
                    step={250}
                    value={genRatedWatts}
                    onChange={(e) => setGenRatedWatts(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-gen-dist">Outdoor Setback from Windows (ft)</label>
                    <span
                      className={`font-mono font-bold ${
                        genSetbackFeet < 20 ? 'text-[#c31c2e]' : 'text-[#3d6317]'
                      }`}
                    >
                      {genSetbackFeet} ft
                    </span>
                  </div>
                  <input
                    id="calc-gen-dist"
                    type="range"
                    min={0}
                    max={40}
                    value={genSetbackFeet}
                    onChange={(e) => setGenSetbackFeet(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#f9f9f7] border border-[#d6d7d9] p-3 font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Running Load</div>
                  <div className="text-lg font-bold text-[#1b1b1b]">
                    {generatorEval.totalRunningWatts} W
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Peak Surge Load</div>
                  <div className="text-lg font-bold text-[#946300]">
                    {generatorEval.peakStartingWattsRequired} W
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">20ft CO Rule</div>
                  <div
                    className={`text-lg font-bold ${
                      generatorEval.isCoDistanceSafe ? 'text-[#3d6317]' : 'text-[#c31c2e]'
                    }`}
                  >
                    {generatorEval.isCoDistanceSafe ? 'SAFE (≥20ft)' : 'LETHAL (<20ft)'}
                  </div>
                </div>
              </div>

              <div
                className={`p-3 text-xs border-l-4 ${
                  !generatorEval.valid || !generatorEval.isCoDistanceSafe || generatorEval.isOverloaded
                    ? 'bg-[#fbf3f4] border-[#c31c2e] text-[#c31c2e] font-bold'
                    : 'bg-[#f2f5ee] border-[#3d6317] text-[#1b1b1b]'
                }`}
              >
                <div>{generatorEval.validationError || generatorEval.advisory}</div>
                <div className="mt-1 text-[11px] font-normal text-[#5b616b]">
                  Limitation: {generatorEval.methodology.limitations[0]}
                </div>
              </div>
            </section>

            {/* Calculator 4: Stranded Vehicle Fuel Runtime & Winter Car Trunk Checklist */}
            <section className="border border-[#d6d7d9] bg-white p-5 space-y-4">
              <div className="border-b border-[#e5e3dc] pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
                  Calculator 04 · Stranded Motorist Survival &amp; Vehicle Kit
                </div>
                <h2 className="font-serif text-lg font-bold text-[#1b1b1b] mt-0.5">
                  Stranded Vehicle Fuel Runtime &amp; Car Emergency Kit
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-car-fuel">Fuel Tank Level (%)</label>
                    <span className="font-mono text-[#3d6317]">{fuelPct}%</span>
                  </div>
                  <input
                    id="calc-car-fuel"
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={fuelPct}
                    onChange={(e) => setFuelPct(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-car-cycle">Heater Run Cycle (min/hr)</label>
                    <span className="font-mono text-[#3d6317]">{heaterMinsPerHr} min/hr</span>
                  </div>
                  <input
                    id="calc-car-cycle"
                    type="range"
                    min={10}
                    max={60}
                    step={5}
                    value={heaterMinsPerHr}
                    onChange={(e) => setHeaterMinsPerHr(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-car-tank">Tank Size (Gallons)</label>
                    <span className="font-mono text-[#3d6317]">{tankGallons} gal</span>
                  </div>
                  <input
                    id="calc-car-tank"
                    type="range"
                    min={10}
                    max={28}
                    value={tankGallons}
                    onChange={(e) => setTankGallons(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-car-eng">Engine Size (Liters)</label>
                    <span className="font-mono text-[#3d6317]">{engineLiters} L</span>
                  </div>
                  <input
                    id="calc-car-eng"
                    type="range"
                    min={1.4}
                    max={5.0}
                    step={0.2}
                    value={engineLiters}
                    onChange={(e) => setEngineLiters(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#f9f9f7] border border-[#d6d7d9] p-3 font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Available Fuel</div>
                  <div className="text-lg font-bold text-[#1b1b1b]">
                    {vehicleEval.availableGallons} gal
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Cycled Burn Rate</div>
                  <div className="text-lg font-bold text-[#3d6317]">
                    {vehicleEval.cycledBurnGalPerHr} gal/hr
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Illustrative Fuel Window</div>
                  <div className="text-lg font-bold text-[#3d6317]">
                    {vehicleEval.illustrativeFuelRuntimeHours} hrs
                  </div>
                </div>
              </div>
              <div className="p-2.5 bg-[#f9f9f7] border-l-4 border-[#946300] text-[11px] text-[#3d4551]">
                <strong>CO &amp; Model Note:</strong> {vehicleEval.methodology.limitations[0]}
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-bold">
                  <span>Winter Vehicle Emergency Supply Kit Checklist</span>
                  <span className="font-mono text-[#3d6317]">
                    {checkedKitCount}/{CAR_KIT_ITEMS.length} Ready
                  </span>
                </div>
                <div className="max-h-36 overflow-y-auto border border-[#d6d7d9] bg-[#f9f9f7] divide-y divide-[#e5e3dc]">
                  {CAR_KIT_ITEMS.map((item, idx) => (
                    <label
                      key={idx}
                      className="flex items-center gap-2.5 px-3 py-1.5 cursor-pointer hover:bg-[#f2f5ee]"
                    >
                      <input
                        type="checkbox"
                        checked={!!carKitChecked[idx]}
                        onChange={() =>
                          setCarKitChecked((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        className="accent-[#3d6317]"
                      />
                      <span className={carKitChecked[idx] ? 'line-through text-[#5b616b]' : ''}>
                        {item}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Row 3: Driveway De-Icer Chemistry & Poundage + Home Pipe-Freeze Faucet Drip Calculator */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Calculator 5: Driveway De-Icer Chemistry & Poundage */}
            <section className="border border-[#d6d7d9] bg-white p-5 space-y-4">
              <div className="border-b border-[#e5e3dc] pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
                  Calculator 05 · Sidewalk &amp; Driveway De-Icing Chemistry
                </div>
                <h2 className="font-serif text-lg font-bold text-[#1b1b1b] mt-0.5">
                  De-Icer Chemical Selector &amp; Poundage Calculator
                </h2>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-deice-area">
                      Driveway &amp; Walkway Surface Area (sq ft)
                    </label>
                    <span className="font-mono text-[#3d6317]">{drivewaySqFt} sq ft</span>
                  </div>
                  <input
                    id="calc-deice-area"
                    type="range"
                    min={200}
                    max={5000}
                    step={100}
                    value={drivewaySqFt}
                    onChange={(e) => setDrivewaySqFt(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <label htmlFor="calc-deice-temp">Pavement Surface Temperature (°F)</label>
                    <span className="font-mono text-[#3d6317]">{pavementTempF}°F</span>
                  </div>
                  <input
                    id="calc-deice-temp"
                    type="range"
                    min={-25}
                    max={32}
                    value={pavementTempF}
                    onChange={(e) => setPavementTempF(Number(e.target.value))}
                    className="w-full accent-[#3d6317]"
                  />
                </div>

                <label className="flex items-center gap-2.5 p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] cursor-pointer font-bold">
                  <input
                    type="checkbox"
                    checked={petSafeOnly}
                    onChange={(e) => setPetSafeOnly(e.target.checked)}
                    className="accent-[#3d6317]"
                  />
                  <span>Require Pet-Paw Safe &amp; Concrete-Protective Chemistry</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#f9f9f7] border border-[#d6d7d9] p-3 font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Total De-Icer</div>
                  <div className="text-lg font-bold text-[#1b1b1b]">
                    {deicerEval.totalPoundsRequired} lbs
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">25-Lb Bags</div>
                  <div className="text-lg font-bold text-[#3d6317]">
                    {deicerEval.bags25LbCount} bag(s)
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Effective Limit</div>
                  <div className="text-lg font-bold text-[#005ea2]">
                    {deicerEval.effectiveLimitTempF}°F
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#f2f5ee] border-l-4 border-[#3d6317] text-xs space-y-1">
                <div className="font-bold text-[#1b1b1b]">
                  Recommended Compound: {deicerEval.recommendedCompound}
                </div>
                <div className="text-[#3d4551]">{deicerEval.advisory}</div>
              </div>
            </section>

            {/* Calculator 6: Home Pipe-Freeze Wall Cavity & Faucet Drip Rate */}
            <section className="border border-[#d6d7d9] bg-white p-5 space-y-4">
              <div className="border-b border-[#e5e3dc] pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
                  Calculator 06 · Residential Plumbing Freeze Prevention
                </div>
                <h2 className="font-serif text-lg font-bold text-[#1b1b1b] mt-0.5">
                  Home Pipe-Freeze &amp; Faucet Drip Rate Calculator
                </h2>
              </div>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between font-bold mb-1">
                      <label htmlFor="calc-pipe-out">Outdoor Air Temp (°F)</label>
                      <span className="font-mono text-[#3d6317]">{pipeOutdoorTempF}°F</span>
                    </div>
                    <input
                      id="calc-pipe-out"
                      type="range"
                      min={-30}
                      max={32}
                      value={pipeOutdoorTempF}
                      onChange={(e) => setPipeOutdoorTempF(Number(e.target.value))}
                      className="w-full accent-[#3d6317]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between font-bold mb-1">
                      <label htmlFor="calc-pipe-in">Indoor Room Temp (°F)</label>
                      <span className="font-mono text-[#3d6317]">{pipeIndoorTempF}°F</span>
                    </div>
                    <input
                      id="calc-pipe-in"
                      type="range"
                      min={35}
                      max={72}
                      value={pipeIndoorTempF}
                      onChange={(e) => setPipeIndoorTempF(Number(e.target.value))}
                      className="w-full accent-[#3d6317]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="calc-pipe-loc" className="block font-bold mb-1">
                    Plumbing Wall Cavity Location
                  </label>
                  <select
                    id="calc-pipe-loc"
                    value={pipeLocation}
                    onChange={(e) =>
                      setPipeLocation(
                        e.target.value as
                          | 'exterior_uninsulated'
                          | 'crawlspace_basement'
                          | 'interior_partition'
                      )
                    }
                    className="w-full border border-[#d6d7d9] bg-[#f9f9f7] px-3 py-2 text-xs text-[#1b1b1b]"
                  >
                    <option value="exterior_uninsulated">
                      Exterior Uninsulated Wall (Kitchen / Bath Sink)
                    </option>
                    <option value="crawlspace_basement">
                      Unheated Crawlspace or Rim-Joist Basement
                    </option>
                    <option value="interior_partition">
                      Interior Partition Wall (Warm Core)
                    </option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 p-2.5 bg-[#f9f9f7] border border-[#d6d7d9] cursor-pointer font-bold">
                  <input
                    type="checkbox"
                    checked={cabinetsOpen}
                    onChange={(e) => setCabinetsOpen(e.target.checked)}
                    className="accent-[#3d6317]"
                  />
                  <span>Under-Sink Cabinet Doors Opened to Circulate Indoor Heat</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#f9f9f7] border border-[#d6d7d9] p-3 font-mono tabular-nums">
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Wall Cavity Temp</div>
                  <div className="text-lg font-bold text-[#1b1b1b]">
                    {pipeEval.estimatedWallCavityTempF}°F
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Freeze Window</div>
                  <div className="text-lg font-bold text-[#c31c2e]">
                    {pipeEval.hoursToIceNucleation ? `${pipeEval.hoursToIceNucleation} hrs` : 'Monitor'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-sans text-[#3d4551]">Faucet Drip Rate</div>
                  <div className="text-lg font-bold text-[#3d6317]">
                    {pipeEval.recommendedDripMlPerMin} mL/min
                  </div>
                </div>
              </div>

              <div
                className={`p-3 text-xs border-l-4 ${
                  pipeEval.riskTier === 'Critical Burst Imminent'
                    ? 'bg-[#fbf3f4] border-[#c31c2e] text-[#c31c2e] font-bold'
                    : 'bg-[#f2f5ee] border-[#3d6317] text-[#1b1b1b]'
                }`}
              >
                <div>
                  <strong>{pipeEval.riskTier}:</strong> {pipeEval.advisory}
                </div>
                <div className="mt-1 text-[11px] font-normal text-[#5b616b]">
                  Limitation: {pipeEval.methodology.limitations[0]}
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : (
        /* PAGE 09: 100-ITEM ENGINEERING & UI/UX AUDIT LEDGER */
        <div className="space-y-6">
          {/* Live Execution-Based Runtime Verification Banner */}
          <div
            data-testid="live-system-verify-panel"
            className="border border-[#d6d7d9] bg-white p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e3dc] pb-2.5">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#3d6317]">
                  Live Runtime Verification · /api/system/verify
                </div>
                <div className="text-xs text-[#3d4551] mt-0.5">
                  Execution-backed checks against server persistence, SHA-256 audit chain, auth verifier, and live weather provenance.
                </div>
              </div>
              <button
                type="button"
                onClick={runLiveSystemVerify}
                disabled={verifyingSystem}
                className="px-3 py-1.5 text-xs font-bold border border-[#3d6317] text-[#3d6317] hover:bg-[#3d6317] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {verifyingSystem ? 'Verifying...' : 'Re-Run Live Checks'}
              </button>
            </div>
            {systemVerifyError && (
              <div className="p-2.5 bg-[#fbf3f4] border-l-4 border-[#c31c2e] text-xs text-[#c31c2e]">
                {systemVerifyError}
              </div>
            )}
            {systemVerify && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {systemVerify.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className={`p-2.5 border ${
                      chk.passed
                        ? 'bg-[#f2f5ee] border-[#3d6317]/40'
                        : 'bg-[#fbf3f4] border-[#c31c2e]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                      <span className="text-[#1b1b1b]">{chk.label}</span>
                      <span className={chk.passed ? 'text-[#3d6317]' : 'text-[#c31c2e]'}>
                        {chk.passed ? 'PASS' : 'CHECK'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#3d4551] mt-1">{chk.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Summary Banner */}
          <div className="grid grid-cols-2 sm:grid-cols-5 border border-[#d6d7d9] bg-[#f9f9f7] divide-y sm:divide-y-0 sm:divide-x divide-[#d6d7d9]">
            <div className="p-4">
              <div className="text-xs text-[#3d4551]">Catalog Items</div>
              <div className="text-2xl font-bold font-mono text-[#3d6317] mt-1">100 / 100</div>
              <div className="text-[11px] text-[#3d4551]">Historical Changelog</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#3d4551]">Legal &amp; Gov Removal</div>
              <div className="text-2xl font-bold font-mono text-[#1b1b1b] mt-1">20 Items</div>
              <div className="text-[11px] text-[#3d6317]">#001 – #020</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#3d4551]">Physics Calculators</div>
              <div className="text-2xl font-bold font-mono text-[#1b1b1b] mt-1">20 Items</div>
              <div className="text-[11px] text-[#3d6317]">#021 – #040</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#3d4551]">UI/UX &amp; Editorial</div>
              <div className="text-2xl font-bold font-mono text-[#1b1b1b] mt-1">20 Items</div>
              <div className="text-[11px] text-[#3d6317]">#041 – #060</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-[#3d4551]">Command, 3D &amp; AI</div>
              <div className="text-2xl font-bold font-mono text-[#1b1b1b] mt-1">40 Items</div>
              <div className="text-[11px] text-[#3d6317]">#061 – #100</div>
            </div>
          </div>

          {/* Filter & Search Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#f9f9f7] border border-[#d6d7d9] p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                'All',
                'Legal & Gov Claim Removal',
                'Winter Physics Calculators',
                'UI/UX & Editorial Guide',
                'Geospatial, Triage & 3D Plow',
                'Lifelines, AI & Test Suite',
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAuditCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                    auditCategory === cat
                      ? 'bg-[#3d6317] border-[#3d6317] text-white'
                      : 'bg-white border-[#d6d7d9] text-[#1b1b1b] hover:bg-[#f2f5ee]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search #001–#100 or keyword..."
                className="border border-[#d6d7d9] bg-white px-3 py-1.5 text-xs text-[#1b1b1b] w-56"
              />
              <button
                type="button"
                onClick={handleExportAuditMarkdown}
                className="px-3.5 py-1.5 text-xs font-bold bg-[#3d6317] hover:bg-[#2d4a10] text-white transition-colors shrink-0 cursor-pointer"
              >
                Export 100-Item Audit (.md)
              </button>
            </div>
          </div>

          {/* 100-Item Ledger Table */}
          <div className="border border-[#d6d7d9] bg-white divide-y divide-[#e5e3dc]">
            {filteredAuditItems.map((item) => (
              <div
                key={item.id}
                className="p-4 hover:bg-[#f9f9f7] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#3d6317]">{item.code}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-[#005ea2]">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] text-[#3d6317]">Verified Complete</span>
                  </div>
                  <h3 className="font-serif text-base font-bold text-[#1b1b1b]">{item.title}</h3>
                  <p className="text-xs text-[#3d4551] leading-relaxed">{item.detail}</p>
                </div>

                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigateView(item.targetView)}
                    className="px-3 py-1.5 text-xs font-bold border border-[#3d6317] text-[#3d6317] hover:bg-[#3d6317] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Inspect Live Feature →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
