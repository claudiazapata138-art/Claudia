import React, { useState, useEffect } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Layers,
  Sparkles,
  CheckCircle2,
  Check,
  X,
  SlidersHorizontal,
  Wrench,
  RotateCcw,
  Plus,
  Save,
  HelpCircle
} from 'lucide-react';
import { ProductionOrder, ProcessStageId, FinishingSpecItem, UserAccount } from '../types';
import { PRINTING_STAGES, FINISHING_STAGES, DEFAULT_FINISHING_PRESETS } from '../data/initialData';
import { storageService } from '../services/storageService';

// Standard technical specifications presets by finishing stage
const FINISHING_SPEC_OPTIONS: Record<string, string[]> = {
  laminating: [
    'Polipropileno Mate 28μ Térmico (1 cara)',
    'Plastificado Brillante 25μ Térmico',
    'Laminado Mate Soft-Touch (Tacto Terciopelo)',
    'BOPP Mate Antirayas',
    'Polipropileno Metalizado Oro / Plata',
    'Plastificado Mate 2 caras'
  ],
  uv_sectorizado: [
    'Barniz UV Sectorizado Brillante',
    'Barniz UV Sectorizado Texturado / Relieve',
    'Barniz UV con Brillo Selectivo y Reserva',
    'Barniz UV Drip-off (Mate + Brillo)',
    'Barniz UV Digital de Alto Relieve'
  ],
  repujado: [
    'Relieve Braille medicinal según norma técnica',
    'Repujado en alto relieve de logotipo',
    'Golpe seco bajo relieve en cartulina',
    'Timbrado con cuño de acero templado',
    'Repujado combinado con textura'
  ],
  mounting: [
    'Contraplacado sobre Microcorrugado Onda E',
    'Montaje sobre Cartulina Duplex 280g',
    'Contraplacado sobre Cartón Gris 1.5mm',
    'Montaje sobre Microcorrugado Onda B',
    'Contraplacado con cola vegetal de secado rápido'
  ],
  sheet_inspection: [
    'Control 100% repinte y densidad Pantone antes de troquel',
    'Revisión hoja por hoja de pliegos y cuadernillos',
    'Cámara estroboscópica y verificación de calce',
    'Control estricto de secado de barniz y tintas',
    'Revisión por muestreo técnico AQL 1.0'
  ],
  corte: [
    'Corte final limpio a escuadra en Guillotina',
    'Corte trilateral a formato final cerrado',
    'Refilado perimetral de pliegos impresos',
    'Corte de tiras y tacos individuales'
  ],
  troquelado: [
    'Troquel con matriz y hendidos para doblado',
    'Troquelado de estuche con fondo automático',
    'Medio corte troquel para autoadhesivo',
    'Troquel con matriz especial y descarte',
    'Troquel de ventana / uñero circular'
  ],
  quality: [
    'Inspección QC Delta E < 2.0 y legibilidad Braille',
    'Inspección de lomo, apertura a 180° y cuadre de tapas',
    'Prueba de adhesión y desprendimiento rápido en frío',
    'Control de pegado lateral, fondo automático y ventana',
    'Inspección final 100% de conteo y empaque'
  ],
  dispatch: [
    'Cajas rotuladas de 500 estuches con etiqueta de trazabilidad',
    'Termoencogido en paquetes de 20 unidades con film retráctil',
    'Bobinas selladas en conos de 3 pulgadas con film strech',
    'Cajas de 1,000 sobres institucionales con membrete',
    'Paquetes en papel Kraft reforzado con esquineros'
  ]
};

interface FinishingProcessAccordionProps {
  order: ProductionOrder;
  currentUser?: UserAccount | null;
  onOrderUpdated?: (updatedOrder: ProductionOrder) => void;
  defaultExpanded?: boolean;
  compact?: boolean;
  titlePrefix?: string;
}

