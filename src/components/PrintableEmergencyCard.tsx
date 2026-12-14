import React, { useEffect, useState } from 'react';
import { HeartPulse, Printer, ShieldAlert, X } from 'lucide-react';
import { PreparednessItem, PreparednessProfileInput } from '../utils/frostguardLogic';

const CARD_CONTACTS_STORAGE_KEY = 'frostline_emergency_card_contacts_v1';

interface EmergencyCardContacts {
  primaryContactName: string;
  primaryContactPhone: string;
  outOfAreaContact: string;
  utilityOutagePhone: string;
  medicalDeviceNotes: string;
  batteryHoursEstimate: string;
}

const DEFAULT_CONTACTS: EmergencyCardContacts = {
  primaryContactName: 'Household Emergency Contact',
  primaryContactPhone: '(612) 555-0194',
  outOfAreaContact: 'Out-of-Area Check-In: (507) 555-0142',
  utilityOutagePhone: 'Local Electric/Gas Outage: 1-800-895-1999',
  medicalDeviceNotes: 'Home Oxygen Concentrator / CPAP (backup battery staged)',
  batteryHoursEstimate: '6 hours',
};

interface PrintableEmergencyCardProps {
  open: boolean;
  onClose: () => void;
  profile: PreparednessProfileInput;
  planItems: PreparednessItem[];
  outdoorTempF: number;
  windChillF: number;
  indoorDropSummary: string;
}

