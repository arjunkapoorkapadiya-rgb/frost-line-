import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="border border-[#3d6317] bg-[#3d6317] hover:bg-[#2d4a10] text-white px-2.5 py-1 text-[12px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="border border-[#3d6317] bg-white hover:bg-[#f2f5ee] text-[#3d6317] px-2.5 py-1 text-[12px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Frostline on iPhone or iPad"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden"
          >
            <div className="w-full max-w-sm bg-white border-2 border-[#3d6317] p-5 shadow-xl space-y-3 text-[#1b1b1b]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold font-serif text-[#1b1b1b]">
                  Install Frostline on iOS
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1 text-[#5b616b] hover:text-[#1b1b1b] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#3d4551] leading-relaxed">
                Install Frostline on your home screen so winter guides, all 6 physics calculators,
                and your 72-hour household checklist remain available even if cell service fails:
              </p>
              <ol className="text-xs text-[#1b1b1b] list-decimal pl-5 space-y-1.5">
                <li>
                  Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to launch Frostline offline anytime.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full bg-[#3d6317] hover:bg-[#2d4a10] text-white py-2 text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

interface OfflineIndicatorProps {
  simulatedOffline?: boolean;
  queuedCount?: number;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  simulatedOffline = false,
  queuedCount = 0,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && !simulatedOffline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 lg:bottom-4 left-4 z-50 flex items-center gap-2 border border-[#b50909] bg-[#9c1c1c] px-3.5 py-2 text-xs font-semibold text-white shadow-lg print:hidden"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>
        Offline Mode — Cached guides &amp; calculators active
        {queuedCount > 0 ? ` · ${queuedCount} report(s) queued` : ''}.
      </span>
    </div>
  );
};
