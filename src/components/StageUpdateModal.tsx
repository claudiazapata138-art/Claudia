import React, { useState, useEffect } from 'react';
import {
  X,
  Play,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Printer,
  FileText,
  Trash2,
  Layers,
  ArrowRight,
  Sparkles,
  Lock
} from 'lucide-react';
import { ProductionOrder, ProcessStageId, StageStatus, UserAccount } from '../types';
import { PRINTING_STAGES } from '../data/initialData';
import { storageService } from '../services/storageService';
import { getUserPermissions, canUserEditStage } from '../utils/permissions';
import { formatQuantity } from '../utils/numberUtils';

interface StageUpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: ProductionOrder | null;
  initialStageId?: ProcessStageId;
  currentUser?: UserAccount | null;
  onUpdateStage: (
    orderId: string,
    stageId: ProcessStageId,
    updates: {
      status: StageStatus;
      machine?: string;
      notes?: string;
      scrapQuantity?: number;
      producedQuantity?: number;
    }
  ) => void;
  onUpdateTimer?: (orderId: string, timerData: any) => void;
}

export const StageUpdateModal: React.FC<StageUpdateModalProps> = ({
  isOpen,
  onClose,
  order,
  initialStageId,
  currentUser,
  onUpdateStage,
  onUpdateTimer
}) => {
  const [selectedStageId, setSelectedStageId] = useState<ProcessStageId>('printing');
  const [status, setStatus] = useState<StageStatus>('in_progress');
  const [machine, setMachine] = useState('');
  const [notes, setNotes] = useState('');
  const [scrapQuantity, setScrapQuantity] = useState<number>(0);
  const [producedQuantity, setProducedQuantity] = useState<number>(0);
  const [sheetsInRun, setSheetsInRun] = useState<number>(0);

  const perms = getUserPermissions(currentUser);
  const canEditCurrentStage = perms.canUpdateStages && canUserEditStage(currentUser, selectedStageId);

  useEffect(() => {
    if (order) {
      const targetStageId = initialStageId || order.currentStageId || 'pre_press';
      setSelectedStageId(targetStageId);
      const stageData = order.stages.find((s) => s.id === targetStageId);
      const stageDef = PRINTING_STAGES.find((s) => s.id === targetStageId);
      setStatus(stageData?.status === 'pending' ? 'in_progress' : stageData?.status || 'in_progress');
      setMachine(stageData?.machine || stageDef?.defaultMachines[0] || '');
      setNotes(stageData?.notes || '');
      setScrapQuantity(stageData?.scrapQuantity || 0);
      setProducedQuantity(stageData?.producedQuantity || 0);
      setSheetsInRun(order.sheetsInRun || 0);
    }
  }, [order, initialStageId]);

  if (!isOpen || !order) return null;

  const currentStageDef = PRINTING_STAGES.find((s) => s.id === selectedStageId);
  const currentStageData = order.stages.find((s) => s.id === selectedStageId);

  const handleStageSelect = (stageId: ProcessStageId) => {
    setSelectedStageId(stageId);
    const stageData = order.stages.find((s) => s.id === stageId);
    const stageDef = PRINTING_STAGES.find((s) => s.id === stageId);
    setStatus(stageData?.status === 'pending' ? 'in_progress' : stageData?.status || 'in_progress');
    setMachine(stageData?.machine || stageDef?.defaultMachines[0] || '');
    setNotes(stageData?.notes || '');
    setScrapQuantity(stageData?.scrapQuantity || 0);
    setProducedQuantity(stageData?.producedQuantity || 0);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCurrentStage) {
      return;
    }
    if (sheetsInRun !== (order.sheetsInRun || 0)) {
      storageService.updateSheetsInRun(order.id, sheetsInRun, (currentUser || undefined) as any);
    }
    onUpdateStage(order.id, selectedStageId, {
      status,
      machine: machine.trim() || undefined,
      notes: notes.trim() || undefined,
      scrapQuantity: Number(scrapQuantity) || 0,
      producedQuantity: Number(producedQuantity) || 0
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-mono text-cyan-400 font-bold text-sm tracking-wide bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800/80">
                {order.id}
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-semibold text-slate-200">{order.client}</span>
            </div>
            <h3 className="text-base font-bold text-white mt-1 line-clamp-1">
              {order.jobName}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {/* Stage Navigator */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Selecciona el Proceso a Actualizar
            </label>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800">
              {PRINTING_STAGES.map((s, idx) => {
                const stageData = order.stages.find((st) => st.id === s.id);
                const isSelected = selectedStageId === s.id;
                const isCompleted = stageData?.status === 'completed';
                const isInProgress = stageData?.status === 'in_progress';
                const isBlocked = stageData?.status === 'blocked';
                const canEditThisStage = perms.canUpdateStages && canUserEditStage(currentUser, s.id);

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleStageSelect(s.id)}
                    className={`flex flex-col items-center justify-center p-2 rounded-lg text-[11px] font-medium transition-all text-center relative ${
                      isSelected
                        ? 'bg-cyan-600 text-white shadow-md'
                        : isCompleted
                        ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60 hover:bg-emerald-900/40'
                        : isInProgress
                        ? 'bg-amber-950/60 text-amber-300 border border-amber-800/60 hover:bg-amber-900/40 animate-pulse'
                        : isBlocked
                        ? 'bg-rose-950/60 text-rose-300 border border-rose-800/60'
                        : 'text-slate-400 hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full px-1">
                      <span className="font-mono text-[9px] opacity-75">{idx + 1}</span>
                      {!canEditThisStage && (
                        <span title="Solo lectura para tu usuario">
                          <Lock className="w-2.5 h-2.5 text-slate-400/80 shrink-0" />
                        </span>
                      )}
                    </div>
                    <span className="truncate w-full font-semibold">{s.shortName}</span>
                    {isCompleted && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-0.5" />
                    )}
                    {isInProgress && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Read-only restriction notice if user lacks permission for current stage */}
          {!canEditCurrentStage && (
            <div className="p-3 bg-amber-950/40 border border-amber-800/70 rounded-xl flex items-start space-x-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-amber-300">Modo Solo Lectura - Acceso Diferenciado:</span> Tu usuario (
                <strong>{currentUser?.fullName || 'Usuario'}</strong> -{' '}
                <span className="font-mono text-cyan-300">{currentUser?.roleTitle || currentUser?.role}</span>) no tiene permisos de edición asignados para la estación de{' '}
                <strong>{currentStageDef?.name}</strong>.
              </div>
            </div>
          )}

          {/* Custom Finishing Spec Banner if applicable for this stage */}
          {(() => {
            const isNotRequired = currentStageData?.required === false;
            const customDetail = currentStageData?.customFinishingDetail;

            if (isNotRequired) {
              return (
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400 flex items-center space-x-2">
                  <span className="font-semibold text-amber-400 uppercase text-[10px] tracking-wider">Nota:</span>
                  <span>Esta etapa fue configurada como <strong>no requerida</strong> para esta orden de producción.</span>
                </div>
              );
            }

            if (customDetail) {
              return (
                <div className="p-3.5 bg-gradient-to-r from-cyan-950/80 to-slate-900 border border-cyan-500/60 rounded-xl text-xs text-cyan-200">
                  <div className="flex items-center space-x-1.5 mb-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Especificación Personalizada de Acabado para este Trabajo</span>
                  </div>
                  <div className="text-sm font-bold text-white">
                    {customDetail}
                  </div>
                </div>
              );
            }

            return null;
          })()}



          {/* Status Selection */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Estado de la Etapa [{currentStageDef?.name}]
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label
                className={`flex items-center space-x-3 p-3 rounded-xl border transition-all ${
                  !canEditCurrentStage ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  status === 'in_progress'
                    ? 'bg-amber-950/50 border-amber-500 text-white ring-1 ring-amber-500'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:bg-slate-800/40'
                }`}
              >
                <input
                  type="radio"
                  name="stage_status"
                  value="in_progress"
                  disabled={!canEditCurrentStage}
                  checked={status === 'in_progress'}
                  onChange={() => canEditCurrentStage && setStatus('in_progress')}
                  className="sr-only"
                />
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <Play className="w-4 h-4 fill-amber-400 text-amber-400" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-200">En Producción</div>
                  <div className="text-[10px] text-slate-400">Máquina operando activamente</div>
                </div>
              </label>

              <label
                className={`flex items-center space-x-3 p-3 rounded-xl border transition-all ${
                  !canEditCurrentStage ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  status === 'completed'
                    ? 'bg-emerald-950/50 border-emerald-500 text-white ring-1 ring-emerald-500'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:bg-slate-800/40'
                }`}
              >
                <input
                  type="radio"
                  name="stage_status"
                  value="completed"
                  disabled={!canEditCurrentStage}
                  checked={status === 'completed'}
                  onChange={() => canEditCurrentStage && setStatus('completed')}
                  className="sr-only"
                />
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-200">Completada</div>
                  <div className="text-[10px] text-slate-400">Pasa al siguiente proceso</div>
                </div>
              </label>

              <label
                className={`flex items-center space-x-3 p-3 rounded-xl border transition-all ${
                  !canEditCurrentStage ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  status === 'blocked'
                    ? 'bg-rose-950/50 border-rose-500 text-white ring-1 ring-rose-500'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:bg-slate-800/40'
                }`}
              >
                <input
                  type="radio"
                  name="stage_status"
                  value="blocked"
                  disabled={!canEditCurrentStage}
                  checked={status === 'blocked'}
                  onChange={() => canEditCurrentStage && setStatus('blocked')}
                  className="sr-only"
                />
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-200">Pausada / Problema</div>
                  <div className="text-[10px] text-slate-400">Falta insumo, avería o espera</div>
                </div>
              </label>
            </div>
          </div>

          {/* Machine Assignment */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Máquina / Puesto de Trabajo
            </label>
            <input
              type="text"
              value={machine}
              disabled={!canEditCurrentStage}
              onChange={(e) => setMachine(e.target.value)}
              list="machines-list"
              placeholder="Ej. Guillotina, Komori offset, Plastificadora"
              className={`w-full px-3.5 py-2.5 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none ${
                canEditCurrentStage ? 'border-slate-800 focus:ring-2 focus:ring-cyan-500' : 'border-slate-900 opacity-60 cursor-not-allowed'
              }`}
            />
            <datalist id="machines-list">
              {storageService.getMachinesByStage(selectedStageId).map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="text-[10px] text-slate-500 self-center">Máquinas y Operarios:</span>
              {storageService.getMachines().filter((m) => m.stageId === selectedStageId && m.status !== 'offline').map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={!canEditCurrentStage}
                  onClick={() => setMachine(m.name)}
                  className={`text-[10px] px-2.5 py-1 rounded-lg border transition-colors flex items-center space-x-1.5 ${
                    !canEditCurrentStage
                      ? 'bg-slate-900 text-slate-500 border-slate-800 cursor-not-allowed'
                      : machine === m.name
                      ? 'bg-cyan-600 text-white border-cyan-500 shadow-sm'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  }`}
                >
                  <span className="font-semibold">{m.name}</span>
                  {m.defaultOperator && (
                    <span className="text-[9px] px-1 rounded bg-black/30 text-cyan-200">
                      ({m.defaultOperator})
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Production quantities & Scrap (Merma) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Casilla para colocar pliegos en tiraje */}
            <div className="sm:col-span-2 bg-slate-950 p-3.5 rounded-xl border border-cyan-800/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-cyan-300">
                    Pliegos en Tiraje
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Cantidad total de pliegos a imprimir para esta orden de producción
                  </span>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="number"
                    min="0"
                    disabled={!canEditCurrentStage}
                    value={sheetsInRun || ''}
                    onChange={(e) => setSheetsInRun(Math.max(0, parseInt(e.target.value) || 0))}
                    className={`w-32 px-3 py-1.5 bg-slate-900 border rounded-lg text-sm text-cyan-300 font-mono font-bold text-right focus:outline-none ${
                      canEditCurrentStage
                        ? 'border-cyan-600/80 focus:ring-2 focus:ring-cyan-500'
                        : 'border-slate-800 opacity-60 cursor-not-allowed'
                    }`}
                    placeholder="0"
                  />
                  <span className="text-xs text-slate-300 font-medium">pliegos</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Pliegos / Unidades Buenas Producidas
              </label>
              <input
                type="number"
                step="any"
                min="0"
                disabled={!canEditCurrentStage}
                value={producedQuantity}
                onChange={(e) => setProducedQuantity(Math.max(0, parseFloat(e.target.value) || 0))}
                className={`w-full px-3.5 py-2.5 bg-slate-950 border rounded-xl text-sm text-white font-mono focus:outline-none ${
                  canEditCurrentStage ? 'border-slate-800 focus:ring-2 focus:ring-cyan-500' : 'border-slate-900 opacity-60 cursor-not-allowed'
                }`}
                placeholder="Pliegos buenos producidos"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">
                Saldo en OP: {formatQuantity(order.quantity)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-rose-300 mb-1.5">
                Merma / Descarte en esta Estación
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  step="any"
                  min="0"
                  disabled={!canEditCurrentStage}
                  value={scrapQuantity}
                  onChange={(e) => setScrapQuantity(Math.max(0, parseFloat(e.target.value) || 0))}
                  className={`w-full px-3.5 py-2.5 bg-slate-950 border rounded-xl text-sm text-rose-400 font-mono focus:outline-none ${
                    canEditCurrentStage ? 'border-slate-800 focus:ring-2 focus:ring-rose-500' : 'border-slate-900 opacity-60 cursor-not-allowed'
                  }`}
                  placeholder="Pliegos dañados en puesta a punto"
                />
                <button
                  type="button"
                  disabled={!canEditCurrentStage}
                  onClick={() => setScrapQuantity((prev) => prev + 25)}
                  className={`px-2 py-2 rounded-lg shrink-0 font-mono text-xs ${
                    canEditCurrentStage ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                  }`}
                >
                  +25
                </button>
                <button
                  type="button"
                  disabled={!canEditCurrentStage}
                  onClick={() => setScrapQuantity((prev) => prev + 50)}
                  className={`px-2 py-2 rounded-lg shrink-0 font-mono text-xs ${
                    canEditCurrentStage ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                  }`}
                >
                  +50
                </button>
              </div>
              <span className="text-[10px] text-slate-500 mt-1 block">
                Total acumulado en la OP: {order.mermaTotal} pliegos
              </span>
            </div>
          </div>

          {/* Observations & Technical Notes */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Observaciones del Operador / Incidencias
            </label>
            <textarea
              rows={2}
              disabled={!canEditCurrentStage}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Arreglo rápido, viscosidad de tinta ajustada, secado normal, pliego cuadró en 2da pasada."
              className={`w-full px-3.5 py-2 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none ${
                canEditCurrentStage ? 'border-slate-800 focus:ring-2 focus:ring-cyan-500' : 'border-slate-900 opacity-60 cursor-not-allowed'
              }`}
            />
          </div>

          {/* Operator stamp */}
          <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center space-x-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
              <span>Registrando como:</span>
              <strong className="text-slate-200">{currentUser?.fullName || 'Operario de Producción'}</strong>
            </div>
            <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-wider">
              {currentUser?.roleTitle || currentUser?.role || 'operario'}
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-medium transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canEditCurrentStage}
              className={`px-5 py-2 rounded-xl text-sm font-semibold transition-all shadow-md flex items-center space-x-2 ${
                canEditCurrentStage
                  ? 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-cyan-900/30'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/60'
              }`}
            >
              {canEditCurrentStage ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Guardar y Notificar en Tiempo Real</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Solo Lectura (Sin Permiso de Guardado)</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