export const PrintableEmergencyCard: React.FC<PrintableEmergencyCardProps> = ({
  open,
  onClose,
  profile,
  planItems,
  outdoorTempF,
  windChillF,
  indoorDropSummary,
}) => {
  const [contacts, setContacts] = useState<EmergencyCardContacts>(() => {
    try {
      const saved = localStorage.getItem(CARD_CONTACTS_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_CONTACTS, ...JSON.parse(saved) };
      }
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_CONTACTS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(CARD_CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
    } catch {
      // Ignore storage write errors
    }
  }, [contacts]);

  if (!open) return null;

  const remainingCritical = planItems.filter((item) => !item.completed).slice(0, 6);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Printable Household and Medical Lifeline Emergency Card"
      className="fixed inset-0 z-50 bg-black/55 overflow-y-auto p-3 sm:p-6 flex items-start justify-center print:static print:bg-white print:p-0 print:block"
    >
      <div className="w-full max-w-3xl bg-white border-2 border-[#3d6317] shadow-2xl print:border-0 print:shadow-none print:max-w-none">
        {/* Interactive Modal Action Bar (hidden on print) */}
        <div className="px-5 py-3.5 bg-[#f2f5ee] border-b border-[#d6d7d9] flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h2 className="text-base font-bold font-serif text-[#1b1b1b]">
              Printable Household &amp; Medical Lifeline Card
            </h2>
            <p className="text-xs text-[#3d4551]">
              Customize contacts below, then click Print / Save PDF to keep an ink-friendly fridge
              or wallet copy if phone batteries fail.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-4 py-2 bg-[#3d6317] hover:bg-[#2d4a10] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Print / Save PDF Card</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close printable emergency card"
              className="min-h-[40px] px-3 py-2 bg-white hover:bg-[#f0f0f0] border border-[#a9aeb1] text-xs font-semibold text-[#1b1b1b] inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Editable Contact Fields (hidden on print — rendered cleanly in card below) */}
        <div className="px-5 py-4 bg-[#f9f9f7] border-b border-[#d6d7d9] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs print:hidden">
          <div>
            <label htmlFor="cardPrimaryContact" className="block font-semibold text-[#1b1b1b] mb-1">
              Primary Emergency Contact
            </label>
            <input
              id="cardPrimaryContact"
              type="text"
              value={contacts.primaryContactName}
              onChange={(e) => setContacts({ ...contacts, primaryContactName: e.target.value })}
              className="w-full px-2.5 py-2 bg-white border border-[#a9aeb1] text-[#1b1b1b]"
            />
          </div>
          <div>
            <label htmlFor="cardPrimaryPhone" className="block font-semibold text-[#1b1b1b] mb-1">
              Primary Contact Phone
            </label>
            <input
              id="cardPrimaryPhone"
              type="text"
              value={contacts.primaryContactPhone}
              onChange={(e) => setContacts({ ...contacts, primaryContactPhone: e.target.value })}
              className="w-full px-2.5 py-2 bg-white border border-[#a9aeb1] font-mono text-[#1b1b1b]"
            />
          </div>
          <div>
            <label htmlFor="cardUtilityLine" className="block font-semibold text-[#1b1b1b] mb-1">
              Utility Outage &amp; Gas Leak Line
            </label>
            <input
              id="cardUtilityLine"
              type="text"
              value={contacts.utilityOutagePhone}
              onChange={(e) => setContacts({ ...contacts, utilityOutagePhone: e.target.value })}
              className="w-full px-2.5 py-2 bg-white border border-[#a9aeb1] text-[#1b1b1b]"
            />
          </div>
          <div>
            <label htmlFor="cardMedicalDevice" className="block font-semibold text-[#1b1b1b] mb-1">
              Medical Power Device &amp; Battery Note
            </label>
            <input
              id="cardMedicalDevice"
              type="text"
              value={contacts.medicalDeviceNotes}
              onChange={(e) => setContacts({ ...contacts, medicalDeviceNotes: e.target.value })}
              className="w-full px-2.5 py-2 bg-white border border-[#a9aeb1] text-[#1b1b1b]"
            />
          </div>
        </div>

        {/* PRINT-READY 1-PAGE EMERGENCY CARD */}
        <article
          id="frostline-printable-card"
          className="p-6 space-y-4 text-[#1b1b1b] bg-white print:p-2"
        >
          <div className="border-b-2 border-[#3d6317] pb-3 flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#3d6317]">
                FROSTLINE 72-HOUR HOUSEHOLD &amp; MEDICAL LIFELINE CARD
              </div>
              <h3 className="text-xl font-bold font-serif text-[#1b1b1b] mt-0.5">
                Winter Emergency Action Sheet — {profile.generalLocation}
              </h3>
            </div>
            <div className="text-right font-mono text-[11px] text-[#3d4551] shrink-0">
              <div>EMERGENCY: 911</div>
              <div>INFO / SHELTERS: 211</div>
              <div>ROADWAYS: 511</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="border border-[#1b1b1b] p-3 space-y-1">
              <div className="font-mono text-[10px] font-bold uppercase text-[#3d6317]">
                Household Profile
              </div>
              <div>
                <strong>Members:</strong> {profile.householdSize} person(s)
              </div>
              <div>
                <strong>Heating:</strong> {profile.primaryHeating}
              </div>
              <div>
                <strong>Transit:</strong> {profile.transportationNeed}
              </div>
              <div>
                <strong>Flags:</strong>{' '}
                {[
                  profile.hasOlderAdults ? 'Older Adults (65+)' : null,
                  profile.hasChildren ? 'Children' : null,
                  profile.accessibilityNeeds ? 'Medical Power Priority' : null,
                ]
                  .filter(Boolean)
                  .join(', ') || 'Standard'}
              </div>
            </div>

            <div className="border border-[#1b1b1b] p-3 space-y-1">
              <div className="font-mono text-[10px] font-bold uppercase text-[#3d6317]">
                72-Hour Minimum Reserves
              </div>
              <div className="font-mono font-bold text-sm">
                {profile.householdSize * 3} Gallons Drinking Water
              </div>
              <div className="font-mono font-bold text-sm">
                {profile.householdSize * 6000} kcal Non-Perishable Food
              </div>
              <div className="text-[11px] text-[#3d4551]">
                Simulated Exposure: {outdoorTempF}°F air / {windChillF}°F wind chill (
                {indoorDropSummary})
              </div>
            </div>

            <div className="border border-[#1b1b1b] p-3 space-y-1">
              <div className="font-mono text-[10px] font-bold uppercase text-[#3d6317]">
                Emergency Contacts
              </div>
              <div>
                <strong>Primary:</strong> {contacts.primaryContactName} (
                {contacts.primaryContactPhone})
              </div>
              <div>{contacts.outOfAreaContact}</div>
              <div>{contacts.utilityOutagePhone}</div>
            </div>
          </div>

          {/* Medical Lifeline & Warming Hub Block */}
          <div className="border-2 border-[#3d6317] bg-[#f9f9f7] p-3.5 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-[#3d6317]">
              <HeartPulse className="w-4 h-4" aria-hidden="true" />
              <span>Medical Power Lifeline &amp; Nearest Microgrid Warming Hubs</span>
            </div>
            <p>
              <strong>Medical / Mobility Note:</strong> {contacts.medicalDeviceNotes} (Est. Backup:{' '}
              {contacts.batteryHoursEstimate})
            </p>
            <p>
              <strong>Backup Warming &amp; Oxygen-Charging Hubs:</strong> North Commons Microgrid
              Center (FG-RES-01, ADA + Backup Generator) · Central Library Warming Hub (FG-RES-02,
              Multilingual Intake).
            </p>
          </div>

          {/* Non-Negotiable Carbon Monoxide & Cold Safety Box */}
          <div className="border-l-4 border-[#9c1c1c] bg-[#fff5f5] p-3 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-[#9c1c1c]">
              <ShieldAlert className="w-4 h-4" aria-hidden="true" />
              <span>CRITICAL CARBON MONOXIDE &amp; GENERATOR RULES</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5">
              <li>
                Operate portable generators <strong>outdoors at least 20 feet</strong> from all
                windows, doors, vents, and attached garages.
              </li>
              <li>
                Never heat indoors with gas ovens, stovetops, charcoal grills, or unvented camp
                heaters.
              </li>
              <li>
                Seal one interior room with blankets over windows if power fails; drip faucets on
                exterior walls below 20°F.
              </li>
            </ul>
          </div>

          {/* Top Remaining Checklist Items */}
          <div className="space-y-1.5 text-xs">
            <div className="font-mono text-[11px] font-bold uppercase text-[#3d6317]">
              Priority Readiness Actions ({planItems.filter((i) => i.completed).length}/
              {planItems.length} Checked)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(remainingCritical.length > 0 ? remainingCritical : planItems.slice(0, 6)).map(
                (item) => (
                  <div
                    key={item.id}
                    className="border border-[#d6d7d9] p-2 flex items-start gap-2"
                  >
                    <span
                      className="font-mono font-bold text-[#3d6317] whitespace-nowrap shrink-0"
                      aria-hidden="true"
                    >
                      {item.completed ? '[X]' : '[ ]'}
                    </span>
                    <div>
                      <div className="font-semibold text-[#1b1b1b]">{item.title}</div>
                      <div className="text-[11px] text-[#3d4551]">{item.category}</div>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
};
