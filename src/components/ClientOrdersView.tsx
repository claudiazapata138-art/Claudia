import React, { useState, useMemo } from 'react';
import {
  Search,
  Building2,
  Download,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Play,
  Pause,
  ChevronDown,
  ChevronUp,
  Printer,
  Layers,
  ClipboardCheck,
  MessageSquare,
  Calendar,
  Package,
  ChevronsDownUp,
  ChevronsUpDown,
  Truck,
  Eye,
  Scissors,
  Link2,
  Sun,
  Shield,
  Sparkles
} from 'lucide-react';
import { ProductionOrder, OrderOverallStatus, UserAccount } from '../types';
import { PRINTING_STAGES, FINISHING_STAGES } from '../data/initialData';
import { exportOrdersToExcel } from '../services/excelService';
import { PriorityBadge } from './PriorityBadge';
import { formatQuantity } from '../utils/numberUtils';

interface ClientOrdersViewProps {
  orders: ProductionOrder[];
  currentUser?: UserAccount | null;
  onOpenTravelerModal: (order: ProductionOrder) => void;
}

interface ClientGroup {
  clientKey: string;
  clientName: string;
  orders: ProductionOrder[];
  nearestDeliveryMs: number;
  urgentCount: number;
  inProgressCount: number;
  completedCount: number;
  readyForAuditCount: number;
  readyForDeliveryCount: number;
  inRevisionCount: number;
  inDieCutCount: number;
  inThreadingCount: number;
  inMountingCount: number;
  inSpotUvCount: number;
  inLaminatingCount: number;
  inFoilsCount: number;
  totalQuantity: number;
}

