import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  Square,
  Clock,
  Printer,
  Gauge,
  AlertTriangle,
  CheckCircle2,
  RotateCcw
} from 'lucide-react';
import { ProductionOrder, UserAccount, StageStatus } from '../types';
import { formatQuantity } from '../utils/numberUtils';
import { storageService } from '../services/storageService';
import { ConfirmModal } from './ConfirmModal';

interface PrintStopwatchProps {
  order: ProductionOrder;
  currentUser?: UserAccount | null;
  onUpdateTimer: (
    orderId: string,
    timerData: {
      timerStartedAt?: string;
      timerElapsedSeconds?: number;
      timerIsRunning: boolean;
      status?: StageStatus;
      scrapQuantity?: number;
      producedQuantity?: number;
      machine?: string;
    }
  ) => void;
  compact?: boolean;
}

export const PrintStopwatch: React.FC<PrintStopwatchProps> = ({
  order,
  currentUser,
  onUpdateTimer,
  compact = false
}) => {
  const printStage = order.stages.find((s) => s.id === 'printing');

  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() => {
    return printStage?.timerElapsedSeconds || 0;
  });
  const [isRunning, setIsRunning] = useState<boolean>(() => {
    return !!printStage?.timerIsRunning;
  });
  const [scrapCount, setScrapCount] = useState<number>(() => {
    return printStage?.scrapQuantity || 0;
  });
  const [producedCount, setProducedCount] = useState<number>(() => {
    return printStage?.producedQuantity || 0;
  });
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const intervalRef = useRef<any>(null);

  // Sync state if props change (e.g. from real-time broadcast)
  useEffect(() => {
    if (printStage) {
      if (printStage.timerElapsedSeconds !== undefined) {
        setElapsedSeconds(printStage.timerElapsedSeconds);
      }
      setIsRunning(!!printStage.timerIsRunning);
      setScrapCount(printStage.scrapQuantity || 0);
      setProducedCount(printStage.producedQuantity || 0);
    }
  }, [printStage?.timerElapsedSeconds, printStage?.timerIsRunning, printStage?.scrapQuantity, printStage?.producedQuantity]);

  // Stopwatch ticking loop
  useEffect(() => {
    if (isRunning) {
      intervalRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isRunning]);

  // Format seconds into HH:MM:SS
  const formatTime = (totalSec: number) => {
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;

    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };

  const handleStart = () => {
    const now = new Date().toISOString();
    setIsRunning(true);
    onUpdateTimer(order.id, {
      timerStartedAt: printStage?.timerStartedAt || now,
      timerElapsedSeconds: elapsedSeconds,
      timerIsRunning: true,
      status: 'in_progress',
      machine: printStage?.machine || storageService.getMachinesByStage('printing')[0] || 'Komori offset'
    });
  };

  const handlePause = () => {
    setIsRunning(false);
    onUpdateTimer(order.id, {
      timerElapsedSeconds: elapsedSeconds,
      timerIsRunning: false,
      status: 'in_progress',
      scrapQuantity: scrapCount,
      producedQuantity: producedCount
    });
  };

  const handleFinish = () => {
    setIsRunning(false);
    const defaultGood = producedCount > 0 ? producedCount : order.quantity;
    setProducedCount(defaultGood);

    onUpdateTimer(order.id, {
      timerElapsedSeconds: elapsedSeconds,
      timerIsRunning: false,
      status: 'completed',
      scrapQuantity: scrapCount,
      producedQuantity: defaultGood
    });
  };

  const handleReset = () => {
    setShowResetConfirm(true);
  };

  const confirmReset = () => {
    setIsRunning(false);
    setElapsedSeconds(0);
    onUpdateTimer(order.id, {
      timerElapsedSeconds: 0,
      timerIsRunning: false
    });
    setShowResetConfirm(false);
  };

  // Calculate live cadence (pliegos / hora)
  const speedPerHour =
    elapsedSeconds > 30 && producedCount > 0
      ? Math.round((producedCount / (elapsedSeconds / 3600)))
      : 0;

  if (compact) {
    return (
      <div className="flex items-center space-x-2 bg-slate-950 p-1.5 px-3 rounded-lg border border-slate-800">
        <Clock className={`w-3.5 h-3.5 ${isRunning ? 'text-amber-400 animate-spin' : 'text-slate-400'}`} />
        <span className="font-mono text-xs font-bold text-white tracking-widest">
          {formatTime(elapsedSeconds)}
        </span>
        {!isRunning ? (
          <button
            type="button"
            onClick={handleStart}
            className="p-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-bold px-2 flex items-center space-x-1"
            title="Iniciar Tiraje de Impresión"
          >
            <Play className="w-3 h-3 fill-white" />
            <span>Iniciar Tiraje</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleFinish}
            className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold px-2 flex items-center space-x-1"
            title="Terminar Tiraje de Impresión"
          >
            <Square className="w-3 h-3 fill-white" />
            <span>Terminar</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-gradient-to-b from-slate-950 to-slate-900 border-2 border-cyan-800/80 rounded-2xl p-5 shadow-2xl space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-700/80 flex items-center justify-center text-cyan-400 shadow">
            <Printer className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-mono tracking-wider text-cyan-400 font-bold block">
              CONTROL DE TIEMPO EN PRENSA
            </span>
            <h4 className="text-sm font-extrabold text-white">
              Cronómetro de Tiraje de Impresión
            </h4>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {isRunning ? (
            <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-amber-950 border border-amber-600/80 text-amber-300 text-xs font-bold animate-pulse">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span>TIRAJE EN CURSO</span>
            </span>
          ) : printStage?.status === 'completed' ? (
            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-emerald-950 border border-emerald-700 text-emerald-300 text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>TIRAJE COMPLETADO</span>
            </span>
          ) : (
            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-400 text-xs font-medium">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>Listo para iniciar</span>
            </span>
          )}
        </div>
      </div>

      {/* Main Big Digital Display */}
      <div className="bg-slate-950 rounded-2xl p-5 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block mb-1">
            Tiempo de Tiraje en Máquina (HH:MM:SS)
          </span>
          <div className="font-mono text-4xl sm:text-5xl font-black tracking-widest text-white drop-shadow">
            {formatTime(elapsedSeconds)}
          </div>
        </div>

        {/* Cadence indicator */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-right shrink-0">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider flex items-center justify-end space-x-1 mb-0.5">
            <Gauge className="w-3 h-3 text-cyan-400" />
            <span>Saldo</span>
          </div>
          <div className="text-xl font-bold font-mono text-cyan-400">
            {formatQuantity(order.quantity)}
          </div>
          {order.sheetsInRun ? (
            <div className="text-[11px] text-amber-300 font-mono font-semibold">
              {formatQuantity(order.sheetsInRun)} pliegos
            </div>
          ) : null}
          {speedPerHour > 0 && (
            <div className="text-[10px] text-emerald-400 font-mono mt-0.5 font-semibold">
              ~{speedPerHour.toLocaleString()} pliegos/h
            </div>
          )}
        </div>
      </div>

      {/* Large Start / Pause / Finish Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {!isRunning ? (
          <button
            type="button"
            onClick={handleStart}
            className="py-3 px-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-sm font-bold flex items-center justify-center space-x-2 transition-all shadow-lg shadow-cyan-950 active:scale-95"
          >
            <Play className="w-5 h-5 fill-white" />
            <span>Iniciar Tiraje</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handlePause}
            className="py-3 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-sm font-bold flex items-center justify-center space-x-2 transition-all shadow-lg shadow-amber-950 active:scale-95"
          >
            <Pause className="w-5 h-5 fill-white" />
            <span>Pausar Tiraje</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleFinish}
          className="py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold flex items-center justify-center space-x-2 transition-all shadow-lg shadow-emerald-950 active:scale-95"
        >
          <Square className="w-4 h-4 fill-white" />
          <span>Terminar Tiraje</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          className="py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition-colors border border-slate-700"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reiniciar a 0</span>
        </button>
      </div>

      {/* Produced & Scrap Quick Form */}
      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80 text-xs">
        <div>
          <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
            Pliegos Buenos Producidos
          </label>
          <input
            type="number"
            min="0"
            value={producedCount}
            onChange={(e) => setProducedCount(Math.max(0, parseInt(e.target.value) || 0))}
            placeholder={`Meta: ${order.quantity}`}
            className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono font-bold focus:outline-none focus:ring-1 focus:ring-cyan-500"
          />
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wider text-rose-400 font-semibold block mb-1">
            Merma / Descarte en Prensa (Pliegos)
          </label>
          <div className="flex items-center space-x-1.5">
            <input
              type="number"
              min="0"
              value={scrapCount}
              onChange={(e) => setScrapCount(Math.max(0, parseInt(e.target.value) || 0))}
              className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-rose-400 font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500"
            />
            <button
              type="button"
              onClick={() => setScrapCount((p) => p + 25)}
              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 font-mono text-[10px] shrink-0"
            >
              +25
            </button>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={showResetConfirm}
        title="Reiniciar cronómetro"
        message="¿Reiniciar el cronómetro de tiraje a 00:00:00?"
        confirmLabel="Reiniciar a 0"
        variant="warning"
        onConfirm={confirmReset}
        onCancel={() => setShowResetConfirm(false)}
      />
    </div>
  );
};
