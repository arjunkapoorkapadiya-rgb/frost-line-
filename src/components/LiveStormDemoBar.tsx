import React from 'react';
import { CheckCircle2, Pause, Play, RotateCcw, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  formatDemoTimer,
  getNextPendingDemoStep,
  isDemoComplete,
  LIVE_STORM_DEMO_STEPS,
  LiveStormDemoState,
} from '../utils/liveStormDemo';

interface LiveStormDemoBarProps {
  state: LiveStormDemoState;
  onRunNextStep: () => void;
  onToggleAutoPlay: () => void;
  onRestart: () => void;
  onExit: () => void;
  onOpenAudit: () => void;
  onOpenCalculators: () => void;
}

export const LiveStormDemoBar: React.FC<LiveStormDemoBarProps> = ({
  state,
  onRunNextStep,
  onToggleAutoPlay,
  onRestart,
  onExit,
  onOpenAudit,
  onOpenCalculators,
}) => {
  if (!state.active) return null;

  const complete = isDemoComplete(state);
  const nextStep = getNextPendingDemoStep(state);
  const activeStep = nextStep || LIVE_STORM_DEMO_STEPS[LIVE_STORM_DEMO_STEPS.length - 1];

  return (
    <section
      aria-label="60-Second Guided Live Storm Demo"
      className="bg-[#f2f5ee] border-b-2 border-[#3d6317] text-[#1b1b1b] print:hidden"
    >
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-2.5">
            <span className="inline-flex items-center gap-1.5 bg-[#3d6317] text-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>60-Second Live Storm Demo</span>
            </span>
            <span className="font-mono text-xs font-bold text-[#3d6317]">
              {formatDemoTimer(state.elapsedSeconds)} / 01:00
            </span>
            <span className="text-xs text-[#3d4551] font-medium">
              {complete
                ? 'All 4 live emergency stages verified'
                : `Step ${activeStep.index + 1} of ${LIVE_STORM_DEMO_STEPS.length} · ${activeStep.timeWindow} (${activeStep.role} Role)`}
            </span>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            {!complete && (
              <>
                <button
                  type="button"
                  disabled={state.runningAction}
                  onClick={onRunNextStep}
                  className="min-h-[36px] px-3.5 py-1.5 bg-[#3d6317] hover:bg-[#2d4a10] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {state.runningAction
                      ? 'Executing Live Step...'
                      : `Step ${activeStep.index + 1}: ${activeStep.actionLabel}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onToggleAutoPlay}
                  className={`min-h-[36px] px-3 py-1.5 border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    state.autoPlay
                      ? 'bg-[#1b1b1b] text-white border-[#1b1b1b]'
                      : 'bg-white text-[#3d6317] border-[#3d6317] hover:bg-[#e8f0de]'
                  }`}
                >
                  {state.autoPlay ? (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pause Auto-Play</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Auto-Play (60s)</span>
                    </>
                  )}
                </button>
              </>
            )}

            {complete && (
              <>
                <button
                  type="button"
                  onClick={onOpenAudit}
                  className="min-h-[36px] px-3 py-1.5 bg-[#3d6317] hover:bg-[#2d4a10] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Inspect 100-Item Audit</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenCalculators}
                  className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-[#e8f0de] text-[#3d6317] border border-[#3d6317] text-xs font-bold cursor-pointer"
                >
                  Open 6 Physics Calculators
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onRestart}
              aria-label="Restart Live Storm Demo"
              className="min-h-[36px] px-2.5 py-1.5 bg-white hover:bg-[#e8f0de] text-[#3d4551] border border-[#a9aeb1] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Restart</span>
            </button>
            <button
              type="button"
              onClick={onExit}
              aria-label="Exit Live Storm Demo"
              className="min-h-[36px] px-2.5 py-1.5 bg-white hover:bg-[#fee2e2] text-[#3d4551] hover:text-[#9c1c1c] border border-[#a9aeb1] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>

        {/* 4-Step Interactive Progress Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {LIVE_STORM_DEMO_STEPS.map((step) => {
            const done = state.completedStepIds.includes(step.id);
            const isCurrent = !complete && activeStep.id === step.id;
            return (
              <div
                key={step.id}
                className={`px-3 py-2 border text-xs transition-colors ${
                  done
                    ? 'bg-white border-[#3d6317] text-[#1b1b1b]'
                    : isCurrent
                    ? 'bg-white border-2 border-[#3d6317] shadow-sm text-[#1b1b1b]'
                    : 'bg-[#f9f9f7] border-[#dcdcdc] text-[#5b616b]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className={done || isCurrent ? 'font-bold text-[#3d6317]' : ''}>
                    0{step.index + 1} · {step.timeWindow} · {step.role}
                  </span>
                  {done && (
                    <CheckCircle2
                      className="w-3.5 h-3.5 text-[#3d6317] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="font-semibold mt-0.5 leading-snug">{step.title}</div>
              </div>
            );
          })}
        </div>

        {/* Live Action Narration */}
        <div className="text-xs text-[#1b1b1b] bg-white border border-[#d6d7d9] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <p className="leading-relaxed">
            <strong className="text-[#3d6317]">
              {complete ? 'Scenario Complete:' : `Up Next (${activeStep.role}):`}
            </strong>{' '}
            {complete
              ? `End-to-end winter emergency workflow executed live (${
                  state.createdIncidentId || 'FG-INC'
                } intake → Responder verification & squad dispatch → 511 plow brine sweep → Multilingual warming shelter broadcast).`
              : activeStep.summary}
          </p>
          {state.lastOutcome && (
            <span className="font-mono text-[11px] text-[#3d6317] font-semibold">
              Last Verified: {state.lastOutcome}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