export const FinishingProcessAccordion: React.FC<FinishingProcessAccordionProps> = ({
  order,
  currentUser,
  onOrderUpdated,
  defaultExpanded = false,
  compact = false,
  titlePrefix = 'Estación de Acabados'
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [finishingSpecs, setFinishingSpecs] = useState<Record<string, FinishingSpecItem>>({});
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  // Initialize or re-sync specs from order stages
  useEffect(() => {
    const specs: Record<string, FinishingSpecItem> = {};
    FINISHING_STAGES.forEach((stDef) => {
      const stage = order.stages.find((s) => s.id === stDef.id);
      const savedSpec = order.finishingSpecs?.[stDef.id];
      const defaultPreset = DEFAULT_FINISHING_PRESETS[order.productType]?.[stDef.id];

      const isReq = stage?.required !== undefined
        ? stage.required
        : savedSpec?.required !== undefined
        ? savedSpec.required
        : defaultPreset?.required ?? true;

      specs[stDef.id] = {
        required: isReq,
        type: stage?.customFinishingDetail || savedSpec?.type || defaultPreset?.type || 'Estándar',
        instructions: stage?.notes || savedSpec?.instructions || defaultPreset?.instructions || '',
        machine: stage?.machine || savedSpec?.machine || stDef.defaultMachines[0]
      };
    });
    setFinishingSpecs(specs);
    setIsDirty(false);
  }, [order]);

  // Count placed processes
  const placedProcesses = FINISHING_STAGES.filter((stDef) => {
    const s = finishingSpecs[stDef.id];
    return s ? s.required : true;
  });

  const placedCount = placedProcesses.length;
  const totalCount = FINISHING_STAGES.length;

  // Toggle placement of a specific process
  const handleToggleProcess = (stageId: ProcessStageId) => {
    setFinishingSpecs((prev) => {
      const current = prev[stageId] || { required: true, type: 'Estándar' };
      const nextRequired = !current.required;
      return {
        ...prev,
        [stageId]: {
          ...current,
          required: nextRequired
        }
      };
    });
    setIsDirty(true);
  };

  // Change spec type for a process
  const handleSpecTypeChange = (stageId: ProcessStageId, newType: string) => {
    setFinishingSpecs((prev) => ({
      ...prev,
      [stageId]: {
        ...(prev[stageId] || { required: true }),
        type: newType
      }
    }));
    setIsDirty(true);
  };

  // Change machine for a process
  const handleMachineChange = (stageId: ProcessStageId, newMachine: string) => {
    setFinishingSpecs((prev) => ({
      ...prev,
      [stageId]: {
        ...(prev[stageId] || { required: true }),
        machine: newMachine
      }
    }));
    setIsDirty(true);
  };

  // Change instructions for a process
  const handleInstructionsChange = (stageId: ProcessStageId, notes: string) => {
    setFinishingSpecs((prev) => ({
      ...prev,
      [stageId]: {
        ...(prev[stageId] || { required: true }),
        instructions: notes
      }
    }));
    setIsDirty(true);
  };

  // Apply quick preset to place processes
  const handleApplyPreset = (presetName: string) => {
    const preset = DEFAULT_FINISHING_PRESETS[presetName] || {};
    const updated: Record<string, FinishingSpecItem> = { ...finishingSpecs };

    FINISHING_STAGES.forEach((stDef) => {
      const p = preset[stDef.id];
      if (p) {
        updated[stDef.id] = {
          required: p.required,
          type: p.type,
          instructions: p.instructions,
          machine: updated[stDef.id]?.machine || stDef.defaultMachines[0]
        };
      } else {
        // Fallback: quality and dispatch always true
        const isEssential = stDef.id === 'quality' || stDef.id === 'dispatch';
        updated[stDef.id] = {
          required: isEssential,
          type: isEssential ? 'Estándar' : 'No Aplica',
          instructions: '',
          machine: updated[stDef.id]?.machine || stDef.defaultMachines[0]
        };
      }
    });

    setFinishingSpecs(updated);
    setIsDirty(true);
  };

  // Select all processes
  const handleSelectAll = () => {
    const updated: Record<string, FinishingSpecItem> = {};
    FINISHING_STAGES.forEach((stDef) => {
      const prev = finishingSpecs[stDef.id];
      updated[stDef.id] = {
        required: true,
        type: prev?.type && prev.type !== 'No Aplica' ? prev.type : 'Estándar',
        instructions: prev?.instructions || '',
        machine: prev?.machine || stDef.defaultMachines[0]
      };
    });
    setFinishingSpecs(updated);
    setIsDirty(true);
  };

  // Clear optional processes (leave only quality & dispatch)
  const handleClearOptional = () => {
    const updated: Record<string, FinishingSpecItem> = {};
    FINISHING_STAGES.forEach((stDef) => {
      const isEssential = stDef.id === 'quality' || stDef.id === 'dispatch';
      const prev = finishingSpecs[stDef.id];
      updated[stDef.id] = {
        required: isEssential,
        type: isEssential ? (prev?.type || 'Estándar') : 'No Aplica',
        instructions: isEssential ? (prev?.instructions || '') : '',
        machine: prev?.machine || stDef.defaultMachines[0]
      };
    });
    setFinishingSpecs(updated);
    setIsDirty(true);
  };

  // Save changes to storageService
  const handleSaveChanges = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const actingUser = currentUser || {
      id: 'u-op',
      username: 'operario',
      fullName: 'Operario de Acabados',
      role: 'operator'
    };

    const updatedOrder = storageService.updateOrderFinishingProcesses(
      order.id,
      finishingSpecs,
      actingUser as UserAccount
    );

    if (updatedOrder) {
      setIsDirty(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      if (onOrderUpdated) {
        onOrderUpdated(updatedOrder);
      }
    }
  };

  return (
    <div className="bg-slate-950/80 border border-slate-800 rounded-2xl overflow-hidden shadow-md transition-all">
      {/* ========================================================================= */}
      {/* ENCABEZADO PLEGABLE (COLLAPSIBLE HEADER)                                    */}
      {/* ========================================================================= */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="px-4 py-3 bg-slate-900/90 hover:bg-slate-900 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors select-none"
      >
        <div className="flex items-center space-x-3 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-xl bg-cyan-950 border border-cyan-700/60 flex items-center justify-center text-cyan-400 shrink-0 shadow-xs">
            <SlidersHorizontal className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Lista de Procesos de Acabado (Plegable)
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/80">
                {placedCount} de {totalCount} procesos colocados
              </span>
              {saveSuccess && (
                <span className="text-[10px] font-bold text-emerald-300 bg-emerald-950/90 border border-emerald-700 px-2 py-0.5 rounded flex items-center space-x-1 animate-in fade-in">
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>¡Procesos guardados!</span>
                </span>
              )}
            </div>

            {/* Quick inline summary of placed processes */}
            <div className="text-[11px] text-slate-400 truncate mt-0.5">
              {placedProcesses.length > 0 ? (
                <span>
                  Colocados:{' '}
                  <strong className="text-slate-300 font-semibold">
                    {placedProcesses.map((s) => s.shortName).join(' · ')}
                  </strong>
                </span>
              ) : (
                <span className="text-amber-400 italic">No hay procesos colocados en esta orden</span>
              )}
            </div>
          </div>
        </div>

        {/* Right side: quick save + collapse toggle button */}
        <div className="flex items-center space-x-2 self-end sm:self-center shrink-0" onClick={(e) => e.stopPropagation()}>
          {isDirty && (
            <button
              type="button"
              onClick={handleSaveChanges}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold flex items-center space-x-1.5 shadow-md shadow-cyan-900/30 transition-transform active:scale-95 animate-pulse"
              title="Guardar procesos colocados en la orden"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar Procesos</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors"
          >
            <span>{isExpanded ? 'Plegar Lista' : 'Desplegar Lista'}</span>
            {isExpanded ? <ChevronUp className="w-4 h-4 text-cyan-400" /> : <ChevronDown className="w-4 h-4 text-cyan-400" />}
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CUERPO PLEGABLE / DESPLEGABLE (COLLAPSIBLE BODY)                           */}
      {/* ========================================================================= */}
      {isExpanded && (
        <div className="p-4 bg-slate-950 border-t border-slate-800/80 space-y-4 animate-in fade-in slide-in-from-top-1 duration-200">
          {/* Action Bar: Todos / Desmarcar */}
          <div className="flex items-center justify-between text-xs pb-1">
            <span className="text-[11px] font-bold text-slate-400">
              Activa o desactiva individualmente los procesos para esta OP:
            </span>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="px-2.5 py-1 bg-cyan-950 hover:bg-cyan-900 text-cyan-300 rounded-lg text-xs font-semibold border border-cyan-800 transition-colors"
                title="Colocar todos los acabados"
              >
                ✓ Todos
              </button>
              <button
                type="button"
                onClick={handleClearOptional}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-rose-300 rounded-lg text-xs font-semibold border border-slate-700 transition-colors"
                title="Desmarcar acabados"
              >
                ✕ Desmarcar
              </button>
            </div>
          </div>

          {/* List of 8 Finishing Stages to Place/Configure */}
          <div className="space-y-2.5">
            {FINISHING_STAGES.map((stDef, idx) => {
              const spec = finishingSpecs[stDef.id] || { required: true, type: 'Estándar', instructions: '' };
              const isPlaced = spec.required;
              const options = FINISHING_SPEC_OPTIONS[stDef.id] || [];
              const orderStage = order.stages.find((s) => s.id === stDef.id);
              const isCompleted = orderStage?.status === 'completed';
              const isInProgress = orderStage?.status === 'in_progress';

              return (
                <div
                  key={stDef.id}
                  className={`p-3.5 rounded-xl border transition-all ${
                    isPlaced
                      ? 'bg-slate-900/90 border-cyan-900/80 shadow-xs'
                      : 'bg-slate-950/40 border-slate-900 opacity-60'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    {/* Left: Checkbox / Switch + Stage Name + Status */}
                    <div className="flex items-center space-x-3">
                      {/* Interactive toggle switch for PLACING this process */}
                      <button
                        type="button"
                        onClick={() => handleToggleProcess(stDef.id)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          isPlaced ? 'bg-cyan-600' : 'bg-slate-800'
                        }`}
                        title={isPlaced ? 'Clic para quitar este proceso de la orden' : 'Clic para colocar este proceso en la orden'}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                            isPlaced ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>

                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-xs font-bold text-slate-500">
                          #{idx + 1}
                        </span>
                        <span className={`text-sm font-bold ${isPlaced ? 'text-white' : 'text-slate-500 line-through'}`}>
                          {stDef.name}
                        </span>

                        {isPlaced ? (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-800/60">
                            Colocado
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500 bg-slate-900 px-2 py-0.5 rounded">
                            No Aplica
                          </span>
                        )}

                        {isCompleted && (
                          <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950/90 border border-emerald-800 px-2 py-0.5 rounded flex items-center space-x-1">
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span>Completado en planta</span>
                          </span>
                        )}

                        {isInProgress && (
                          <span className="text-[10px] font-bold text-amber-300 bg-amber-950/80 border border-amber-800 px-2 py-0.5 rounded">
                            En Proceso
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right: Technical Spec + Machine assignment (when placed) */}
                    {isPlaced && (
                      <div className="flex flex-wrap items-center gap-2 flex-1 md:justify-end">
                        {/* Preset spec quick selector */}
                        {options.length > 0 && (
                          <select
                            value={options.includes(spec.type || '') ? spec.type : 'custom'}
                            onChange={(e) => {
                              if (e.target.value !== 'custom') {
                                handleSpecTypeChange(stDef.id, e.target.value);
                              }
                            }}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-cyan-300 focus:outline-none focus:ring-1 focus:ring-cyan-500 max-w-[200px]"
                            title="Seleccionar especificación técnica sugerida de acabado"
                          >
                            <option value="custom">✏️ Personalizado...</option>
                            {options.map((opt, optIdx) => (
                              <option key={optIdx} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        )}

                        {/* Editable specification input */}
                        <input
                          type="text"
                          value={spec.type || ''}
                          onChange={(e) => handleSpecTypeChange(stDef.id, e.target.value)}
                          placeholder={`Especificación de ${stDef.shortName}...`}
                          className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 min-w-[220px] flex-1 max-w-sm"
                        />

                        {/* Machine selector */}
                        <select
                          value={spec.machine || stDef.defaultMachines[0]}
                          onChange={(e) => handleMachineChange(stDef.id, e.target.value)}
                          className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-300 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                          title="Máquina asignada para este proceso"
                        >
                          {stDef.defaultMachines.map((m, mIdx) => (
                            <option key={mIdx} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Optional notes/instructions row when placed */}
                  {isPlaced && (
                    <div className="mt-2.5 pt-2 border-t border-slate-800/60 flex items-center space-x-2 text-xs">
                      <span className="text-[10px] uppercase font-semibold text-slate-500 shrink-0">
                        Instrucciones / Observaciones de Operador:
                      </span>
                      <input
                        type="text"
                        value={spec.instructions || ''}
                        onChange={(e) => handleInstructionsChange(stDef.id, e.target.value)}
                        placeholder="Ej. Controlar temperatura, usar matriz Braille, refilar 2mm..."
                        className="w-full px-2 py-0.5 bg-slate-950 border border-slate-800/80 rounded text-[11px] text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom Save & Action Footer */}
          <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              <span>{placedCount} procesos configurados para esta orden. Al guardar, se actualiza la ruta técnica en toda la planta.</span>
            </div>

            <div className="flex items-center space-x-2.5 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-semibold border border-slate-800 transition-colors"
              >
                Plegar
              </button>

              <button
                type="button"
                onClick={handleSaveChanges}
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold flex items-center space-x-2 shadow-md shadow-cyan-900/30 transition-transform active:scale-95"
              >
                <Save className="w-4 h-4" />
                <span>Guardar y Colocar Procesos</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