export const ClientOrdersView: React.FC<ClientOrdersViewProps> = ({
  orders,
  onOpenTravelerModal
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClient, setSelectedClient] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [clientSort, setClientSort] = useState<'delivery' | 'count' | 'alpha'>('delivery');
  const [collapsedClients, setCollapsedClients] = useState<Record<string, boolean>>({});
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Active non-delivered orders
  const activeOrders = useMemo(() => {
    return orders.filter((o) => o.status !== 'entregada');
  }, [orders]);

  // Unique client directory sorted alphabetically for the selector
  const clientOptions = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    activeOrders.forEach((o) => {
      const rawName = (o.client || 'Sin Cliente').trim() || 'Sin Cliente';
      const key = rawName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { name: rawName, count: 1 });
      }
    });
    return Array.from(map.entries())
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [activeOrders]);

  // Apply search & filters
  const filteredOrders = useMemo(() => {
    return activeOrders.filter((o) => {
      const clientName = (o.client || 'Sin Cliente').trim() || 'Sin Cliente';
      const clientKey = clientName.toLowerCase();

      if (selectedClient !== 'all' && clientKey !== selectedClient) {
        return false;
      }

      if (statusFilter === 'ready_audit') {
        if (!o.readyForAudit) return false;
      } else if (statusFilter === 'ready_delivery') {
        if (!o.readyForDelivery) return false;
      } else if (statusFilter === 'in_revision') {
        if (!o.inRevision) return false;
      } else if (statusFilter === 'in_die_cut') {
        if (!o.inDieCut) return false;
      } else if (statusFilter === 'in_threading') {
        if (!o.inThreading) return false;
      } else if (statusFilter === 'in_mounting') {
        if (!o.inMounting) return false;
      } else if (statusFilter === 'in_spot_uv') {
        if (!o.inSpotUv) return false;
      } else if (statusFilter === 'in_laminating') {
        if (!o.inLaminating) return false;
      } else if (statusFilter === 'in_foils') {
        if (!o.inFoils) return false;
      } else if (statusFilter !== 'all' && o.status !== statusFilter) {
        return false;
      }

      if (searchTerm.trim()) {
        const term = searchTerm.trim().toLowerCase();
        const matches =
          clientName.toLowerCase().includes(term) ||
          o.id.toLowerCase().includes(term) ||
          (o.purchaseOrder && o.purchaseOrder.toLowerCase().includes(term)) ||
          (o.itemCode && o.itemCode.toLowerCase().includes(term)) ||
          o.jobName.toLowerCase().includes(term) ||
          (o.paper && o.paper.toLowerCase().includes(term)) ||
          (o.productType && o.productType.toLowerCase().includes(term));
        if (!matches) return false;
      }

      return true;
    });
  }, [activeOrders, selectedClient, statusFilter, searchTerm]);

  // Group filtered orders by client
  const clientGroups = useMemo<ClientGroup[]>(() => {
    const grouped = new Map<string, ClientGroup>();

    filteredOrders.forEach((order) => {
      const displayName = (order.client || 'Sin Cliente').trim() || 'Sin Cliente';
      const key = displayName.toLowerCase();
      const deliveryMs = new Date(order.deliveryDate).getTime();

      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          clientKey: key,
          clientName: displayName,
          orders: [order],
          nearestDeliveryMs: Number.isNaN(deliveryMs) ? Number.MAX_SAFE_INTEGER : deliveryMs,
          urgentCount: order.priority === 'urgente' && order.status !== 'finalizada' ? 1 : 0,
          inProgressCount: order.status === 'en_proceso' ? 1 : 0,
          completedCount: order.status === 'finalizada' ? 1 : 0,
          readyForAuditCount: order.readyForAudit ? 1 : 0,
          readyForDeliveryCount: order.readyForDelivery ? 1 : 0,
          inRevisionCount: order.inRevision ? 1 : 0,
          inDieCutCount: order.inDieCut ? 1 : 0,
          inThreadingCount: order.inThreading ? 1 : 0,
          inMountingCount: order.inMounting ? 1 : 0,
          inSpotUvCount: order.inSpotUv ? 1 : 0,
          inLaminatingCount: order.inLaminating ? 1 : 0,
          inFoilsCount: order.inFoils ? 1 : 0,
          totalQuantity: order.quantity || 0
        });
      } else {
        existing.orders.push(order);
        if (!Number.isNaN(deliveryMs) && deliveryMs < existing.nearestDeliveryMs) {
          existing.nearestDeliveryMs = deliveryMs;
        }
        if (order.priority === 'urgente' && order.status !== 'finalizada') {
          existing.urgentCount += 1;
        }
        if (order.status === 'en_proceso') {
          existing.inProgressCount += 1;
        }
        if (order.status === 'finalizada') {
          existing.completedCount += 1;
        }
        if (order.readyForAudit) {
          existing.readyForAuditCount += 1;
        }
        if (order.readyForDelivery) {
          existing.readyForDeliveryCount += 1;
        }
        if (order.inRevision) {
          existing.inRevisionCount += 1;
        }
        if (order.inDieCut) {
          existing.inDieCutCount += 1;
        }
        if (order.inThreading) {
          existing.inThreadingCount += 1;
        }
        if (order.inMounting) {
          existing.inMountingCount += 1;
        }
        if (order.inSpotUv) {
          existing.inSpotUvCount += 1;
        }
        if (order.inLaminating) {
          existing.inLaminatingCount += 1;
        }
        if (order.inFoils) {
          existing.inFoilsCount += 1;
        }
        existing.totalQuantity += order.quantity || 0;
      }
    });

    const list = Array.from(grouped.values()).map((group) => ({
      ...group,
      orders: [...group.orders].sort(
        (a, b) => new Date(a.deliveryDate).getTime() - new Date(b.deliveryDate).getTime()
      )
    }));

    return list.sort((a, b) => {
      if (clientSort === 'count') {
        if (b.orders.length !== a.orders.length) return b.orders.length - a.orders.length;
        return a.clientName.localeCompare(b.clientName, 'es');
      }
      if (clientSort === 'alpha') {
        return a.clientName.localeCompare(b.clientName, 'es');
      }
      if (a.nearestDeliveryMs !== b.nearestDeliveryMs) {
        return a.nearestDeliveryMs - b.nearestDeliveryMs;
      }
      return a.clientName.localeCompare(b.clientName, 'es');
    });
  }, [filteredOrders, clientSort]);

  const summaryStats = useMemo(() => {
    const clients = clientGroups.length;
    const totalOps = filteredOrders.length;
    const urgent = filteredOrders.filter(
      (o) => o.priority === 'urgente' && o.status !== 'finalizada'
    ).length;
    const readyForAudit = filteredOrders.filter((o) => o.readyForAudit).length;
    return { clients, totalOps, urgent, readyForAudit };
  }, [clientGroups, filteredOrders]);

  const toggleClientCollapse = (clientKey: string) => {
    setCollapsedClients((prev) => ({
      ...prev,
      [clientKey]: !prev[clientKey]
    }));
  };

  const expandAllClients = () => {
    setCollapsedClients({});
  };

  const collapseAllClients = () => {
    const next: Record<string, boolean> = {};
    clientGroups.forEach((g) => {
      next[g.clientKey] = true;
    });
    setCollapsedClients(next);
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
          <span className="text-emerald-400 text-sm font-black font-mono tracking-tight">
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
          <span className="text-rose-400 font-black text-sm font-mono tracking-tight flex items-center space-x-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-500 animate-pulse" />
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
          <span className="text-amber-300 font-black text-sm font-mono tracking-tight flex items-center space-x-1">
            <Clock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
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
        <span className="text-white text-sm font-black font-mono tracking-tight">
          {delivery.toLocaleDateString()}
        </span>
        <span className="text-[11px] text-slate-400 font-semibold">
          {diffDays === 1 ? 'Mañana' : `En ${diffDays} días`}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Sales Header Banner */}
      <div className="p-3.5 bg-cyan-950/40 border border-cyan-800/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-cyan-200 shadow-sm">
        <div className="flex items-center space-x-2.5">
          <Building2 className="w-4 h-4 text-cyan-400 shrink-0" />
          <div>
            <span className="font-bold text-white">Ventas — Órdenes Agrupadas por Cliente:</span>{' '}
            <span className="text-cyan-200/90">
              Consulta el estado de producción, acabados y fechas de entrega organizadas por cada cliente.
            </span>
          </div>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-900/80 border border-cyan-700/80 text-cyan-300 font-mono font-bold shrink-0 self-start sm:self-auto">
          Seguimiento Comercial
        </span>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
            Clientes Activos
          </div>
          <div className="text-2xl font-extrabold text-white font-mono mt-1">
            {summaryStats.clients}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            OPs en Cartera
          </div>
          <div className="text-2xl font-extrabold text-cyan-300 font-mono mt-1">
            {summaryStats.totalOps}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
            Urgentes Activas
          </div>
          <div className="text-2xl font-extrabold text-rose-400 font-mono mt-1">
            {summaryStats.urgent}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-400">
            Listas para Auditoría
          </div>
          <div className="text-2xl font-extrabold text-violet-300 font-mono mt-1">
            {summaryStats.readyForAudit}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-cyan-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por cliente, OP, código de ítem o trabajo..."
              className="w-full pl-9 pr-20 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-xs text-cyan-400 hover:text-white"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={expandAllClients}
              className="flex items-center space-x-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-colors"
              title="Expandir todos los clientes"
            >
              <ChevronsUpDown className="w-3.5 h-3.5 text-cyan-400" />
              <span>Expandir Todos</span>
            </button>

            <button
              type="button"
              onClick={collapseAllClients}
              className="flex items-center space-x-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-colors"
              title="Contraer todos los clientes"
            >
              <ChevronsDownUp className="w-3.5 h-3.5 text-slate-400" />
              <span>Contraer Todos</span>
            </button>

            <button
              type="button"
              onClick={() => exportOrdersToExcel(filteredOrders)}
              disabled={filteredOrders.length === 0}
              className="flex items-center space-x-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-colors"
              title="Exportar órdenes visibles a archivo Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Exportar Excel</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800/80 text-xs">
          {/* Client Dropdown */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase tracking-wider shrink-0 font-medium">
              Cliente:
            </span>
            <select
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="all">Todos los clientes ({clientOptions.length})</option>
              {clientOptions.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>

          {/* Status Dropdown */}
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
              <option value="in_revision">En Revisión</option>
              <option value="in_die_cut">En Troquelado</option>
              <option value="in_threading">En Enhebrado</option>
              <option value="in_mounting">En Contraplacado</option>
              <option value="in_spot_uv">En UV Sectorizado</option>
              <option value="in_laminating">En Plastificado</option>
              <option value="in_foils">En Foils</option>
              <option value="ready_audit">Listo para Auditoría</option>
              <option value="ready_delivery">Listo por Entregar</option>
            </select>
          </div>

          {/* Client Sort Dropdown */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 text-[11px] uppercase tracking-wider shrink-0 font-medium">
              Ordenar Clientes:
            </span>
            <select
              value={clientSort}
              onChange={(e) => setClientSort(e.target.value as 'delivery' | 'count' | 'alpha')}
              className="w-full bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              <option value="delivery">Entrega Más Próxima</option>
              <option value="count">Mayor Cantidad de OPs</option>
              <option value="alpha">Nombre (A - Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Client Groups */}
      {clientGroups.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400 space-y-3">
          <Layers className="w-12 h-12 text-slate-600 mx-auto" />
          <h4 className="text-base font-semibold text-slate-300">
            No se encontraron clientes u órdenes con los filtros seleccionados
          </h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Prueba borrando el buscador o seleccionando todos los clientes y estados.
          </p>
          <button
            onClick={() => {
              setSearchTerm('');
              setSelectedClient('all');
              setStatusFilter('all');
            }}
            className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg"
          >
            Restablecer Filtros
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {clientGroups.map((group) => {
            const isCollapsed = Boolean(collapsedClients[group.clientKey]);
            const nextDeliveryDate =
              group.nearestDeliveryMs !== Number.MAX_SAFE_INTEGER
                ? new Date(group.nearestDeliveryMs)
                : null;
            const isNextOverdue =
              nextDeliveryDate !== null &&
              Math.ceil((nextDeliveryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) < 0;

            return (
              <div
                key={group.clientKey}
                className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden"
              >
                {/* Client Group Header */}
                <div
                  onClick={() => toggleClientCollapse(group.clientKey)}
                  className="p-3 sm:p-4 bg-slate-950/70 hover:bg-slate-900/90 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-cyan-700 to-indigo-700 flex items-center justify-center text-sm font-extrabold text-white shadow shrink-0">
                      {group.clientName.substring(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-white truncate">{group.clientName}</h3>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-cyan-950 text-cyan-300 border border-cyan-800/80 shrink-0">
                          {group.orders.length} {group.orders.length === 1 ? 'OP' : 'OPs'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 mt-0.5">
                        <span className="flex items-center space-x-1">
                          <Package className="w-3 h-3 text-cyan-400" />
                          <span>Saldo total: {formatQuantity(group.totalQuantity)}</span>
                        </span>
                        {nextDeliveryDate && (
                          <span
                            className={`flex items-center space-x-1 font-medium ${
                              isNextOverdue ? 'text-rose-400' : 'text-slate-300'
                            }`}
                          >
                            <Calendar className="w-3 h-3" />
                            <span>Próxima entrega: {nextDeliveryDate.toLocaleDateString()}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {group.inProgressCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-cyan-950/80 text-cyan-300 border border-cyan-800">
                        {group.inProgressCount} en proceso
                      </span>
                    )}
                    {group.urgentCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-950 text-rose-300 border border-rose-800">
                        {group.urgentCount} urgente{group.urgentCount > 1 ? 's' : ''}
                      </span>
                    )}
                    {group.inRevisionCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-200 border border-amber-600 flex items-center space-x-1">
                        <Eye className="w-3 h-3 text-amber-300" />
                        <span>{group.inRevisionCount} en revisión</span>
                      </span>
                    )}
                    {group.inDieCutCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-950 text-indigo-200 border border-indigo-600 flex items-center space-x-1">
                        <Scissors className="w-3 h-3 text-indigo-300" />
                        <span>{group.inDieCutCount} en troquelado</span>
                      </span>
                    )}
                    {group.inThreadingCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-fuchsia-950 text-fuchsia-200 border border-fuchsia-600 flex items-center space-x-1">
                        <Link2 className="w-3 h-3 text-fuchsia-300" />
                        <span>{group.inThreadingCount} en enhebrado</span>
                      </span>
                    )}
                    {group.inMountingCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-950 text-teal-200 border border-teal-600 flex items-center space-x-1">
                        <Layers className="w-3 h-3 text-teal-300" />
                        <span>{group.inMountingCount} en contraplacado</span>
                      </span>
                    )}
                    {group.inSpotUvCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-lime-950 text-lime-200 border border-lime-600 flex items-center space-x-1">
                        <Sun className="w-3 h-3 text-lime-300" />
                        <span>{group.inSpotUvCount} en UV sectorizado</span>
                      </span>
                    )}
                    {group.inLaminatingCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-950 text-orange-200 border border-orange-600 flex items-center space-x-1">
                        <Shield className="w-3 h-3 text-orange-300" />
                        <span>{group.inLaminatingCount} en plastificado</span>
                      </span>
                    )}
                    {group.inFoilsCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-950 text-yellow-200 border border-yellow-600 flex items-center space-x-1">
                        <Sparkles className="w-3 h-3 text-yellow-300" />
                        <span>{group.inFoilsCount} en foils</span>
                      </span>
                    )}
                    {group.readyForAuditCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-violet-950 text-violet-200 border border-violet-700 flex items-center space-x-1">
                        <ClipboardCheck className="w-3 h-3 text-violet-300" />
                        <span>{group.readyForAuditCount} auditoría</span>
                      </span>
                    )}
                    {group.readyForDeliveryCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-950 text-sky-200 border border-sky-600 flex items-center space-x-1">
                        <Truck className="w-3 h-3 text-sky-300" />
                        <span>{group.readyForDeliveryCount} por entregar</span>
                      </span>
                    )}
                    {group.completedCount > 0 && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-800">
                        {group.completedCount} finalizada{group.completedCount > 1 ? 's' : ''}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        exportOrdersToExcel(group.orders);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold flex items-center space-x-1 transition-colors"
                      title={`Exportar OPs de ${group.clientName} a Excel`}
                    >
                      <Download className="w-3 h-3 text-emerald-400" />
                      <span>Excel</span>
                    </button>

                    <span className="p-1 text-slate-400">
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronUp className="w-4 h-4" />
                      )}
                    </span>
                  </div>
                </div>

                {/* Orders Table / Mobile Cards for this Client */}
                {!isCollapsed && (
                  <>
                    {/* Mobile Cards (< md) */}
                    <div className="md:hidden divide-y divide-slate-800/70">
                      {group.orders.map((order) => {
                        const isExpanded = expandedOrderId === order.id;
                        const currentStageDef = PRINTING_STAGES.find(
                          (s) => s.id === order.currentStageId
                        );
                        const completedFinishingCount = order.stages.filter(
                          (s) => s.id !== 'printing' && s.status === 'completed'
                        ).length;

                        return (
                          <div
                            key={order.id}
                            onClick={() =>
                              setExpandedOrderId((prev) =>
                                prev === order.id ? null : order.id
                              )
                            }
                            className={`p-3 space-y-2 transition-colors ${isExpanded ? 'bg-slate-800/30' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className="font-mono tabular-nums font-bold text-cyan-400 bg-cyan-950/70 border border-cyan-800/60 px-2 py-0.5 rounded text-xs">
                                  {order.id}
                                </span>
                                {order.itemCode && (
                                  <span className="font-mono tabular-nums text-[10px] font-bold text-amber-300 bg-amber-950/40 border border-amber-800/60 px-1.5 py-0.5 rounded">
                                    {order.itemCode}
                                  </span>
                                )}
                                <PriorityBadge
                                  priority={order.priority}
                                  priorityMode={order.priorityMode || 'auto'}
                                  deliveryDate={order.deliveryDate}
                                  orderId={order.id}
                                  size="sm"
                                  interactive={false}
                                />
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="text-right tabular-nums">
                                  {getDeliveryStatus(order.deliveryDate, order.status)}
                                </div>
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4 text-cyan-400 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                                )}
                              </div>
                            </div>

                            {(order.inRevision || order.inDieCut || order.inThreading || order.inMounting || order.inSpotUv || order.inLaminating || order.inFoils || order.readyForAudit || order.readyForDelivery) && (
                              <div className="flex flex-wrap gap-1">
                                {order.inRevision && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-amber-200 bg-amber-950/90 border border-amber-500/80 px-1.5 py-0.5 rounded">
                                    <Eye className="w-2.5 h-2.5 text-amber-300" />
                                    <span>En Revisión</span>
                                  </span>
                                )}
                                {order.inDieCut && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-1.5 py-0.5 rounded">
                                    <Scissors className="w-2.5 h-2.5 text-indigo-300" />
                                    <span>En Troquelado</span>
                                  </span>
                                )}
                                {order.inThreading && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-1.5 py-0.5 rounded">
                                    <Link2 className="w-2.5 h-2.5 text-fuchsia-300" />
                                    <span>En Enhebrado</span>
                                  </span>
                                )}
                                {order.inMounting && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-teal-200 bg-teal-950/90 border border-teal-500/80 px-1.5 py-0.5 rounded">
                                    <Layers className="w-2.5 h-2.5 text-teal-300" />
                                    <span>En Contraplacado</span>
                                  </span>
                                )}
                                {order.inSpotUv && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-lime-200 bg-lime-950/90 border border-lime-500/80 px-1.5 py-0.5 rounded">
                                    <Sun className="w-2.5 h-2.5 text-lime-300" />
                                    <span>En UV Sectorizado</span>
                                  </span>
                                )}
                                {order.inLaminating && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-orange-200 bg-orange-950/90 border border-orange-500/80 px-1.5 py-0.5 rounded">
                                    <Shield className="w-2.5 h-2.5 text-orange-300" />
                                    <span>En Plastificado</span>
                                  </span>
                                )}
                                {order.inFoils && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-1.5 py-0.5 rounded">
                                    <Sparkles className="w-2.5 h-2.5 text-yellow-300" />
                                    <span>En Foils</span>
                                  </span>
                                )}
                                {order.readyForAudit && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-violet-200 bg-violet-950/90 border border-violet-600/80 px-1.5 py-0.5 rounded">
                                    <ClipboardCheck className="w-2.5 h-2.5 text-violet-300" />
                                    <span>Listo Auditoría</span>
                                  </span>
                                )}
                                {order.readyForDelivery && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-sky-200 bg-sky-950/90 border border-sky-500/80 px-1.5 py-0.5 rounded">
                                    <Truck className="w-2.5 h-2.5 text-sky-300" />
                                    <span>Listo por Entregar</span>
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-slate-100 text-sm line-clamp-2">
                                  {order.jobName || order.productType}
                                </div>
                                {order.paper &&
                                  order.paper !== 'Papel Estándar' &&
                                  order.paper !== 'Material Estándar' && (
                                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                      <span className="text-slate-500">Material:</span> {order.paper}
                                    </div>
                                  )}
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-[9px] uppercase text-slate-500">Saldo</div>
                                <div className="font-mono tabular-nums font-bold text-cyan-300 text-xs">
                                  {formatQuantity(order.quantity)}
                                </div>
                              </div>
                            </div>

                            <div className="space-y-1.5 pt-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-white truncate">
                                  {currentStageDef?.shortName || currentStageDef?.name || order.currentStageId}
                                </span>
                                {getStatusBadge(order.status)}
                              </div>
                              <div className="flex items-center space-x-1.5">
                                <div className="flex-1 bg-slate-800 rounded-full h-1.5 overflow-hidden flex">
                                  {FINISHING_STAGES.map((stageDef) => {
                                    const st = order.stages.find((s) => s.id === stageDef.id);
                                    const isCompleted = st?.status === 'completed';
                                    const isInProgress = st?.status === 'in_progress';
                                    const isBlocked = st?.status === 'blocked';
                                    return (
                                      <div
                                        key={stageDef.id}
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
                                <span className="font-mono tabular-nums text-[10px] text-cyan-400 font-semibold shrink-0">
                                  {completedFinishingCount}/9
                                </span>
                              </div>
                              <div className="flex justify-end pt-1" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => onOpenTravelerModal(order)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center space-x-1 transition-colors"
                                >
                                  <Printer className="w-3 h-3 text-cyan-400" />
                                  <span>Hoja Ruta</span>
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="pt-2 border-t border-slate-800/80 space-y-2 text-xs">
                                <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                                  <div>
                                    <span className="text-[10px] text-slate-500 uppercase block">Comentario Acabados (Excel):</span>
                                    <p className={order.finishingDetails ? 'text-slate-100' : 'text-slate-500 italic'}>
                                      {order.finishingDetails || 'Sin comentario de acabados.'}
                                    </p>
                                  </div>
                                  {order.specialInstructions && (
                                    <div>
                                      <span className="text-[10px] text-amber-400 uppercase block">Instrucciones Especiales:</span>
                                      <p className="text-amber-200">{order.specialInstructions}</p>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table (< md hidden) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950/40 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                          <th className="py-2.5 px-2 xl:px-3">Prioridad</th>
                          <th className="py-2.5 px-2 xl:px-3">Entrega</th>
                          <th className="py-2.5 px-2 xl:px-3">Cód. Ítem</th>
                          <th className="py-2.5 px-2 xl:px-3">OP</th>
                          <th className="py-2.5 px-2.5 xl:px-3 min-w-[160px]">Ítem / Material</th>
                          <th className="py-2.5 px-2 xl:px-3 text-right">Saldo</th>
                          <th className="py-2.5 px-2 xl:px-3 w-40 xl:w-44">Etapa Actual</th>
                          <th className="py-2.5 px-2 xl:px-3 text-right">Detalle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 text-xs text-slate-200">
                        {group.orders.map((order) => {
                          const isExpanded = expandedOrderId === order.id;
                          const currentStageDef = PRINTING_STAGES.find(
                            (s) => s.id === order.currentStageId
                          );
                          const completedFinishingCount = order.stages.filter(
                            (s) => s.id !== 'printing' && s.status === 'completed'
                          ).length;

                          return (
                            <React.Fragment key={order.id}>
                              <tr
                                onClick={() =>
                                  setExpandedOrderId((prev) =>
                                    prev === order.id ? null : order.id
                                  )
                                }
                                className={`group hover:bg-slate-800/40 cursor-pointer transition-colors ${
                                  isExpanded ? 'bg-slate-800/30' : ''
                                }`}
                              >
                                <td className="py-2.5 px-2 xl:px-3 whitespace-nowrap">
                                  <PriorityBadge
                                    priority={order.priority}
                                    priorityMode={order.priorityMode || 'auto'}
                                    deliveryDate={order.deliveryDate}
                                    orderId={order.id}
                                    size="sm"
                                    interactive={false}
                                  />
                                </td>

                                <td className="py-2.5 px-2 xl:px-3 whitespace-nowrap tabular-nums">
                                  {getDeliveryStatus(order.deliveryDate, order.status)}
                                </td>

                                <td className="py-2.5 px-2 xl:px-3 whitespace-nowrap font-mono tabular-nums text-xs">
                                  {order.itemCode ? (
                                    <span className="font-bold text-amber-300 bg-amber-950/40 border border-amber-800/60 px-1.5 py-0.5 rounded">
                                      {order.itemCode}
                                    </span>
                                  ) : (
                                    <span className="text-slate-600 italic">—</span>
                                  )}
                                </td>

                                <td className="py-2.5 px-2 xl:px-3 font-mono tabular-nums font-bold text-cyan-400 max-w-[145px]">
                                  <div className="flex items-center space-x-1 whitespace-nowrap">
                                    <span>{order.id}</span>
                                    {isExpanded ? (
                                      <ChevronUp className="w-3 h-3 text-cyan-400 shrink-0" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3 text-slate-500 opacity-60 group-hover:opacity-100 shrink-0" />
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1 mt-1 empty:hidden">
                                    {order.inRevision && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-amber-200 bg-amber-950/90 border border-amber-500/80 px-1.5 py-0.5 rounded">
                                        <Eye className="w-2.5 h-2.5 text-amber-300" />
                                        <span>En Revisión</span>
                                      </span>
                                    )}
                                    {order.inDieCut && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-1.5 py-0.5 rounded">
                                        <Scissors className="w-2.5 h-2.5 text-indigo-300" />
                                        <span>En Troquelado</span>
                                      </span>
                                    )}
                                    {order.inThreading && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-1.5 py-0.5 rounded">
                                        <Link2 className="w-2.5 h-2.5 text-fuchsia-300" />
                                        <span>En Enhebrado</span>
                                      </span>
                                    )}
                                    {order.inMounting && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-teal-200 bg-teal-950/90 border border-teal-500/80 px-1.5 py-0.5 rounded">
                                        <Layers className="w-2.5 h-2.5 text-teal-300" />
                                        <span>En Contraplacado</span>
                                      </span>
                                    )}
                                    {order.inSpotUv && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-lime-200 bg-lime-950/90 border border-lime-500/80 px-1.5 py-0.5 rounded">
                                        <Sun className="w-2.5 h-2.5 text-lime-300" />
                                        <span>En UV Sectorizado</span>
                                      </span>
                                    )}
                                    {order.inLaminating && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-orange-200 bg-orange-950/90 border border-orange-500/80 px-1.5 py-0.5 rounded">
                                        <Shield className="w-2.5 h-2.5 text-orange-300" />
                                        <span>En Plastificado</span>
                                      </span>
                                    )}
                                    {order.inFoils && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-1.5 py-0.5 rounded">
                                        <Sparkles className="w-2.5 h-2.5 text-yellow-300" />
                                        <span>En Foils</span>
                                      </span>
                                    )}
                                    {order.readyForAudit && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-violet-200 bg-violet-950/90 border border-violet-600/80 px-1.5 py-0.5 rounded">
                                        <ClipboardCheck className="w-2.5 h-2.5 text-violet-300" />
                                        <span>Listo Auditoría</span>
                                      </span>
                                    )}
                                    {order.readyForDelivery && (
                                      <span className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-sky-200 bg-sky-950/90 border border-sky-500/80 px-1.5 py-0.5 rounded">
                                        <Truck className="w-2.5 h-2.5 text-sky-300" />
                                        <span>Listo por Entregar</span>
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td className="py-2.5 px-2.5 xl:px-3 max-w-[220px] xl:max-w-sm">
                                  <div className="font-bold text-slate-100 line-clamp-2 group-hover:text-cyan-300 transition-colors">
                                    {order.jobName || order.productType}
                                  </div>
                                  {order.paper &&
                                    order.paper !== 'Papel Estándar' &&
                                    order.paper !== 'Material Estándar' && (
                                      <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                                        <span
                                          className="truncate max-w-[200px] xl:max-w-[260px]"
                                          title={`Material: ${order.paper}`}
                                        >
                                          <span className="text-slate-500">Material:</span>{' '}
                                          {order.paper}
                                        </span>
                                      </div>
                                    )}
                                </td>

                                <td className="py-2.5 px-2 xl:px-3 whitespace-nowrap text-right">
                                  <span className="font-mono tabular-nums font-bold text-cyan-300 text-xs">
                                    {formatQuantity(order.quantity)}
                                  </span>
                                </td>

                                <td className="py-2.5 px-2 xl:px-3 w-40 xl:w-44 max-w-[180px]">
                                  <div className="flex items-center justify-between mb-1 gap-1">
                                    <span
                                      className="text-xs font-bold text-white truncate max-w-[95px]"
                                      title={currentStageDef?.name}
                                    >
                                      {currentStageDef?.shortName ||
                                        currentStageDef?.name ||
                                        order.currentStageId}
                                    </span>
                                    {getStatusBadge(order.status)}
                                  </div>

                                  <div className="flex items-center space-x-1.5">
                                    <div className="flex-1 bg-slate-800 rounded-full h-1.5 overflow-hidden flex">
                                      {FINISHING_STAGES.map((stageDef) => {
                                        const st = order.stages.find((s) => s.id === stageDef.id);
                                        const isCompleted = st?.status === 'completed';
                                        const isInProgress = st?.status === 'in_progress';
                                        const isBlocked = st?.status === 'blocked';
                                        return (
                                          <div
                                            key={stageDef.id}
                                            title={`${stageDef.name}: ${
                                              isCompleted
                                                ? 'Completado'
                                                : isInProgress
                                                ? 'En Proceso'
                                                : 'Pendiente'
                                            }`}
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
                                    <span className="font-mono tabular-nums text-[10px] text-cyan-400 font-semibold shrink-0">
                                      {completedFinishingCount}/9
                                    </span>
                                  </div>
                                </td>

                                <td
                                  className="py-2.5 px-2 xl:px-3 whitespace-nowrap text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onOpenTravelerModal(order)}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center space-x-1 transition-colors whitespace-nowrap"
                                    title="Ver hoja de ruta e historial"
                                  >
                                    <Printer className="w-3 h-3 text-cyan-400" />
                                    <span>Hoja Ruta</span>
                                  </button>
                                </td>
                              </tr>

                              {isExpanded && (
                                <tr className="bg-slate-950/70 border-b border-slate-800/80">
                                  <td colSpan={8} className="p-4">
                                    <div className="space-y-3">
                                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-900 rounded-xl border border-slate-800 text-xs">
                                        <div>
                                          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                                            Material:
                                          </span>
                                          <span className="text-slate-200 font-semibold">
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
                                          <span className="text-amber-300 font-medium">
                                            {order.specialInstructions || 'Ninguna especificada'}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="p-3 bg-slate-900/90 rounded-xl border border-cyan-900/60 text-xs">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 flex items-center space-x-1.5 mb-1">
                                          <MessageSquare className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                          <span>Comentario — Procesos de Acabados (Excel):</span>
                                        </span>
                                        <p
                                          className={`text-xs leading-relaxed whitespace-pre-line ${
                                            order.finishingDetails
                                              ? 'text-slate-100 font-medium'
                                              : 'text-slate-500 italic'
                                          }`}
                                        >
                                          {order.finishingDetails ||
                                            'Sin comentario de acabados cargado del Excel.'}
                                        </p>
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
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
