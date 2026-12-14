import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Lock,
  Sparkles,
  ArrowRight,
  Printer,
  ChevronRight,
  Info,
  Check
} from 'lucide-react';
import { ProductionOrder, ProcessStageId, UserAccount, StageStatus } from '../types';
import { FINISHING_STAGES, PRINTING_STAGES } from '../data/initialData';
import { storageService } from '../services/storageService';

interface FinishingProcessChecklistProps {
  order: ProductionOrder;
  currentUser?: UserAccount | null;
  onToggleCheck: (orderId: string, stageId: ProcessStageId) => void;
  onOpenStageModal?: (order: ProductionOrder, stageId: ProcessStageId) => void;
  compact?: boolean;
}

export const FinishingProcessChecklist: React.FC<FinishingProcessChecklistProps> = ({
  order,
  currentUser,
  onToggleCheck,
  onOpenStageModal,
  compact = false
}) => {
  const [warningTooltip, setWarningTooltip] = useState<{ stageId: string; message: string } | null>(null);

  // Check if printing is completed
  const printingStage = order.stages.find((s) => s.id === 'printing');
  const isPrintingCompleted = printingStage?.status === 'completed';

  // Only finishing stages in process sequence
  const finishingStagesList = FINISHING_STAGES;

  // Stats on finishing
  const requiredFinishing = finishingStagesList.filter((def) => {
    const stageData = order.stages.find((s) => s.id === def.id);
    return stageData?.required !== false;
  });

  const completedFinishing = requiredFinishing.filter((def) => {
    const stageData = order.stages.find((s) => s.id === def.id);
    return stageData?.status === 'completed';
  });

  const progressPct = requiredFinishing.length > 0
    ? Math.round((completedFinishing.length / requiredFinishing.length) * 100)
    : 100;

  const handleCheckClick = (e: React.MouseEvent, stageId: ProcessStageId) => {
    e.stopPropagation();
    setWarningTooltip(null);

    const stageData = order.stages.find((s) => s.id === stageId);
    if (stageData?.required === false) return;

    // Check eligibility
    const validation = storageService.validateStageCheckEligibility(order, stageId);

    if (stageData?.status !== 'completed' && !validation.canCheck) {
      setWarningTooltip({
        stageId,
        message: validation.reason || 'Debes completar el proceso anterior primero según el orden de proceso.'
      });
      setTimeout(() => setWarningTooltip(null), 4000);
      return;
    }

    onToggleCheck(order.id, stageId);
  };

  return (
    <div className={`space-y-3 ${compact ? 'text-xs' : 'text-sm'}`}>
      {/* Header with Title and Progress */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-cyan-400 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-800/60">
              Ruta de Acabados
            </span>
            <span className="text-[11px] font-semibold text-slate-300">
              Control Secuencial por Orden de Proceso
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Los acabados se marcan con check siguiendo estrictamente la secuencia técnica de post-prensa.
          </p>
        </div>

        {/* Counter and Progress Bar */}
        <div className="flex items-center space-x-2.5 self-start sm:self-auto">
          <div className="text-right">
            <span className="text-[11px] font-mono font-bold text-white block">
              {completedFinishing.length} de {requiredFinishing.length} acabados
            </span>
            <span className="text-[10px] text-cyan-400 font-mono">
              {progressPct}% completado
            </span>
          </div>
          <div className="w-16 bg-slate-800 rounded-full h-2 overflow-hidden border border-slate-700">
            <div
              className="bg-gradient-to-r from-cyan-500 to-emerald-400 h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Warning banner if printing is still pending */}
      {!isPrintingCompleted && (
        <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-800/80 text-amber-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Clock className="w-4 h-4 text-amber-400 shrink-0 animate-spin" />
            <span>
              <strong>Esperando Impresión:</strong> El tiraje en prensa debe finalizar antes de poder completar los acabados en planta.
            </span>
          </div>
          <span className="text-[10px] font-mono bg-amber-900/60 px-2 py-0.5 rounded text-amber-300 border border-amber-700/60 shrink-0">
            Prensa en Cola
          </span>
        </div>
      )}

      {/* Global Tooltip Alert */}
      {warningTooltip && (
        <div className="p-2.5 rounded-xl bg-rose-950 border border-rose-600 text-rose-200 text-xs flex items-center justify-between gap-2 animate-in fade-in duration-200">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{warningTooltip.message}</span>
          </div>
          <button
            onClick={() => setWarningTooltip(null)}
            className="text-rose-400 hover:text-white text-xs px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Sequential Process Checklist */}
      <div className="space-y-2">
        {finishingStagesList.map((stageDef, idx) => {
          const stageData = order.stages.find((s) => s.id === stageDef.id);
          const isNotRequired = stageData?.required === false;
          const isCompleted = stageData?.status === 'completed';
          const isInProgress = stageData?.status === 'in_progress';
          const isBlocked = stageData?.status === 'blocked';

          // Check sequential validation
          const validation = storageService.validateStageCheckEligibility(order, stageDef.id);
          const isEligibleNow = !isCompleted && !isNotRequired && validation.canCheck;
          const isLockedByPrior = !isCompleted && !isNotRequired && !validation.canCheck;

          return (
            <div
              key={stageDef.id}
              className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                isCompleted
                  ? 'bg-emerald-950/20 border-emerald-800/60 shadow-xs'
                  : isEligibleNow
                  ? 'bg-cyan-950/30 border-cyan-500/80 ring-1 ring-cyan-500/30 shadow-md'
                  : isNotRequired
                  ? 'bg-slate-950/40 border-slate-900 text-slate-500 opacity-60'
                  : isLockedByPrior
                  ? 'bg-slate-950/60 border-slate-800/70'
                  : 'bg-slate-900 border-slate-800'
              }`}
            >
              {/* Left: Step Number, Stage Name, Custom Finishing Spec */}
              <div className="flex items-start sm:items-center space-x-3 flex-1 min-w-0">
                {/* Step indicator */}
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                    isCompleted
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : isEligibleNow
                      ? 'bg-cyan-600 text-white ring-2 ring-cyan-400/50'
                      : isNotRequired
                      ? 'bg-slate-800 text-slate-500'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  #{idx + 1}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-bold text-xs sm:text-sm ${
                        isCompleted
                          ? 'text-emerald-300'
                          : isEligibleNow
                          ? 'text-white'
                          : isNotRequired
                          ? 'text-slate-500 line-through'
                          : 'text-slate-200'
                      }`}
                    >
                      {stageDef.name}
                    </span>

                    {/* Status pill */}
                    {isCompleted && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-950/90 border border-emerald-800 px-2 py-0.5 rounded flex items-center space-x-1">
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span>Completado</span>
                      </span>
                    )}

                    {isEligibleNow && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 bg-cyan-950 border border-cyan-700 px-2 py-0.5 rounded flex items-center space-x-1 animate-pulse">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                        <span>Listo para Check</span>
                      </span>
                    )}

                    {isNotRequired && (
                      <span className="text-[10px] font-medium text-slate-500 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded">
                        No aplica / Omitido
                      </span>
                    )}

                    {isLockedByPrior && (
                      <span className="text-[10px] text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded flex items-center space-x-1">
                        <Lock className="w-2.5 h-2.5 text-slate-500" />
                        <span>Espera paso previo</span>
                      </span>
                    )}
                  </div>

                  {/* Custom Job Finishing Spec */}
                  {stageData?.customFinishingDetail && !isNotRequired && (
                    <div className="mt-1 flex items-start space-x-1.5 text-xs">
                      <Sparkles className="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                      <span className="text-cyan-200 font-semibold leading-tight">
                        {stageData.customFinishingDetail}
                      </span>
                    </div>
                  )}

                  {/* Machine & Operator if available */}
                  {!isNotRequired && (stageData?.machine || stageData?.operatorName) && (
                    <div className="mt-0.5 text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2">
                      {stageData.machine && (
                        <span>
                          Máquina: <strong className="text-slate-300">{stageData.machine}</strong>
                        </span>
                      )}
                      {stageData.operatorName && (
                        <span>
                          · Operador: <strong className="text-cyan-300">{stageData.operatorName}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Sequential Interactive CHECK Control */}
              <div className="flex items-center space-x-2 self-end sm:self-center shrink-0">
                {isNotRequired ? (
                  <span className="text-[11px] text-slate-600 font-mono italic px-3 py-1.5 rounded-lg bg-slate-950/60 border border-slate-900">
                    — No requerido
                  </span>
                ) : isCompleted ? (
                  <button
                    onClick={(e) => handleCheckClick(e, stageDef.id)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-950 border border-emerald-600 text-emerald-300 hover:bg-emerald-900 hover:border-emerald-500 text-xs font-bold flex items-center space-x-1.5 transition-all shadow-sm"
                    title="Proceso completado. Haz clic para desmarcar si hubo un error."
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>✓ Check (Completado)</span>
                  </button>
                ) : isEligibleNow ? (
                  <button
                    onClick={(e) => handleCheckClick(e, stageDef.id)}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold flex items-center space-x-1.5 transition-all shadow-md shadow-cyan-900/40 ring-1 ring-cyan-400/50 hover:scale-102 active:scale-98"
                    title="Haz clic para marcar este acabado como completado según el orden de proceso"
                  >
                    <Check className="w-4 h-4 text-white" />
                    <span>✓ Marcar Check</span>
                  </button>
                ) : (
                  <button
                    onClick={(e) => handleCheckClick(e, stageDef.id)}
                    className="px-3 py-1.5 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-500 hover:text-slate-300 hover:border-slate-700 text-xs font-medium flex items-center space-x-1.5 transition-all cursor-not-allowed"
                    title={validation.reason || 'Orden de proceso: debes completar el paso anterior primero'}
                  >
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                    <span>Bloqueado</span>
                  </button>
                )}

                {/* Edit & Scrap button if stage modal is provided */}
                {onOpenStageModal && !isNotRequired && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenStageModal(order, stageDef.id);
                    }}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                    title="Ajustes técnicos de máquina y merma"
                  >
                    <span className="text-[10px] font-semibold text-cyan-400">Ajustes</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
