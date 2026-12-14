import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  Download,
  Clock,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Play,
  Pause,
  ChevronDown,
  ChevronUp,
  Printer,
  Edit,
  Trash2,
  Wrench,
  Layers,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  Eye,
  RefreshCw,
  Lock,
  Flame,
  Zap,
  DollarSign,
  ShieldCheck,
  MessageSquare,
  PackageCheck,
  ClipboardCheck,
  Truck,
  Scissors,
  Link2,
  Check,
  X,
  Sun,
  Shield
} from 'lucide-react';
import { ProductionOrder, ProcessStageId, OrderPriority, OrderOverallStatus, UserAccount } from '../types';
import { PRINTING_STAGES, FINISHING_STAGES } from '../data/initialData';
import { exportOrdersToExcel } from '../services/excelService';
import { PriorityBadge } from './PriorityBadge';
import { getUserPermissions } from '../utils/permissions';
import { formatQuantity } from '../utils/numberUtils';

interface OrderListViewProps {
  orders: ProductionOrder[];
  currentUser?: UserAccount | null;
  onOpenStageModal: (order: ProductionOrder, stageId?: ProcessStageId) => void;
  onOpenTravelerModal: (order: ProductionOrder) => void;
  onOpenEditModal: (order: ProductionOrder) => void;
  onDeleteOrder: (orderId: string) => void;
  onQuickAdvance: (order: ProductionOrder) => void;
  onOpenClearDataModal: () => void;
  onUpdateTimer: (orderId: string, timerData: any) => void;
  onUpdatePriority?: (orderId: string, priority: OrderPriority, mode: 'auto' | 'manual') => void;
  onRecalculateAllPriorities?: () => void;
  onToggleCheckStage?: (orderId: string, stageId: ProcessStageId) => void;
  onMarkDelivered?: (orderId: string) => void;
  onUpdatePurchaseOrder?: (orderId: string, purchaseOrder: string) => void;
}

