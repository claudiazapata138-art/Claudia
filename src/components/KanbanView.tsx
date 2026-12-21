import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Printer,
  Clock,
  Play,
  Pause,
  CheckCircle2,
  AlertTriangle,
  Search,
  Filter,
  ArrowRight,
  Wrench,
  Layers,
  Sparkles,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  LayoutList,
  LayoutGrid
} from 'lucide-react';
import { ProductionOrder, ProcessStageId, UserAccount, StageStatus, OrderPriority } from '../types';
import { PRINTING_STAGES } from '../data/initialData';
import { storageService } from '../services/storageService';
import { PrintStopwatch } from './PrintStopwatch';
import { PriorityBadge } from './PriorityBadge';
import { getUserPermissions, canUserEditStage } from '../utils/permissions';
import { formatQuantity } from '../utils/numberUtils';

interface KanbanViewProps {
  orders: ProductionOrder[];
  currentUser?: UserAccount | null;
  onOpenStageModal: (order: ProductionOrder, stageId?: ProcessStageId) => void;
  onOpenTravelerModal: (order: ProductionOrder) => void;
  onQuickAdvance: (order: ProductionOrder) => void;
  onUpdateTimer: (orderId: string, timerData: any) => void;
  onUpdateStage?: (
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
  onUpdatePriority?: (orderId: string, priority: OrderPriority, mode: 'auto' | 'manual') => void;
  onUpdateSheetsInRun?: (orderId: string, sheets: number) => void;
}

export const KanbanView: React.FC<KanbanViewProps> = ({
  orders,
  currentUser,
  onOpenStageModal,
  onOpenTravelerModal,
  onQuickAdvance,
  onUpdateTimer,
  onUpdateStage,
  onUpdatePriority,
  onUpdateSheetsInRun
}) => {
  const perms = getUserPermissions(currentUser);
  const canEditPrinting = perms.canUpdateStages && canUserEditStage(currentUser, 'printing');

  // Requirement: "EN TABLERO DE PLANTA SOLO DEJAR EN COLA DE IMPRESION"
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMachine, setSelectedMachine] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'in_progress' | 'blocked'>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'delivery' | 'quantity'>('priority');
  const [displayMode, setDisplayMode] = useState<'list' | 'cards'>('list');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [sheetsDrafts, setSheetsDrafts] = useState<Record<string, string>>({});
  const sheetsTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    return () => {
      Object.values(sheetsTimersRef.current).forEach((timer) => clearTimeout(timer));
    };
  }, []);

  // Available printing machines dynamically from storage
  const printingMachines = storageService.getMachinesByStage('printing');

  // Filter orders exclusively for the printing queue (Cola de Impresión)
  const queueOrders = useMemo(() => {
    return orders
      .filter((o) => {
        // Must be in the printing stage and not yet finished/delivered
        if (o.status === 'finalizada' || o.status === 'entregada') return false;
        if (o.currentStageId !== 'printing') return false;

        const pStage = o.stages.find((s) => s.id === 'printing');
        if (pStage?.status === 'completed') return false;

        // Status filter
        if (statusFilter !== 'all' && pStage?.status !== statusFilter) return false;

        // Machine filter
        if (selectedMachine !== 'all') {
          const machine = pStage?.machine || printingMachines[0];
          if (machine.toLowerCase() !== selectedMachine.toLowerCase()) return false;
        }

        // Search term
        if (searchTerm) {
          const term = searchTerm.toLowerCase();
          const matches =
            o.id.toLowerCase().includes(term) ||
            (o.itemCode && o.itemCode.toLowerCase().includes(term)) ||
            o.client.toLowerCase().includes(term) ||
            o.jobName.toLowerCase().includes(term) ||
            o.paper.toLowerCase().includes(term);
          if (!matches) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          const weight: Record<OrderPriority, number> = { urgente: 4, alta: 3, normal: 2, baja: 1 };
          if (weight[b.priority] !== weight[a.priority]) {
            return weight[b.priority] - weight[a.priority];
          }
          return new Date(a.deliveryDate).getTime() - new Date(b.deliveryDate).getTime();
        }
        if (sortBy === 'delivery') {
          return new Date(a.deliveryDate).getTime() - new Date(b.deliveryDate).getTime();
        }
        return b.quantity - a.quantity;
      });
  }, [orders, searchTerm, selectedMachine, statusFilter, sortBy, printingMachines]);

  // General metrics for the Printing Queue
  const stats = useMemo(() => {
    const allPrinting = orders.filter(
      (o) => o.currentStageId === 'printing' && o.status !== 'finalizada' && o.status !== 'entregada'
    );
    const urgentCount = allPrinting.filter((o) => o.priority === 'urgente').length;
    const inProgressCount = allPrinting.filter((o) => {
      const stage = o.stages.find((s) => s.id === 'printing');
      return stage?.status === 'in_progress';
    }).length;
    const waitingCount = allPrinting.filter((o) => {
      const stage = o.stages.find((s) => s.id === 'printing');
      return stage?.status === 'pending';
    }).length;

    return { total: allPrinting.length, urgent: urgentCount, inProgress: inProgressCount, waiting: waitingCount };
  }, [orders]);

  const handleStartPrint = (order: ProductionOrder) => {
    if (onUpdateStage) {
      const currentMachine = order.stages.find((s) => s.id === 'printing')?.machine || printingMachines[0];
      onUpdateStage(order.id, 'printing', {
        status: 'in_progress',
        machine: currentMachine
      });
    }
  };

  const handlePausePrint = (order: ProductionOrder) => {
    if (onUpdateStage) {
      onUpdateStage(order.id, 'printing', {
        status: 'blocked',
        notes: 'Pausado desde Cola de Impresión en Planta'
      });
    }
  };

  const handleFinishPrint = (order: ProductionOrder) => {
    if (onUpdateStage) {
      onUpdateStage(order.id, 'printing', {
        status: 'completed'
      });
    }
  };

  const handleChangeMachine = (orderId: string, newMachine: string) => {
    if (onUpdateStage) {
      const order = orders.find((o) => o.id === orderId);
      const stage = order?.stages.find((s) => s.id === 'printing');
      onUpdateStage(orderId, 'printing', {
        status: stage?.status || 'pending',
        machine: newMachine
      });
    }
  };

  const commitSheetsInRun = (orderId: string, sheets: number) => {
    const cleanSheets = Number.isFinite(sheets) ? Math.max(0, sheets) : 0;
    const currentOrder = orders.find((o) => o.id === orderId);
    const existingSheets = currentOrder?.sheetsInRun ?? 0;
    if (existingSheets === cleanSheets) return;

    if (onUpdateSheetsInRun) {
      onUpdateSheetsInRun(orderId, cleanSheets);
    } else {
      storageService.updateSheetsInRun(orderId, cleanSheets, (currentUser || undefined) as any);
    }
  };

  const handleSheetsDraftChange = (orderId: string, rawValue: string) => {
    setSheetsDrafts((prev) => ({ ...prev, [orderId]: rawValue }));
    if (sheetsTimersRef.current[orderId]) {
      clearTimeout(sheetsTimersRef.current[orderId]);
    }
    const parsed = rawValue === '' ? 0 : Math.max(0, parseFloat(rawValue) || 0);
    sheetsTimersRef.current[orderId] = setTimeout(() => {
      delete sheetsTimersRef.current[orderId];
      commitSheetsInRun(orderId, parsed);
    }, 1200);
  };

  const handleSheetsDraftCommit = (orderId: string, rawValue?: string) => {
    if (sheetsTimersRef.current[orderId]) {
      clearTimeout(sheetsTimersRef.current[orderId]);
      delete sheetsTimersRef.current[orderId];
    }
    const source = rawValue !== undefined ? rawValue : sheetsDrafts[orderId];
    if (source !== undefined) {
      const parsed = source === '' ? 0 : Math.max(0, parseFloat(source) || 0);
      commitSheetsInRun(orderId, parsed);
    }
    setSheetsDrafts((prev) => {
      if (!(orderId in prev)) return prev;
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Banner: Sole focus on Cola de Impresión */}
      <div className="bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-2xl shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs uppercase font-extrabold tracking-wider bg-cyan-950 text-cyan-400 px-2.5 py-1 rounded-lg border border-cyan-800 flex items-center space-x-1.5">
                <Printer className="w-3.5 h-3.5" />
                <span>TABLERO DE PLANTA</span>
              </span>
              <span className="text-xs font-bold text-amber-300 bg-amber-950/80 border border-amber-800 px-2.5 py-1 rounded-lg flex items-center space-x-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-80" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                </span>
                <span>COLA DE IMPRESIÓN</span>
              </span>
            </div>

            <h2 className="text-lg font-black text-white mt-2 flex items-center space-x-2">
              <span>Cola de Espera y Tiraje en Prensa</span>
              <span className="text-slate-500 text-sm font-normal">
                ({queueOrders.length} {queueOrders.length === 1 ? 'trabajo en lista' : 'trabajos en lista'})
              </span>
            </h2>

            <p className="text-xs text-slate-400 mt-0.5">
              Visualización exclusiva de órdenes en cola de impresión para operarios de prensa, con cronómetro individual y control de puesta a punto.
            </p>
          </div>

          {/* Quick Stats Badges */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
            {/* Urgente count with continuous beacon */}
            <div className="bg-gradient-to-r from-rose-950 to-red-950 border border-rose-600/80 px-3 py-2 rounded-xl text-rose-200 flex items-center space-x-2 shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-80" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
              </span>
              <div className="text-left">
                <div className="text-[10px] uppercase font-bold text-rose-400">Urgentes (≤ 24h)</div>
                <div className="text-sm font-extrabold text-white font-mono">{stats.urgent}</div>
              </div>
            </div>

            {/* In running tiraje */}
            <div className="bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-slate-200 flex items-center space-x-2">
              <Clock className="w-4 h-4 text-amber-400 animate-spin" />
              <div className="text-left">
                <div className="text-[10px] uppercase font-bold text-slate-400">En Máquina / Tiraje</div>
                <div className="text-sm font-extrabold text-amber-300 font-mono">{stats.inProgress}</div>
              </div>
            </div>

            {/* In Queue waiting */}
            <div className="bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-slate-200 flex items-center space-x-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <div className="text-left">
                <div className="text-[10px] uppercase font-bold text-slate-400">En Espera de Prensa</div>
                <div className="text-sm font-extrabold text-white font-mono">{stats.waiting}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Filter and Search Bar for the Printing Queue */}
        <div className="mt-4 pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar OP, cliente, papel..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            />
          </div>

          {/* Machine selector */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase font-semibold shrink-0">Prensa:</span>
            <select
              value={selectedMachine}
              onChange={(e) => setSelectedMachine(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="all">Todas las Prensas</option>
              {printingMachines.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Status selector inside queue */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase font-semibold shrink-0">Estado:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="all">Todos en Cola</option>
              <option value="pending">En Espera (Pendiente)</option>
              <option value="in_progress">En Marcha (Tiraje)</option>
              <option value="blocked">Pausado / Observación</option>
            </select>
          </div>

          {/* Sort selector + View mode toggle */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase font-semibold shrink-0">Orden:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="priority">Prioridad (Urgentes primero)</option>
              <option value="delivery">Fecha de Entrega</option>
              <option value="quantity">Mayor Cantidad</option>
            </select>
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setDisplayMode('list')}
                className={`p-1.5 rounded-lg transition-colors ${
                  displayMode === 'list'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Vista en Lista"
              >
                <LayoutList className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('cards')}
                className={`p-1.5 rounded-lg transition-colors ${
                  displayMode === 'cards'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Vista en Tarjetas"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content: The Printing Queue (Cola de Impresión) */}
      {queueOrders.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400 space-y-3">
          <Printer className="w-12 h-12 text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-300">
            No hay órdenes pendientes en la Cola de Impresión
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Todas las órdenes de impresión han sido procesadas o no coinciden con los filtros aplicados.
          </p>
          {(searchTerm || selectedMachine !== 'all' || statusFilter !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSelectedMachine('all');
                setStatusFilter('all');
              }}
              className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg"
            >
              Restablecer Filtros
            </button>
          )}
        </div>
      ) : (
        <>
          {displayMode === 'list' && (
            <div className="hidden md:block bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                  <th className="py-2.5 px-2 xl:px-2.5">Cola / Prioridad</th>
                  <th className="py-2.5 px-2 xl:px-2.5">Entrega</th>
                  <th className="py-2.5 px-2 xl:px-2.5">OP / Cód.</th>
                  <th className="py-2.5 px-2 xl:px-2.5 min-w-[160px]">Cliente / Trabajo / Material</th>
                  <th className="py-2.5 px-2 xl:px-2.5">Saldo / Pliegos</th>
                  <th className="py-2.5 px-2 xl:px-2.5">Prensa</th>
                  <th className="py-2.5 px-2 xl:px-2.5">Cronómetro</th>
                  <th className="py-2.5 px-2 xl:px-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs text-slate-200">
                {queueOrders.map((order, index) => {
                  const printingStage = order.stages.find((s) => s.id === 'printing');
                  const isUrgent = order.priority === 'urgente';
                  const isRunning = printingStage?.status === 'in_progress';
                  const isBlocked = printingStage?.status === 'blocked';
                  const assignedMachine = printingStage?.machine || printingMachines[0];
                  const isExpanded = expandedOrderId === order.id;
                  const hasNotes = Boolean(order.finishingDetails || order.specialInstructions);

                  return (
                    <React.Fragment key={order.id}>
                      <tr
                        className={`transition-colors ${
                          isUrgent
                            ? 'bg-rose-950/15 hover:bg-rose-950/25'
                            : isRunning
                            ? 'bg-amber-950/15 hover:bg-amber-950/25'
                            : isBlocked
                            ? 'bg-rose-950/10 hover:bg-rose-950/20'
                            : 'hover:bg-slate-800/40'
                        }`}
                      >
                        {/* 1. Queue # & Priority */}
                        <td className="py-2.5 px-2 xl:px-2.5 whitespace-nowrap align-top">
                          <div className="flex items-center space-x-1">
                            <span className="w-6 h-5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono tabular-nums font-bold text-slate-300 flex items-center justify-center shrink-0">
                              #{index + 1}
                            </span>
                            <PriorityBadge
                              priority={order.priority}
                              priorityMode={order.priorityMode || 'auto'}
                              deliveryDate={order.deliveryDate}
                              orderId={order.id}
                              interactive={perms.canChangePriority}
                              size="sm"
                              showModeIndicator={true}
                              onUpdatePriority={
                                onUpdatePriority
                                  ? (newP, newMode) => onUpdatePriority(order.id, newP, newMode)
                                  : undefined
                              }
                            />
                          </div>
                        </td>

                        {/* 2. Delivery Date */}
                        <td className="py-2.5 px-2 xl:px-2.5 whitespace-nowrap align-top">
                          <span className="font-mono tabular-nums font-bold text-amber-300 text-xs block">
                            {new Date(order.deliveryDate).toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric'
                            })}
                          </span>
                          {isRunning && (
                            <span className="mt-1 inline-block text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse font-mono font-bold">
                              EN MARCHA
                            </span>
                          )}
                          {isBlocked && (
                            <span className="mt-1 inline-block text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-mono font-bold">
                              PAUSADO
                            </span>
                          )}
                        </td>

                        {/* 3. OP & Item Code */}
                        <td className="py-2.5 px-2 xl:px-2.5 align-top max-w-[135px]">
                          <div className="flex items-center space-x-1">
                            <span className="font-mono tabular-nums text-xs font-black text-cyan-400 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-800/60 whitespace-nowrap">
                              {order.id}
                            </span>
                            {hasNotes && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedOrderId((prev) => (prev === order.id ? null : order.id))
                                }
                                className="p-1 rounded hover:bg-slate-800 text-cyan-400 shrink-0"
                                title="Ver comentarios de acabados e instrucciones"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                          {order.itemCode && (
                            <span className="mt-1 inline-block font-mono tabular-nums text-[10px] font-bold text-amber-300 bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-800/60 truncate max-w-full">
                              {order.itemCode}
                            </span>
                          )}
                        </td>

                        {/* 4. Client / Job / Material */}
                        <td className="py-2.5 px-2 xl:px-2.5 align-top max-w-[210px] xl:max-w-xs">
                          <div className="text-[11px] text-slate-400 font-semibold truncate" title={order.client}>
                            {order.client}
                          </div>
                          <div className="font-bold text-white text-xs line-clamp-2 mt-0.5">
                            {order.jobName}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5" title={order.paper}>
                            <span className="text-slate-500">Material:</span>{' '}
                            <span className="text-slate-300">{order.paper || 'No especificado'}</span>
                          </div>
                          {order.finishingDetails && (
                            <div className="mt-1 text-[10px] text-cyan-300/90 line-clamp-1 flex items-center space-x-1">
                              <MessageSquare className="w-3 h-3 shrink-0 text-cyan-400" />
                              <span className="truncate">{order.finishingDetails}</span>
                            </div>
                          )}
                        </td>

                        {/* 5. Saldo & Pliegos en Tiraje */}
                        <td className="py-2.5 px-2 xl:px-2.5 whitespace-nowrap align-top">
                          <div className="font-mono tabular-nums font-extrabold text-white text-xs">
                            Saldo: {formatQuantity(order.quantity)}
                          </div>
                          <div className="flex items-center space-x-1 mt-1.5">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              disabled={!canEditPrinting}
                              value={
                                order.id in sheetsDrafts
                                  ? sheetsDrafts[order.id]
                                  : order.sheetsInRun !== undefined && order.sheetsInRun !== null
                                  ? order.sheetsInRun
                                  : ''
                              }
                              placeholder="0"
                              onChange={(e) => {
                                if (!canEditPrinting) return;
                                handleSheetsDraftChange(order.id, e.target.value);
                              }}
                              onBlur={(e) => {
                                if (!canEditPrinting) return;
                                handleSheetsDraftCommit(order.id, e.target.value);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && canEditPrinting) {
                                  handleSheetsDraftCommit(order.id, (e.target as HTMLInputElement).value);
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className={`w-16 xl:w-20 bg-slate-950 border rounded px-1.5 py-0.5 text-xs text-cyan-300 font-mono tabular-nums font-bold text-right focus:outline-none ${
                                canEditPrinting
                                  ? 'border-slate-700 hover:border-cyan-500 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-500'
                                  : 'border-slate-800 opacity-60 cursor-not-allowed'
                              }`}
                              title={canEditPrinting ? 'Ingresar o modificar los pliegos en tiraje' : 'Sin permiso'}
                            />
                            <span className="text-[10px] text-slate-400 font-medium">plg</span>
                          </div>
                        </td>

                        {/* 6. Machine Selector */}
                        <td className="py-2.5 px-2 xl:px-2.5 whitespace-nowrap align-top">
                          <select
                            value={assignedMachine}
                            disabled={!canEditPrinting}
                            onChange={(e) => {
                              if (canEditPrinting) handleChangeMachine(order.id, e.target.value);
                            }}
                            className={`w-full max-w-[140px] xl:max-w-[165px] bg-slate-950 border rounded-lg px-2 py-1 text-[11px] text-slate-200 font-medium focus:outline-none ${
                              canEditPrinting
                                ? 'border-slate-700/80 focus:ring-1 focus:ring-cyan-500'
                                : 'border-slate-800 opacity-60 cursor-not-allowed'
                            }`}
                          >
                            {printingMachines.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* 7. Stopwatch */}
                        <td className="py-2.5 px-2 xl:px-2.5 align-top">
                          <PrintStopwatch
                            order={order}
                            currentUser={currentUser}
                            onUpdateTimer={onUpdateTimer}
                            compact={true}
                          />
                        </td>

                        {/* 8. Actions */}
                        <td className="py-2.5 px-2 xl:px-2.5 text-right align-top">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {canEditPrinting ? (
                              <>
                                {!isRunning && (
                                  <button
                                    onClick={() => handleStartPrint(order)}
                                    className="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-[11px] font-semibold flex items-center space-x-1 transition-colors shadow-sm"
                                    title="Iniciar tiraje en máquina offset"
                                  >
                                    <Play className="w-3 h-3 fill-white" />
                                    <span>Iniciar</span>
                                  </button>
                                )}
                                {isRunning && (
                                  <>
                                    <button
                                      onClick={() => handlePausePrint(order)}
                                      className="px-2 py-1 bg-rose-950 text-rose-300 border border-rose-800 hover:bg-rose-900 rounded-lg text-[11px] font-semibold flex items-center space-x-1 transition-colors"
                                      title="Pausar por ajuste o avería"
                                    >
                                      <Pause className="w-3 h-3" />
                                      <span>Pausar</span>
                                    </button>
                                    <button
                                      onClick={() => handleFinishPrint(order)}
                                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-semibold flex items-center space-x-1 transition-colors shadow-sm"
                                      title="Finalizar tiraje y pasar a Acabados"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Terminar</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  onClick={() => onOpenStageModal(order, 'printing')}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                                  title="Ajustes técnicos y registro de merma"
                                >
                                  <Wrench className="w-3.5 h-3.5 text-cyan-400" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-500 bg-slate-900/80 px-2 py-1 rounded border border-slate-800 font-mono">
                                Solo lectura
                              </span>
                            )}
                            <button
                              onClick={() => onOpenTravelerModal(order)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 transition-colors"
                              title="Ver e imprimir Hoja de Ruta"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && hasNotes && (
                        <tr className="bg-slate-950/70">
                          <td colSpan={8} className="px-4 py-2.5 text-xs space-y-1.5 border-t border-slate-800/60">
                            {order.finishingDetails && (
                              <div className="text-cyan-100">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mr-2">
                                  Comentario Acabados (Excel):
                                </span>
                                <span>{order.finishingDetails}</span>
                              </div>
                            )}
                            {order.specialInstructions && (
                              <div className="text-amber-300">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 mr-2">
                                  Nota de Taller:
                                </span>
                                <span>{order.specialInstructions}</span>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
          )}

        <div className={`${displayMode === 'list' ? 'md:hidden grid grid-cols-1 gap-3' : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4'}`}>
          {queueOrders.map((order, index) => {
            const printingStage = order.stages.find((s) => s.id === 'printing');
            const isUrgent = order.priority === 'urgente';
            const isRunning = printingStage?.status === 'in_progress';
            const isBlocked = printingStage?.status === 'blocked';
            const assignedMachine = printingStage?.machine || printingMachines[0];

            return (
              <div
                key={order.id}
                className={`p-4 rounded-2xl border bg-slate-900/95 text-left transition-all hover:border-slate-700 shadow-md relative flex flex-col justify-between ${
                  isUrgent
                    ? 'border-rose-600/90 ring-1 ring-rose-500/40 shadow-rose-950/40'
                    : isRunning
                    ? 'border-amber-500/80 ring-1 ring-amber-500/30'
                    : isBlocked
                    ? 'border-rose-800/80 bg-rose-950/20'
                    : 'border-slate-800'
                }`}
              >
                <div>
                  {/* Card Header: Queue Position, OP, and Priority */}
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center space-x-2">
                      <span className="w-5 h-5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-mono font-bold text-slate-300 flex items-center justify-center shrink-0">
                        #{index + 1}
                      </span>
                      <span className="font-mono text-xs font-black text-cyan-400 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-800/60">
                        {order.id}
                      </span>
                      {order.itemCode && (
                        <span className="font-mono text-[10px] font-bold text-amber-300 bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-800/60">
                          {order.itemCode}
                        </span>
                      )}
                    </div>

                    {/* Small compact PriorityBadge */}
                    <PriorityBadge
                      priority={order.priority}
                      priorityMode={order.priorityMode || 'auto'}
                      deliveryDate={order.deliveryDate}
                      orderId={order.id}
                      interactive={perms.canChangePriority}
                      size="sm"
                      showModeIndicator={true}
                      onUpdatePriority={
                        onUpdatePriority
                          ? (newP, newMode) => onUpdatePriority(order.id, newP, newMode)
                          : undefined
                      }
                    />
                  </div>

                  {/* Client & Product */}
                  <div className="mb-2.5">
                    <div className="text-[11px] text-slate-400 font-medium truncate" title={order.client}>
                      {order.client}
                    </div>
                    <h4 className="font-bold text-sm text-white line-clamp-2 mt-0.5">
                      {order.jobName}
                    </h4>
                  </div>

                  {/* Technical Specs Box */}
                  <div className="text-[11px] bg-slate-950 p-3 rounded-xl border border-slate-800/90 space-y-2 mb-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-slate-500 uppercase font-semibold">Saldo:</span>
                      <span className="font-mono font-extrabold text-white text-xs">
                        {formatQuantity(order.quantity)}
                      </span>
                    </div>

                    {/* Casilla para colocar pliegos en tiraje */}
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                      <label className="text-[10px] text-cyan-400 uppercase font-bold flex items-center space-x-1">
                        <span>Pliegos en Tiraje:</span>
                      </label>
                      <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          disabled={!canEditPrinting}
                          value={
                            order.id in sheetsDrafts
                              ? sheetsDrafts[order.id]
                              : order.sheetsInRun !== undefined && order.sheetsInRun !== null
                              ? order.sheetsInRun
                              : ''
                          }
                          placeholder="0"
                          onChange={(e) => {
                            if (!canEditPrinting) return;
                            handleSheetsDraftChange(order.id, e.target.value);
                          }}
                          onBlur={(e) => {
                            if (!canEditPrinting) return;
                            handleSheetsDraftCommit(order.id, e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && canEditPrinting) {
                              handleSheetsDraftCommit(order.id, (e.target as HTMLInputElement).value);
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          className={`w-24 bg-slate-900 border rounded px-2 py-0.5 text-xs text-cyan-300 font-mono font-bold text-right focus:outline-none shadow-inner ${
                            canEditPrinting
                              ? 'border-slate-700 hover:border-cyan-500 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-500'
                              : 'border-slate-800 opacity-60 cursor-not-allowed'
                          }`}
                          title={canEditPrinting ? "Casilla para ingresar o modificar los pliegos en tiraje" : "Sin permiso para editar tiraje en esta estación"}
                        />
                        <span className="text-[10px] text-slate-400 font-medium">plg</span>
                      </div>
                    </div>

                    <div className="truncate text-slate-300 text-[11px] pt-1 border-t border-slate-800/60">
                      <span className="text-slate-500 text-[10px] uppercase font-semibold">Material: </span>
                      <span className="font-medium text-slate-200">{order.paper || 'No especificado'}</span>
                    </div>

                    {/* Assigned Machine Selector inside card */}
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-cyan-400 font-semibold shrink-0">🖨️ Prensa:</span>
                      <select
                        value={assignedMachine}
                        disabled={!canEditPrinting}
                        onChange={(e) => {
                          if (canEditPrinting) handleChangeMachine(order.id, e.target.value);
                        }}
                        className={`bg-slate-900 border rounded px-1.5 py-0.5 text-[10px] text-slate-200 font-medium truncate focus:outline-none max-w-[190px] ${
                          canEditPrinting
                            ? 'border-slate-700/80 focus:ring-1 focus:ring-cyan-500'
                            : 'border-slate-800 opacity-60 cursor-not-allowed'
                        }`}
                        title={canEditPrinting ? "Cambiar máquina asignada para este tiraje" : "Sin permiso para reasignar máquina"}
                      >
                        {printingMachines.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[10px]">
                      <span className="text-slate-500 uppercase font-semibold">Fecha de Entrega:</span>
                      <span className="font-mono font-bold text-amber-300">
                        {new Date(order.deliveryDate).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </span>
                    </div>
                  </div>

                  {/* Comentario de Procesos de Acabados (Excel) */}
                  {order.finishingDetails && (
                    <div className="mb-3 p-2 rounded-lg bg-slate-950/80 border border-cyan-900/60 text-[10px] text-cyan-100">
                      <strong className="block text-[9px] uppercase tracking-wider text-cyan-400 mb-0.5">
                        Comentario Acabados (Excel):
                      </strong>
                      <span className="line-clamp-2 text-slate-200">{order.finishingDetails}</span>
                    </div>
                  )}

                  {/* Special workshop note if present */}
                  {order.specialInstructions && (
                    <div className="mb-3 p-2 rounded-lg bg-amber-950/30 border border-amber-900/60 text-[10px] text-amber-300 line-clamp-2">
                      <strong>Nota:</strong> {order.specialInstructions}
                    </div>
                  )}

                  {/* Cronómetro de Tiraje de Impresión */}
                  <div className="mb-3 pt-1 border-t border-slate-800" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-between text-[10px] text-amber-300 font-mono font-bold mb-1">
                      <span className="flex items-center space-x-1">
                        <Clock className={`w-3 h-3 text-amber-400 ${isRunning ? 'animate-spin' : ''}`} />
                        <span>Cronómetro de Tiraje</span>
                      </span>
                      {isRunning && (
                        <span className="text-[8.5px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse font-mono">
                          MÁQUINA EN MARCHA
                        </span>
                      )}
                      {isBlocked && (
                        <span className="text-[8.5px] px-1 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-mono">
                          PAUSADO
                        </span>
                      )}
                    </div>
                    <PrintStopwatch
                      order={order}
                      currentUser={currentUser}
                      onUpdateTimer={onUpdateTimer}
                      compact={true}
                    />
                  </div>
                </div>

                {/* Bottom Action Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/80 text-xs mt-1">
                  <button
                    onClick={() => onOpenTravelerModal(order)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors flex items-center space-x-1 text-xs"
                    title="Ver e imprimir Hoja de Ruta de Producción"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-400" />
                    <span>Hoja de Ruta</span>
                  </button>

                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {canEditPrinting ? (
                      <>
                        {/* If waiting in queue: Start button */}
                        {!isRunning && (
                          <button
                            onClick={() => handleStartPrint(order)}
                            className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 transition-colors shadow-sm"
                            title="Iniciar tiraje en máquina offset"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>Iniciar Tiraje</span>
                          </button>
                        )}

                        {/* If running: Pause and Finish buttons */}
                        {isRunning && (
                          <>
                            <button
                              onClick={() => handlePausePrint(order)}
                              className="px-2.5 py-1.5 bg-rose-950 text-rose-300 border border-rose-800 hover:bg-rose-900 rounded-lg text-xs font-semibold flex items-center space-x-1 transition-colors"
                              title="Pausar por ajuste o avería"
                            >
                              <Pause className="w-3 h-3" />
                              <span>Pausar</span>
                            </button>
                            <button
                              onClick={() => handleFinishPrint(order)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-1 transition-colors shadow-sm"
                              title="Finalizar tiraje y pasar a Acabados (Plastificado)"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Terminar</span>
                            </button>
                          </>
                        )}

                        {/* Technical Stage Settings & Scrap Modal */}
                        <button
                          onClick={() => onOpenStageModal(order, 'printing')}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                          title="Ajustes técnicos de máquina, operador y registro de merma"
                        >
                          <Wrench className="w-3.5 h-3.5 text-cyan-400" />
                        </button>
                      </>
                    ) : (
                      <span className="text-[10px] text-slate-500 bg-slate-900/80 px-2 py-1 rounded border border-slate-800 font-mono">
                        Solo lectura
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        </>
      )}
    </div>
  );
};
