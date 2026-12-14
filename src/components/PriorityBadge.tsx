import React, { useState, useRef, useEffect } from 'react';
import {
  Flame,
  Zap,
  CheckCircle2,
  ArrowDownRight,
  Sparkles,
  ChevronDown,
  Info,
  Calendar
} from 'lucide-react';
import { OrderPriority } from '../types';
import { calculateAutoPriority, getAutoPriorityExplanation } from '../utils/priorityUtils';

interface PriorityBadgeProps {
  priority: OrderPriority;
  priorityMode?: 'auto' | 'manual';
  deliveryDate?: string;
  orderId?: string;
  onUpdatePriority?: (priority: OrderPriority, mode: 'auto' | 'manual') => void;
  interactive?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showModeIndicator?: boolean;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({
  priority,
  priorityMode = 'auto',
  deliveryDate,
  orderId,
  onUpdatePriority,
  interactive = false,
  size = 'md',
  showModeIndicator = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const autoPriority = deliveryDate ? calculateAutoPriority(deliveryDate) : 'normal';
  const autoExplanation = deliveryDate ? getAutoPriorityExplanation(deliveryDate) : null;

  const handleSelect = (newPriority: OrderPriority, newMode: 'auto' | 'manual', e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    if (onUpdatePriority) {
      onUpdatePriority(newPriority, newMode);
    }
    setIsOpen(false);
  };

  // Render badge visuals based on priority level
  const renderBadgeContent = () => {
    switch (priority) {
      case 'urgente':
        return (
          <span
            className={`inline-flex items-center select-none font-black uppercase tracking-wider rounded-md transition-all duration-200 ${
              size === 'sm'
                ? 'text-[9px] px-1.5 py-0.5 gap-1'
                : size === 'lg'
                ? 'text-[11px] px-2.5 py-1 gap-1.5 font-black'
                : 'text-[9.5px] px-2 py-0.5 gap-1.5'
            } bg-gradient-to-r from-rose-700 via-red-600 to-rose-800 border border-rose-300/80 text-white shadow-sm shadow-red-950/70 ring-1 ring-rose-400/50`}
          >
            {/* Baliza animada con destello continuo (pulse/ping) */}
            <span className={`relative flex shrink-0 ${size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2'}`}>
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-90 duration-1000" />
              <span className={`relative inline-flex rounded-full bg-white ring-1 ring-rose-200 shadow-sm ${size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2'}`} />
            </span>
            {/* Icono de fuego (Flame) */}
            <Flame className={`${size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-amber-200 fill-amber-300 animate-pulse shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.7)]`} />
            {/* Texto en alto contraste */}
            <span className="text-white font-black tracking-wider drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]">
              Urgente
            </span>
            {interactive && <ChevronDown className="w-2.5 h-2.5 text-white opacity-80 ml-0.5" />}
          </span>
        );

      case 'alta':
        return (
          <span
            className={`inline-flex items-center font-bold uppercase tracking-wider rounded-md transition-all duration-200 ${
              size === 'sm'
                ? 'text-[9px] px-1.5 py-0.5 gap-1'
                : size === 'lg'
                ? 'text-[11px] px-2.5 py-1 gap-1.5 font-bold'
                : 'text-[9.5px] px-2 py-0.5 gap-1.5'
            } bg-gradient-to-r from-amber-950 via-amber-900/90 to-orange-950 border border-amber-500/80 text-amber-100 shadow-sm ring-1 ring-amber-500/20`}
          >
            <Zap className={`${size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-amber-300 shrink-0`} />
            <span>Alta</span>
            {interactive && <ChevronDown className="w-2.5 h-2.5 text-amber-300 opacity-70 ml-0.5" />}
          </span>
        );

      case 'normal':
        return (
          <span
            className={`inline-flex items-center font-semibold uppercase tracking-wider rounded-md transition-all duration-200 ${
              size === 'sm'
                ? 'text-[9px] px-1.5 py-0.5 gap-1'
                : size === 'lg'
                ? 'text-[11px] px-2.5 py-1 gap-1.5 font-semibold'
                : 'text-[9.5px] px-2 py-0.5 gap-1.5'
            } bg-gradient-to-r from-slate-900 via-sky-950/70 to-slate-900 border border-sky-600/50 text-sky-200 shadow-sm`}
          >
            <CheckCircle2 className={`${size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-sky-400 shrink-0`} />
            <span>Normal</span>
            {interactive && <ChevronDown className="w-2.5 h-2.5 text-sky-400 opacity-70 ml-0.5" />}
          </span>
        );

      case 'baja':
        return (
          <span
            className={`inline-flex items-center font-medium uppercase tracking-wider rounded-md transition-all duration-200 ${
              size === 'sm'
                ? 'text-[9px] px-1.5 py-0.5 gap-1'
                : size === 'lg'
                ? 'text-[11px] px-2.5 py-1 gap-1.5'
                : 'text-[9.5px] px-2 py-0.5 gap-1.5'
            } bg-slate-900/90 border border-slate-700/80 text-slate-300`}
          >
            <ArrowDownRight className={`${size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-slate-400 shrink-0`} />
            <span>Baja</span>
            {interactive && <ChevronDown className="w-2.5 h-2.5 text-slate-400 opacity-70 ml-0.5" />}
          </span>
        );
    }
  };

  if (!interactive || !onUpdatePriority) {
    return <div className="inline-block">{renderBadgeContent()}</div>;
  }

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        className="focus:outline-none focus:ring-2 focus:ring-cyan-500 rounded-lg transition-transform active:scale-95"
        title="Clic para cambiar prioridad o activar cálculo automático"
      >
        {renderBadgeContent()}
      </button>

      {/* Dropdown Selector Popover */}
      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-full mt-1.5 z-50 w-72 bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl p-2.5 space-y-2 text-left animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="px-2 py-1 border-b border-slate-800 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Modificar Prioridad {orderId ? `(${orderId})` : ''}
            </span>
            <span className="text-[10px] font-mono text-cyan-400">RF Impresiones</span>
          </div>

          {/* Automatic calculation option */}
          <button
            type="button"
            onClick={(e) => handleSelect(autoPriority, 'auto', e)}
            className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start space-x-2.5 ${
              priorityMode === 'auto'
                ? 'bg-cyan-950/70 border-cyan-500/80 ring-1 ring-cyan-500/40 text-cyan-200'
                : 'bg-slate-950/80 border-slate-800 hover:border-cyan-500/50 hover:bg-slate-800 text-slate-200'
            }`}
          >
            <div className="w-7 h-7 rounded-lg bg-cyan-900/60 border border-cyan-600/60 flex items-center justify-center text-cyan-300 shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center space-x-1">
                  <span>⚡ Modo Automático</span>
                  {priorityMode === 'auto' && (
                    <span className="text-[10px] text-cyan-400 font-normal">(Activo)</span>
                  )}
                </span>
                <span className="text-[10px] font-bold uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                  {autoPriority}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                {autoExplanation?.message || 'Calcula automáticamente según la fecha de entrega.'}
              </p>
            </div>
          </button>

          {/* Manual divider */}
          <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            O asignar manualmente:
          </div>

          {/* Manual Priority Options */}
          <div className="grid grid-cols-2 gap-1.5">
            {/* Urgente */}
            <button
              type="button"
              onClick={(e) => handleSelect('urgente', 'manual', e)}
              className={`p-2 rounded-xl border text-left transition-all flex items-center space-x-2 ${
                priority === 'urgente' && priorityMode === 'manual'
                  ? 'bg-rose-950/90 border-rose-500 text-rose-100 ring-1 ring-rose-500/50'
                  : 'bg-slate-950 border-slate-800 hover:border-rose-700/60 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <Flame className="w-4 h-4 text-rose-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-rose-200">Urgente</div>
                <div className="text-[9px] text-slate-400">≤ 24h / Atrasada</div>
              </div>
            </button>

            {/* Alta */}
            <button
              type="button"
              onClick={(e) => handleSelect('alta', 'manual', e)}
              className={`p-2 rounded-xl border text-left transition-all flex items-center space-x-2 ${
                priority === 'alta' && priorityMode === 'manual'
                  ? 'bg-amber-950/90 border-amber-500 text-amber-100 ring-1 ring-amber-500/50'
                  : 'bg-slate-950 border-slate-800 hover:border-amber-700/60 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <Zap className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-amber-200">Alta</div>
                <div className="text-[9px] text-slate-400">3 - 4 días</div>
              </div>
            </button>

            {/* Normal */}
            <button
              type="button"
              onClick={(e) => handleSelect('normal', 'manual', e)}
              className={`p-2 rounded-xl border text-left transition-all flex items-center space-x-2 ${
                priority === 'normal' && priorityMode === 'manual'
                  ? 'bg-sky-950/90 border-sky-500 text-sky-100 ring-1 ring-sky-500/50'
                  : 'bg-slate-950 border-slate-800 hover:border-sky-700/60 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-sky-200">Normal</div>
                <div className="text-[9px] text-slate-400">5 - 8 días</div>
              </div>
            </button>

            {/* Baja */}
            <button
              type="button"
              onClick={(e) => handleSelect('baja', 'manual', e)}
              className={`p-2 rounded-xl border text-left transition-all flex items-center space-x-2 ${
                priority === 'baja' && priorityMode === 'manual'
                  ? 'bg-slate-800 border-slate-600 text-slate-100 ring-1 ring-slate-500'
                  : 'bg-slate-950 border-slate-800 hover:border-slate-700 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <ArrowDownRight className="w-4 h-4 text-slate-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-slate-300">Baja</div>
                <div className="text-[9px] text-slate-500">&gt; 8 días</div>
              </div>
            </button>
          </div>

          {/* Delivery date info footer */}
          {deliveryDate && (
            <div className="p-2 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-400 flex items-center space-x-2">
              <Calendar className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">
                Entrega: <strong>{new Date(deliveryDate).toLocaleDateString()}</strong>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