export const OrderListView: React.FC<OrderListViewProps> = ({
  orders,
  currentUser,
  onOpenStageModal,
  onOpenTravelerModal,
  onOpenEditModal,
  onDeleteOrder,
  onQuickAdvance,
  onOpenClearDataModal,
  onUpdateTimer,
  onUpdatePriority,
  onRecalculateAllPriorities,
  onMarkDelivered,
  onUpdatePurchaseOrder
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'delivery' | 'date_desc' | 'priority'>('delivery');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [editingOcOrderId, setEditingOcOrderId] = useState<string | null>(null);
  const [editingOcValue, setEditingOcValue] = useState<string>('');

  const handleStartEditOc = (order: ProductionOrder, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingOcOrderId(order.id);
    setEditingOcValue(order.purchaseOrder || '');
  };

  const handleSaveEditOc = (orderId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (onUpdatePurchaseOrder) {
      onUpdatePurchaseOrder(orderId, editingOcValue);
    }
    setEditingOcOrderId(null);
    setEditingOcValue('');
  };

  const handleCancelEditOc = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingOcOrderId(null);
    setEditingOcValue('');
  };

  const isAdmin = currentUser?.role === 'admin';
  const perms = getUserPermissions(currentUser);

  // Active orders (una vez marcado como entregado se elimina de la lista)
  const activeOrders = useMemo(() => {
    return orders.filter((o) => o.status !== 'entregada');
  }, [orders]);

  // Statistics
  const stats = useMemo(() => {
    const total = activeOrders.length;
    const inProgress = activeOrders.filter((o) => o.status === 'en_proceso').length;
    const waiting = activeOrders.filter((o) => o.status === 'en_espera').length;
    const urgent = activeOrders.filter((o) => o.priority === 'urgente' && o.status !== 'finalizada').length;
    const completed = activeOrders.filter((o) => o.status === 'finalizada').length;
    const totalMerma = activeOrders.reduce((acc, o) => acc + (o.mermaTotal || 0), 0);

    return { total, inProgress, waiting, urgent, completed, totalMerma };
  }, [activeOrders]);

  // Filtered & Sorted orders
  const filteredOrders = useMemo(() => {
    return activeOrders
      .filter((o) => {
        // Search
        if (searchTerm) {
          const term = searchTerm.toLowerCase();
          const matches =
            o.id.toLowerCase().includes(term) ||
            (o.purchaseOrder && o.purchaseOrder.toLowerCase().includes(term)) ||
            (o.itemCode && o.itemCode.toLowerCase().includes(term)) ||
            o.client.toLowerCase().includes(term) ||
            o.jobName.toLowerCase().includes(term) ||
            o.paper.toLowerCase().includes(term) ||
            (o.productType && o.productType.toLowerCase().includes(term));
          if (!matches) return false;
        }

        // Status
        if (statusFilter !== 'all' && o.status !== statusFilter) return false;

        // Stage
        if (stageFilter !== 'all' && o.currentStageId !== stageFilter) return false;

        // Priority
        if (priorityFilter !== 'all' && o.priority !== priorityFilter) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'delivery') {
          return new Date(a.deliveryDate).getTime() - new Date(b.deliveryDate).getTime();
        }
        if (sortBy === 'priority') {
          const weight: Record<OrderPriority, number> = { urgente: 4, alta: 3, normal: 2, baja: 1 };
          return weight[b.priority] - weight[a.priority];
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [activeOrders, searchTerm, statusFilter, stageFilter, priorityFilter, sortBy]);

  const toggleExpand = (id: string) => {
    setExpandedOrderId((prev) => (prev === id ? null : id));
  };

  const getPriorityBadge = (priority: OrderPriority) => {
    switch (priority) {
      case 'urgente':
        return (
          <span className="inline-flex items-center space-x-1 text-[10px] font-bold uppercase tracking-wider text-rose-400 bg-rose-950/70 border border-rose-800 px-2 py-0.5 rounded">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
            <span>Urgente</span>
          </span>
        );
      case 'alta':
        return (
          <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-wider text-amber-400 bg-amber-950/70 border border-amber-800 px-2 py-0.5 rounded">
            Alta
          </span>
        );
      case 'normal':
        return (
          <span className="inline-flex items-center text-[10px] font-medium text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded">
            Normal
          </span>
        );
      case 'baja':
        return (
          <span className="inline-flex items-center text-[10px] font-medium text-slate-500 bg-slate-900/50 border border-slate-800/50 px-2 py-0.5 rounded">
            Baja
          </span>
        );
    }
  };

  const getStatusBadge = (status: OrderOverallStatus) => {
    switch (status) {
      case 'en_proceso':
        return (
          <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-cyan-300 bg-cyan-950/80 border border-cyan-800 px-2 py-0.5 rounded-md">
            <Play className="w-3 h-3 fill-cyan-400 text-cyan-400" />
            <span>En Proceso</span>
          </span>
        );
      case 'en_espera':
        return (
          <span className="inline-flex items-center space-x-1 text-[11px] font-medium text-slate-300 bg-slate-900 border border-slate-700 px-2 py-0.5 rounded-md">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>En Espera</span>
          </span>
        );
      case 'pausada':
        return (
          <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-rose-300 bg-rose-950 border border-rose-800 px-2 py-0.5 rounded-md">
            <Pause className="w-3 h-3 text-rose-400" />
            <span>Pausada</span>
          </span>
        );
      case 'finalizada':
        return (
          <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-emerald-300 bg-emerald-950 border border-emerald-800 px-2 py-0.5 rounded-md">
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            <span>Finalizada</span>
          </span>
        );
      case 'entregada':
        return (
          <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-indigo-300 bg-indigo-950 border border-indigo-800 px-2 py-0.5 rounded-md">
            <CheckCircle2 className="w-3 h-3 text-indigo-400" />
            <span>Entregada</span>
          </span>
        );
    }
  };

  const getDeliveryStatus = (deliveryIso: string, orderStatus: OrderOverallStatus) => {
    if (orderStatus === 'finalizada' || orderStatus === 'entregada') {
      return (
        <div className="flex flex-col">
          <span className="text-emerald-400 text-sm sm:text-base font-black font-mono tracking-tight">
            {new Date(deliveryIso).toLocaleDateString()}
          </span>
          <span className="text-[10px] text-emerald-500 font-semibold uppercase">Completada</span>
        </div>
      );
    }

    const now = new Date();
    const delivery = new Date(deliveryIso);
    const diffMs = delivery.getTime() - now.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return (
        <div className="flex flex-col">
          <span className="text-rose-400 font-black text-sm sm:text-base font-mono tracking-tight flex items-center space-x-1">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500 animate-pulse" />
            <span>{delivery.toLocaleDateString()}</span>
          </span>
          <span className="text-[11px] text-rose-400 font-extrabold uppercase tracking-wide">
            Atrasada ({Math.abs(diffDays)}d)
          </span>
        </div>
      );
    }
    if (diffDays === 0) {
      return (
        <div className="flex flex-col">
          <span className="text-amber-300 font-black text-sm sm:text-base font-mono tracking-tight flex items-center space-x-1">
            <Clock className="w-4 h-4 shrink-0 text-amber-400 animate-spin" />
            <span>{delivery.toLocaleDateString()}</span>
          </span>
          <span className="text-[11px] text-amber-400 font-extrabold uppercase tracking-wide">
            ¡Entrega Hoy!
          </span>
        </div>
      );
    }
    return (
      <div className="flex flex-col">
        <span className="text-white text-sm sm:text-base font-black font-mono tracking-tight">
          {delivery.toLocaleDateString()}
        </span>
        <span className="text-[11px] text-slate-400 font-semibold">
          {diffDays === 1 ? 'Mañana' : `En ${diffDays} días`}
        </span>
      </div>
    );
  };

  const totalPortfolioValue = useMemo(() => {
    return filteredOrders.reduce((acc, o) => {
      const val = o.totalPrice ?? (o.unitPrice ? o.unitPrice * o.quantity : 0);
      return acc + (val || 0);
    }, 0);
  }, [filteredOrders]);

  return (
    <div className="space-y-6">
      {/* Role Context Notification Banner */}
      {currentUser?.roleTitle === 'Ventas' && (
        <div className="p-3 bg-cyan-950/40 border border-cyan-800/70 rounded-xl flex items-center justify-between text-xs text-cyan-200 shadow-sm">
          <div className="flex items-center space-x-2.5">
            <Eye className="w-4 h-4 text-cyan-400 shrink-0" />
            <div>
              <span className="font-bold text-white">Ventas (Christian) — Seguimiento Comercial:</span>{' '}
              <span className="text-cyan-200/90">
                Visualización de lista de órdenes y seguimiento de plazos de entrega. Sin edición de planta ni prioridades técnicas.
              </span>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-900/80 border border-cyan-700/80 text-cyan-300 font-mono font-bold shrink-0">
            Solo Consulta
          </span>
        </div>
      )}

      {currentUser?.roleTitle === 'Gerente' && (
        <div className="p-3 bg-indigo-950/40 border border-indigo-800/70 rounded-xl flex items-center justify-between text-xs text-indigo-200 shadow-sm">
          <div className="flex items-center space-x-2.5">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
            <div>
              <span className="font-bold text-white">Gerente (Fernando) — Supervisión Gerencial Total:</span>{' '}
              <span className="text-indigo-200/90">
                Control gerencial integral, visualización de lista y supervisión de precios y montos comerciales.
              </span>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-900/80 border border-indigo-700/80 text-indigo-300 font-mono font-bold shrink-0">
            Precios Habilitados
          </span>
        </div>
      )}

      {currentUser?.roleTitle === 'Jefe de Planta' && (
        <div className="p-3 bg-amber-950/40 border border-amber-800/70 rounded-xl flex items-center justify-between text-xs text-amber-200 shadow-sm">
          <div className="flex items-center space-x-2.5">
            <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <span className="font-bold text-white">Jefe de Planta (Maximo) — Supervisión de Planta:</span>{' '}
              <span className="text-amber-200/90">
                Supervisión operativa de procesos en todas las estaciones, cambio de prioridades técnicas y máquinas de taller.
              </span>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-900/80 border border-amber-700/80 text-amber-300 font-mono font-bold shrink-0">
            Planta / Taller
          </span>
        </div>
      )}

      {/* KPI Stats Bar */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 ${perms.canViewPrices ? 'lg:grid-cols-7' : 'lg:grid-cols-6'} gap-3`}>
        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total OPs
          </div>
          <div className="text-2xl font-extrabold text-white font-mono mt-1">
            {stats.total}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
            En Producción
          </div>
          <div className="text-2xl font-extrabold text-cyan-400 font-mono mt-1">
            {stats.inProgress}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            Urgentes Activas
          </div>
          <div className="text-2xl font-extrabold text-amber-400 font-mono mt-1">
            {stats.urgent}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            En Cola / Espera
          </div>
          <div className="text-2xl font-extrabold text-slate-300 font-mono mt-1">
            {stats.waiting}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Finalizadas
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 font-mono mt-1">
            {stats.completed}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
            Merma Total Taller
          </div>
          <div className="text-2xl font-extrabold text-rose-400 font-mono mt-1">
            {stats.totalMerma.toLocaleString()} <span className="text-xs text-slate-500 font-normal">pliegos</span>
          </div>
        </div>

        {perms.canViewPrices && (
          <div className="bg-gradient-to-br from-emerald-950/70 to-slate-900 border border-emerald-700/80 p-3.5 rounded-xl shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center justify-between">
              <span>Valor Cartera</span>
              <span className="text-[9px] bg-emerald-900/80 text-emerald-200 px-1.5 py-0.2 rounded font-mono font-bold">
                GERENCIA
              </span>
            </div>
            <div
              className="text-xl font-extrabold text-emerald-300 font-mono mt-1 truncate"
              title={`$ ${totalPortfolioValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            >
              $ {totalPortfolioValue >= 1000 ? `${(totalPortfolioValue / 1000).toFixed(1)}k` : totalPortfolioValue.toFixed(0)}
            </div>
          </div>
        )}
      </div>

      {/* Filter and Search Toolbar */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          {/* Global search bar */}
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-cyan-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscador global: Filtrar por OC, OP, Cliente, Ítem o Fecha de Entrega..."
              className="w-full pl-9 pr-20 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
            {searchTerm ? (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-xs text-cyan-400 hover:text-white"
              >
                Limpiar ({filteredOrders.length})
              </button>
            ) : (
              <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[10px] text-slate-500 font-mono">
                Datos de Excel
              </div>
            )}
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            {/* Automatic Priority Recalculation Button */}
            {onRecalculateAllPriorities && (
              <button
                onClick={onRecalculateAllPriorities}
                className="flex items-center justify-center space-x-1.5 px-3 py-2 bg-gradient-to-r from-cyan-950 to-blue-950 hover:from-cyan-900 hover:to-blue-900 text-cyan-300 border border-cyan-700/80 rounded-xl text-xs font-bold transition-all shadow-sm"
                title="Recalcular automáticamente la prioridad de todas las órdenes según su fecha de entrega (Urgente: ≤48h, Alta: 3-4d, Normal: 5-8d, Baja: >8d)"
              >
                <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                <span>⚡ Modificación Automática</span>
              </button>
            )}

            {/* Export to Excel button */}
            <button
              onClick={() => exportOrdersToExcel(filteredOrders)}
              className="flex items-center justify-center space-x-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-colors"
              title="Exportar órdenes visibles a archivo Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Reporte Excel</span>
            </button>

            {/* Delete loaded data button with password */}
            <button
              onClick={onOpenClearDataModal}
              className="flex items-center justify-center space-x-1.5 px-3 py-2 bg-rose-950/70 hover:bg-rose-900/90 text-rose-300 border border-rose-800/80 rounded-xl text-xs font-semibold transition-colors shadow-sm"
              title="Eliminar todos los datos cargados mediante contraseña de administrador"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <Lock className="w-3 h-3 text-rose-400" />
              <span>Eliminar Datos (Contraseña)</span>
            </button>
          </div>
        </div>

        {/* Priority Insignias Visual Bar & Guide */}
        <div className="pt-2 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              Insignias de Prioridad:
            </span>
            <div className="flex items-center space-x-1.5 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800">
              <PriorityBadge priority="urgente" priorityMode="auto" size="sm" showModeIndicator={false} />
              <span className="text-slate-400 text-[10px]">≤ 24h / Atrasada</span>
            </div>
            <div className="flex items-center space-x-1.5 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800">
              <PriorityBadge priority="alta" priorityMode="auto" size="sm" showModeIndicator={false} />
              <span className="text-slate-400 text-[10px]">3 a 4 días</span>
            </div>
            <div className="flex items-center space-x-1.5 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800">
              <PriorityBadge priority="normal" priorityMode="auto" size="sm" showModeIndicator={false} />
              <span className="text-slate-400 text-[10px]">5 a 8 días</span>
            </div>
            <div className="flex items-center space-x-1.5 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800">
              <PriorityBadge priority="baja" priorityMode="auto" size="sm" showModeIndicator={false} />
              <span className="text-slate-400 text-[10px]">&gt; 8 días</span>
            </div>
          </div>

          <div className="text-[10px] text-cyan-400/90 font-mono">
            ⚡ Modificación automática activa · Haz clic en cualquier insignia para cambiarla
          </div>
        </div>

        {/* Filter chips & dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800/80 text-xs">
          {/* Status Filter */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase tracking-wider shrink-0 font-medium">
              Estado:
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="all">Todos los estados</option>
              <option value="en_proceso">En Proceso</option>
              <option value="en_espera">En Espera</option>
              <option value="pausada">Pausada</option>
              <option value="finalizada">Finalizada</option>
            </select>
          </div>

          {/* Stage Filter */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase tracking-wider shrink-0 font-medium">
              Etapa:
            </span>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="all">Todas las etapas</option>
              {PRINTING_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Priority Filter */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase tracking-wider shrink-0 font-medium">
              Prioridad:
            </span>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="all">Todas las prioridades</option>
              <option value="urgente">Urgente</option>
              <option value="alta">Alta</option>
              <option value="normal">Normal</option>
              <option value="baja">Baja</option>
            </select>
          </div>

          {/* Sort By */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase tracking-wider shrink-0 font-medium">
              Orden:
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="delivery">Fecha de Entrega (Próxima)</option>
              <option value="priority">Prioridad Más Alta</option>
              <option value="date_desc">Ingreso Más Reciente</option>
            </select>
          </div>
        </div>
      </div>

      {/* Orders Table Container */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Órdenes de Producción ({filteredOrders.length})
            </h3>
            <span className="text-xs text-slate-500">
              {filteredOrders.length === orders.length ? 'Todas las órdenes' : 'Filtradas'}
            </span>
          </div>
          <div className="text-xs text-slate-400">
            Haz clic en una fila para ver el detalle de estaciones y bitácora
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-3">
            <Layers className="w-12 h-12 text-slate-600 mx-auto" />
            <h4 className="text-base font-semibold text-slate-300">
              No se encontraron órdenes con los filtros seleccionados
            </h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Intenta borrar el término de búsqueda o restablecer los filtros de estado y etapa.
            </p>
            <button
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('all');
                setStageFilter('all');
                setPriorityFilter('all');
              }}
              className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg"
            >
              Restablecer Filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-300 font-bold">
                  <th className="py-3 px-3 w-24">Prioridad</th>
                  <th className="py-3 px-3 w-36">Fecha de Entrega</th>
                  <th className="py-3 px-3 w-28">Cód. Ítem</th>
                  <th className="py-3 px-3 w-28">OC</th>
                  <th className="py-3 px-3 w-28">OP</th>
                  <th className="py-3 px-4 min-w-[150px]">Cliente</th>
                  <th className="py-3 px-4 min-w-[190px]">Ítem</th>
                  <th className="py-3 px-3 w-28 text-right">Saldo</th>
                  {perms.canViewPrices && (
                    <th className="py-3 px-3 w-32 text-right">Precio Total</th>
                  )}
                  <th className="py-3 px-3 w-44">Etapa Actual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs text-slate-200">
                {filteredOrders.map((order) => {
                  const isExpanded = expandedOrderId === order.id;
                  const currentStageDef = PRINTING_STAGES.find((s) => s.id === order.currentStageId);
                  const currentStageData = order.stages.find((s) => s.id === order.currentStageId);
                  const isInFinishing = order.stages.find((s) => s.id === 'printing')?.status === 'completed';
                  const completedFinishingCount = order.stages.filter((s) => s.id !== 'printing' && s.status === 'completed').length;
                  const completedStagesCount = order.stages.filter((s) => s.status === 'completed').length;
                  const progressPct = Math.round((completedFinishingCount / FINISHING_STAGES.length) * 100);

                  return (
                    <React.Fragment key={order.id}>
                      <tr
                        onClick={() => toggleExpand(order.id)}
                        className={`group hover:bg-slate-800/40 cursor-pointer transition-colors ${
                          isExpanded ? 'bg-slate-800/30' : ''
                        }`}
                      >
                        {/* 1. Prioridad: Insignia visual interactiva con cálculo automático */}
                        <td className="py-3.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <PriorityBadge
                            priority={order.priority}
                            priorityMode={order.priorityMode || 'auto'}
                            deliveryDate={order.deliveryDate}
                            orderId={order.id}
                            size="sm"
                            interactive={perms.canChangePriority}
                            onUpdatePriority={(newP, newMode) => {
                              if (onUpdatePriority) {
                                onUpdatePriority(order.id, newP, newMode);
                              }
                            }}
                          />
                        </td>

                        {/* 2. Fecha de Entrega (Segunda columna, letra grande legible) */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {getDeliveryStatus(order.deliveryDate, order.status)}
                        </td>

                        {/* 3. Cód. Ítem */}
                        <td className="py-3.5 px-3 whitespace-nowrap font-mono text-xs">
                          {order.itemCode ? (
                            <span className="font-bold text-amber-300 bg-amber-950/40 border border-amber-800/60 px-1.5 py-0.5 rounded">
                              {order.itemCode}
                            </span>
                          ) : (
                            <span className="text-slate-600 italic">—</span>
                          )}
                        </td>

                        {/* 4. OC (Orden de Compra) */}
                        <td
                          className="py-3.5 px-3 whitespace-nowrap font-mono text-xs"
                          onClick={(e) => {
                            if (editingOcOrderId === order.id) {
                              e.stopPropagation();
                            }
                          }}
                        >
                          {editingOcOrderId === order.id ? (
                            <div
                              className="flex items-center space-x-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={editingOcValue}
                                onChange={(e) => setEditingOcValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditOc(order.id);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancelEditOc();
                                  }
                                }}
                                placeholder="N° OC..."
                                autoFocus
                                className="w-24 bg-slate-950 border border-indigo-500 rounded px-1.5 py-0.5 text-xs font-mono text-indigo-200 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={(e) => handleSaveEditOc(order.id, e)}
                                className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                                title="Guardar OC"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleCancelEditOc(e)}
                                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                                title="Cancelar"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : order.purchaseOrder ? (
                            perms.canEditOrders && onUpdatePurchaseOrder ? (
                              <button
                                type="button"
                                onClick={(e) => handleStartEditOc(order, e)}
                                className="group/oc inline-flex items-center space-x-1 font-bold text-indigo-300 bg-indigo-950/50 hover:bg-indigo-900/60 border border-indigo-800/70 hover:border-indigo-500 px-1.5 py-0.5 rounded transition-colors"
                                title="Clic para editar OC"
                              >
                                <span>{order.purchaseOrder}</span>
                                <Edit className="w-2.5 h-2.5 text-indigo-400 opacity-50 group-hover/oc:opacity-100" />
                              </button>
                            ) : (
                              <span className="font-bold text-indigo-300 bg-indigo-950/50 border border-indigo-800/70 px-1.5 py-0.5 rounded">
                                {order.purchaseOrder}
                              </span>
                            )
                          ) : perms.canEditOrders && onUpdatePurchaseOrder ? (
                            <button
                              type="button"
                              onClick={(e) => handleStartEditOc(order, e)}
                              className="inline-flex items-center space-x-1 text-[11px] font-semibold text-indigo-300/80 hover:text-indigo-200 bg-indigo-950/30 hover:bg-indigo-950/60 border border-dashed border-indigo-700/70 hover:border-indigo-500 px-1.5 py-0.5 rounded transition-colors"
                              title="Agregar OC a esta orden"
                            >
                              <span>+ OC</span>
                            </button>
                          ) : (
                            <span className="text-slate-600 italic">—</span>
                          )}
                        </td>

                        {/* 5. OP (Excel) */}
                        <td className="py-3.5 px-3 whitespace-nowrap font-mono font-bold text-cyan-400 text-xs">
                          <div className="flex items-center space-x-1.5">
                            <span>{order.id}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3 h-3 text-cyan-400 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3 h-3 text-slate-500 opacity-60 group-hover:opacity-100 shrink-0" />
                            )}
                          </div>
                          {order.inRevision && (
                            <span
                              className="mt-1 mr-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-amber-200 bg-amber-950/90 border border-amber-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.inRevisionAt
                                  ? `Marcado por ${order.inRevisionBy || 'Acabados'} el ${new Date(order.inRevisionAt).toLocaleString()}`
                                  : 'En Revisión'
                              }
                            >
                              <Eye className="w-2.5 h-2.5 text-amber-300" />
                              <span>En Revisión</span>
                            </span>
                          )}
                          {order.inDieCut && (
                            <span
                              className="mt-1 mr-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.inDieCutAt
                                  ? `Marcado por ${order.inDieCutBy || 'Acabados'} el ${new Date(order.inDieCutAt).toLocaleString()}`
                                  : 'En Troquelado'
                              }
                            >
                              <Scissors className="w-2.5 h-2.5 text-indigo-300" />
                              <span>En Troquelado</span>
                            </span>
                          )}
                          {order.inThreading && (
                            <span
                              className="mt-1 mr-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.inThreadingAt
                                  ? `Marcado por ${order.inThreadingBy || 'Acabados'} el ${new Date(order.inThreadingAt).toLocaleString()}`
                                  : 'En Enhebrado'
                              }
                            >
                              <Link2 className="w-2.5 h-2.5 text-fuchsia-300" />
                              <span>En Enhebrado</span>
                            </span>
                          )}
                          {order.inMounting && (
                            <span
                              className="mt-1 mr-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-teal-200 bg-teal-950/90 border border-teal-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.inMountingAt
                                  ? `Marcado por ${order.inMountingBy || 'Acabados'} el ${new Date(order.inMountingAt).toLocaleString()}`
                                  : 'En Contraplacado'
                              }
                            >
                              <Layers className="w-2.5 h-2.5 text-teal-300" />
                              <span>En Contraplacado</span>
                            </span>
                          )}
                          {order.inSpotUv && (
                            <span
                              className="mt-1 mr-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-lime-200 bg-lime-950/90 border border-lime-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.inSpotUvAt
                                  ? `Marcado por ${order.inSpotUvBy || 'Acabados'} el ${new Date(order.inSpotUvAt).toLocaleString()}`
                                  : 'En UV Sectorizado'
                              }
                            >
                              <Sun className="w-2.5 h-2.5 text-lime-300" />
                              <span>En UV Sectorizado</span>
                            </span>
                          )}
                          {order.inLaminating && (
                            <span
                              className="mt-1 mr-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-orange-200 bg-orange-950/90 border border-orange-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.inLaminatingAt
                                  ? `Marcado por ${order.inLaminatingBy || 'Acabados'} el ${new Date(order.inLaminatingAt).toLocaleString()}`
                                  : 'En Plastificado'
                              }
                            >
                              <Shield className="w-2.5 h-2.5 text-orange-300" />
                              <span>En Plastificado</span>
                            </span>
                          )}
                          {order.inFoils && (
                            <span
                              className="mt-1 mr-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.inFoilsAt
                                  ? `Marcado por ${order.inFoilsBy || 'Acabados'} el ${new Date(order.inFoilsAt).toLocaleString()}`
                                  : 'En Foils'
                              }
                            >
                              <Sparkles className="w-2.5 h-2.5 text-yellow-300" />
                              <span>En Foils</span>
                            </span>
                          )}
                          {order.readyForAudit && (
                            <span
                              className="mt-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-violet-200 bg-violet-950/90 border border-violet-600/80 px-1.5 py-0.5 rounded"
                              title={
                                order.readyForAuditAt
                                  ? `Marcado por ${order.readyForAuditBy || 'Acabados'} el ${new Date(order.readyForAuditAt).toLocaleString()}`
                                  : 'Listo para Auditoría'
                              }
                            >
                              <ClipboardCheck className="w-2.5 h-2.5 text-violet-300" />
                              <span>Listo Auditoría</span>
                            </span>
                          )}
                          {order.readyForDelivery && (
                            <span
                              className="mt-1 ml-1 inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-sky-200 bg-sky-950/90 border border-sky-500/80 px-1.5 py-0.5 rounded"
                              title={
                                order.readyForDeliveryAt
                                  ? `Marcado por ${order.readyForDeliveryBy || 'Acabados'} el ${new Date(order.readyForDeliveryAt).toLocaleString()}`
                                  : 'Listo por Entregar'
                              }
                            >
                              <Truck className="w-2.5 h-2.5 text-sky-300" />
                              <span>Listo por Entregar</span>
                            </span>
                          )}
                        </td>

                        {/* 5. Cliente (Excel) */}
                        <td className="py-3.5 px-4 font-semibold text-white">
                          <div className="line-clamp-1 text-sm">{order.client}</div>
                        </td>

                        {/* 6. Ítem (Excel) */}
                        <td className="py-3.5 px-4 max-w-sm">
                          <div className="font-bold text-slate-100 line-clamp-1 group-hover:text-cyan-300 transition-colors">
                            {order.jobName || order.productType}
                          </div>
                          {order.paper && order.paper !== 'Papel Estándar' && order.paper !== 'Material Estándar' && (
                            <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                              <span className="truncate max-w-[220px]" title={`Material: ${order.paper}`}>
                                <span className="text-slate-500">Material:</span> {order.paper}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* 7. Saldo */}
                        <td className="py-3.5 px-3 whitespace-nowrap text-right">
                          <span className="font-mono font-bold text-cyan-300 text-xs">
                            {formatQuantity(order.quantity)}
                          </span>
                        </td>

                        {/* Precio Total (Solo para canViewPrices, ej. Gerente) */}
                        {perms.canViewPrices && (
                          <td className="py-3.5 px-3 whitespace-nowrap text-right">
                            <div className="font-mono font-bold text-emerald-400 text-xs">
                              {order.currency === 'S/' ? '$' : (order.currency || '$')}{' '}
                              {(order.totalPrice || (order.unitPrice ? order.unitPrice * order.quantity : 0)).toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2
                              })}
                            </div>
                          </td>
                        )}

                        {/* 7. Etapa Actual (Espacio Reducido y Limpio) */}
                        <td className="py-3.5 px-3 w-44 max-w-[185px]">
                          <div className="flex items-center justify-between mb-1 gap-1">
                            <span
                              className="text-xs font-bold text-white truncate max-w-[105px]"
                              title={currentStageDef?.name}
                            >
                              {currentStageDef?.shortName || currentStageDef?.name || order.currentStageId}
                            </span>
                            {getStatusBadge(order.status)}
                          </div>

                          {/* Mini Progress Bar with 9 finishing segments */}
                          <div className="flex items-center space-x-1.5 mb-1">
                            <div className="flex-1 bg-slate-800 rounded-full h-1.5 overflow-hidden flex">
                              {FINISHING_STAGES.map((stageDef) => {
                                const st = order.stages.find((s) => s.id === stageDef.id);
                                const isCompleted = st?.status === 'completed';
                                const isInProgress = st?.status === 'in_progress';
                                const isBlocked = st?.status === 'blocked';
                                return (
                                  <div
                                    key={stageDef.id}
                                    title={`${stageDef.name}: ${isCompleted ? 'Completado' : isInProgress ? 'En Proceso' : 'Pendiente'}`}
                                    className={`flex-1 border-r border-slate-950 last:border-0 ${
                                      isCompleted
                                        ? 'bg-emerald-500'
                                        : isInProgress
                                        ? 'bg-amber-400 animate-pulse'
                                        : isBlocked
                                        ? 'bg-rose-500'
                                        : 'bg-slate-800'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                            <span className="font-mono text-[10px] text-cyan-400 font-semibold shrink-0" title="Acabados completados de 9">
                              {completedFinishingCount}/9
                            </span>
                          </div>

                          {/* Quick stage & delivered actions */}
                          <div className="flex items-center space-x-2">
                            {perms.canUpdateStages && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenStageModal(order, order.currentStageId);
                                }}
                                className="text-[10px] text-slate-400 hover:text-cyan-300 font-medium flex items-center space-x-1 transition-colors"
                              >
                                <Wrench className="w-2.5 h-2.5 text-cyan-400 shrink-0" />
                                <span className="truncate">Actualizar</span>
                              </button>
                            )}
                            {isInFinishing && (perms.canUpdateStages || perms.canEditOrders) && onMarkDelivered && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMarkDelivered(order.id);
                                }}
                                className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center space-x-1 transition-colors shadow-sm"
                                title="Marcar OP como Entregada y eliminarla de la lista"
                              >
                                <PackageCheck className="w-2.5 h-2.5 shrink-0" />
                                <span>Entregado</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Row with Stage details & History */}
                      {isExpanded && (
                        <tr className="bg-slate-950/70 border-b border-slate-800/80">
                          <td colSpan={perms.canViewPrices ? 10 : 9} className="p-5">
                            <div className="space-y-4">
                              {/* Job Specs bar (Formato y Tintas eliminados) */}
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3 bg-slate-900 rounded-xl border border-slate-800 text-xs">
                                <div>
                                  <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                                    Orden de Compra (OC):
                                  </span>
                                  <span className="text-indigo-300 font-mono font-bold text-sm">
                                    {order.purchaseOrder || 'No asignada'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                                    Código del Ítem / SKU:
                                  </span>
                                  <span className="text-amber-300 font-mono font-bold text-sm">
                                    {order.itemCode || 'No asignado'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                                    Material (Excel):
                                  </span>
                                  <span className="text-slate-200 font-semibold truncate block" title={order.paper}>
                                    {order.paper || 'No especificado'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                                    Fecha de Creación:
                                  </span>
                                  <span className="text-slate-200 font-mono text-[11px]">
                                    {new Date(order.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                                    Instrucciones Especiales:
                                  </span>
                                  <span className="text-amber-300 font-medium line-clamp-1">
                                    {order.specialInstructions || 'Ninguna especificada'}
                                  </span>
                                </div>
                              </div>

                              {/* Espacio de comentario para procesos de acabados cargados del Excel */}
                              <div className="p-3 bg-slate-900/90 rounded-xl border border-cyan-900/60 text-xs">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 flex items-center space-x-1.5 mb-1">
                                  <MessageSquare className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                  <span>Comentario — Procesos de Acabados (Excel):</span>
                                </span>
                                <p
                                  className={`text-xs leading-relaxed whitespace-pre-line ${
                                    order.finishingDetails ? 'text-slate-100 font-medium' : 'text-slate-500 italic'
                                  }`}
                                >
                                  {order.finishingDetails || 'Sin comentario de acabados cargado del Excel.'}
                                </p>
                              </div>

                              {/* Commercial Financial Block for Users with canViewPrices (Gerencia Fernando) */}
                              {perms.canViewPrices && (
                                <div className="p-3.5 bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-950 rounded-xl border border-emerald-800/70 flex flex-wrap items-center justify-between gap-4 text-xs">
                                  <div className="flex items-center space-x-2.5">
                                    <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold font-mono">
                                      $
                                    </div>
                                    <div>
                                      <div className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">
                                        Supervisión Gerencial — Monto y Facturación de la OP
                                      </div>
                                      <div className="text-slate-300 text-xs">
                                        Cliente: <strong>{order.client}</strong> · Saldo: <strong>{formatQuantity(order.quantity)}</strong>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center space-x-6">
                                    <div>
                                      <span className="text-[10px] uppercase text-emerald-400 block font-bold">Monto Total Facturación:</span>
                                      <span className="font-mono font-extrabold text-emerald-300 text-base">
                                        {order.currency === 'S/' ? '$' : (order.currency || '$')}{' '}
                                        {(order.totalPrice || (order.unitPrice ? order.unitPrice * order.quantity : 0)).toLocaleString(undefined, {
                                          minimumFractionDigits: 2,
                                          maximumFractionDigits: 2
                                        })}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Action Footer for this Order */}
                              <div className="flex flex-wrap items-center justify-between pt-2 border-t border-slate-800 text-xs">
                                <div className="text-slate-400 text-[11px]">
                                  {order.history && order.history.length > 0 && (
                                    <span>
                                      Último evento: <strong>{order.history[0].action}</strong> ({order.history[0].userName}) hace{' '}
                                      {Math.round(
                                        (Date.now() - new Date(order.history[0].timestamp).getTime()) / 60000
                                      )}{' '}
                                      minutos
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center space-x-2">
                                  {perms.canEditOrders && (
                                    <button
                                      onClick={() => onOpenEditModal(order)}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center space-x-1.5 transition-colors"
                                      title="Editar datos de la OP"
                                    >
                                      <Edit className="w-3.5 h-3.5 text-amber-400" />
                                      <span>Editar OP</span>
                                    </button>
                                  )}
                                  {perms.canDeleteOrders && (
                                    <button
                                      onClick={() => {
                                        if (confirm(`¿Eliminar la orden ${order.id} (${order.jobName})?`)) {
                                          onDeleteOrder(order.id);
                                        }
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 text-xs font-semibold flex items-center space-x-1.5 transition-colors"
                                      title="Eliminar OP"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Eliminar</span>
                                    </button>
                                  )}
                                  {perms.canUpdateStages && (
                                    <button
                                      onClick={() => onQuickAdvance(order)}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center space-x-1.5 transition-colors shadow-sm"
                                    >
                                      <span>Avanzar Siguiente Estación</span>
                                      <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {isInFinishing && (perms.canUpdateStages || perms.canEditOrders) && onMarkDelivered && (
                                    <button
                                      type="button"
                                      onClick={() => onMarkDelivered(order.id)}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-colors shadow-sm"
                                      title="Marcar OP como Entregada y eliminarla de la lista"
                                    >
                                      <PackageCheck className="w-3.5 h-3.5" />
                                      <span>Entregado</span>
                                    </button>
                                  )}
                                  <button
                                    onClick={() => onOpenTravelerModal(order)}
                                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center space-x-1.5 transition-colors"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-cyan-400" />
                                    <span>Hoja de Ruta (Imprimir)</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
