import React, { useState, useMemo } from 'react';
import {
  Wrench,
  CheckCircle2,
  Printer,
  Layers,
  Sparkles,
  Check,
  Search,
  PackageCheck,
  ClipboardCheck,
  Truck,
  Eye,
  Scissors,
  Link2,
  Sun,
  Shield,
  CircleDot,
  Slice
} from 'lucide-react';
import { ProductionOrder, ProcessStageId, UserAccount, StageStatus, OrderPriority } from '../types';
import { FINISHING_STAGES } from '../data/initialData';
import { storageService } from '../services/storageService';
import { PriorityBadge } from './PriorityBadge';
import { formatQuantity } from '../utils/numberUtils';

interface OperatorStationViewProps {
  orders: ProductionOrder[];
  currentUser?: UserAccount | null;
  onOpenStageModal?: (order: ProductionOrder, stageId?: ProcessStageId) => void;
  onOpenTravelerModal: (order: ProductionOrder) => void;
  onQuickAdvance?: (order: ProductionOrder) => void;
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
  onToggleCheckStage?: (
    orderId: string,
    stageId: ProcessStageId,
    options?: { ensureRequired?: boolean }
  ) => void;
  onMarkAllFinishing?: (orderId: string) => void;
  onUnmarkAllFinishing?: (orderId: string) => void;
  onUpdateTimer?: (orderId: string, timerData: any) => void;
  onUpdatePriority?: (orderId: string, priority: OrderPriority, mode: 'auto' | 'manual') => void;
  onUpdateSheetsInRun?: (orderId: string, sheets: number) => void;
  onMarkDelivered?: (orderId: string) => void;
  onToggleReadyForAudit?: (orderId: string) => void;
  onToggleReadyForDelivery?: (orderId: string) => void;
  onToggleInRevision?: (orderId: string) => void;
  onToggleInDieCut?: (orderId: string) => void;
  onToggleInThreading?: (orderId: string) => void;
  onToggleInMounting?: (orderId: string) => void;
  onToggleInSpotUv?: (orderId: string) => void;
  onToggleInLaminating?: (orderId: string) => void;
  onToggleInFoils?: (orderId: string) => void;
  onToggleInPerforation?: (orderId: string) => void;
  onToggleInCutting?: (orderId: string) => void;
}

export const OperatorStationView: React.FC<OperatorStationViewProps> = ({
  orders,
  currentUser,
  onOpenTravelerModal,
  onUpdatePriority,
  onMarkDelivered,
  onToggleReadyForAudit,
  onToggleReadyForDelivery,
  onToggleInRevision,
  onToggleInDieCut,
  onToggleInThreading,
  onToggleInMounting,
  onToggleInSpotUv,
  onToggleInLaminating,
  onToggleInFoils,
  onToggleInPerforation,
  onToggleInCutting
}) => {
  const [opSearchTerm, setOpSearchTerm] = useState('');
  const [opFilterStatus, setOpFilterStatus] = useState<
    | 'all'
    | 'in_revision'
    | 'in_die_cut'
    | 'in_threading'
    | 'in_mounting'
    | 'in_spot_uv'
    | 'in_laminating'
    | 'in_foils'
    | 'in_perforation'
    | 'in_cutting'
    | 'ready_for_audit'
    | 'ready_for_delivery'
  >('all');
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  const isOrderInFinishing = (o: ProductionOrder): boolean => {
    if (o.status === 'finalizada' || o.status === 'entregada') return false;
    const printingStage = o.stages.find((s) => s.id === 'printing');
    if (printingStage?.status === 'completed') return true;
    return o.currentStageId !== 'printing' && FINISHING_STAGES.some((fs) => fs.id === o.currentStageId);
  };

  const getPrintingCompletedTime = (o: ProductionOrder): number => {
    const printingStage = o.stages.find((s) => s.id === 'printing');
    const ts = printingStage?.completedAt || o.updatedAt || o.createdAt;
    const parsed = ts ? new Date(ts).getTime() : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const ordersFromPrinting = useMemo(() => {
    return orders
      .filter(isOrderInFinishing)
      .sort((a, b) => {
        const weight = { urgente: 4, alta: 3, normal: 2, baja: 1 };
        if (weight[b.priority] !== weight[a.priority]) {
          return weight[b.priority] - weight[a.priority];
        }
        return getPrintingCompletedTime(b) - getPrintingCompletedTime(a);
      });
  }, [orders]);

  const ordersReadyForAuditCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.readyForAudit)).length,
    [ordersFromPrinting]
  );

  const ordersReadyForDeliveryCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.readyForDelivery)).length,
    [ordersFromPrinting]
  );

  const ordersInRevisionCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inRevision)).length,
    [ordersFromPrinting]
  );

  const ordersInDieCutCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inDieCut)).length,
    [ordersFromPrinting]
  );

  const ordersInThreadingCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inThreading)).length,
    [ordersFromPrinting]
  );

  const ordersInMountingCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inMounting)).length,
    [ordersFromPrinting]
  );

  const ordersInSpotUvCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inSpotUv)).length,
    [ordersFromPrinting]
  );

  const ordersInLaminatingCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inLaminating)).length,
    [ordersFromPrinting]
  );

  const ordersInFoilsCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inFoils)).length,
    [ordersFromPrinting]
  );

  const ordersInPerforationCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inPerforation)).length,
    [ordersFromPrinting]
  );

  const ordersInCuttingCount = useMemo(
    () => ordersFromPrinting.filter((o) => Boolean(o.inCutting)).length,
    [ordersFromPrinting]
  );

  const filteredFinishingOrders = useMemo(() => {
    return ordersFromPrinting.filter((o) => {
      if (opFilterStatus === 'in_revision' && !o.inRevision) return false;
      if (opFilterStatus === 'in_die_cut' && !o.inDieCut) return false;
      if (opFilterStatus === 'in_threading' && !o.inThreading) return false;
      if (opFilterStatus === 'in_mounting' && !o.inMounting) return false;
      if (opFilterStatus === 'in_spot_uv' && !o.inSpotUv) return false;
      if (opFilterStatus === 'in_laminating' && !o.inLaminating) return false;
      if (opFilterStatus === 'in_foils' && !o.inFoils) return false;
      if (opFilterStatus === 'in_perforation' && !o.inPerforation) return false;
      if (opFilterStatus === 'in_cutting' && !o.inCutting) return false;
      if (opFilterStatus === 'ready_for_audit' && !o.readyForAudit) return false;
      if (opFilterStatus === 'ready_for_delivery' && !o.readyForDelivery) return false;

      if (opSearchTerm) {
        const t = opSearchTerm.toLowerCase();
        const match =
          o.id.toLowerCase().includes(t) ||
          (o.itemCode && o.itemCode.toLowerCase().includes(t)) ||
          (o.purchaseOrder && o.purchaseOrder.toLowerCase().includes(t)) ||
          o.client.toLowerCase().includes(t) ||
          o.jobName.toLowerCase().includes(t) ||
          (o.finishingDetails && o.finishingDetails.toLowerCase().includes(t));
        if (!match) return false;
      }

      return true;
    });
  }, [ordersFromPrinting, opFilterStatus, opSearchTerm]);

  const getFallbackUser = (): UserAccount =>
    currentUser || {
      id: 'u-op',
      username: 'operario',
      fullName: 'Operario de Acabados',
      role: 'operator',
      passwordHash: ''
    };

  const showToast = (msg: string) => {
    setFeedbackToast(msg);
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleDeliverOrder = (order: ProductionOrder) => {
    if (onMarkDelivered) {
      onMarkDelivered(order.id);
    } else {
      storageService.markOrderDelivered(order.id, getFallbackUser());
    }
    showToast(`📦 OP ${order.id} marcada como ENTREGADA y eliminada de Lista de Órdenes y Total`);
  };

  const handleToggleAuditReady = (order: ProductionOrder) => {
    const nextReady = !order.readyForAudit;
    if (onToggleReadyForAudit) {
      onToggleReadyForAudit(order.id);
    } else {
      storageService.toggleOrderReadyForAudit(order.id, getFallbackUser());
    }
    showToast(
      nextReady
        ? `📋 OP ${order.id} marcada como LISTO PARA AUDITORÍA`
        : `📋 OP ${order.id}: se retiró la marca Listo para Auditoría`
    );
  };

  const handleToggleDeliveryReady = (order: ProductionOrder) => {
    const nextReady = !order.readyForDelivery;
    if (onToggleReadyForDelivery) {
      onToggleReadyForDelivery(order.id);
    } else {
      storageService.toggleOrderReadyForDelivery(order.id, getFallbackUser());
    }
    showToast(
      nextReady
        ? `🚚 OP ${order.id} marcada como LISTO POR ENTREGAR`
        : `🚚 OP ${order.id}: se retiró la marca Listo por Entregar`
    );
  };

  const handleToggleRevision = (order: ProductionOrder) => {
    const nextState = !order.inRevision;
    if (onToggleInRevision) {
      onToggleInRevision(order.id);
    } else {
      storageService.toggleOrderInRevision(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `🔍 OP ${order.id} marcada como EN REVISIÓN`
        : `🔍 OP ${order.id}: se retiró la marca En Revisión`
    );
  };

  const handleToggleDieCut = (order: ProductionOrder) => {
    const nextState = !order.inDieCut;
    if (onToggleInDieCut) {
      onToggleInDieCut(order.id);
    } else {
      storageService.toggleOrderInDieCut(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `✂️ OP ${order.id} marcada como EN TROQUELADO`
        : `✂️ OP ${order.id}: se retiró la marca En Troquelado`
    );
  };

  const handleToggleThreading = (order: ProductionOrder) => {
    const nextState = !order.inThreading;
    if (onToggleInThreading) {
      onToggleInThreading(order.id);
    } else {
      storageService.toggleOrderInThreading(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `🧵 OP ${order.id} marcada como EN ENHEBRADO`
        : `🧵 OP ${order.id}: se retiró la marca En Enhebrado`
    );
  };

  const handleToggleMounting = (order: ProductionOrder) => {
    const nextState = !order.inMounting;
    if (onToggleInMounting) {
      onToggleInMounting(order.id);
    } else {
      storageService.toggleOrderInMounting(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `📚 OP ${order.id} marcada como EN CONTRAPLACADO`
        : `📚 OP ${order.id}: se retiró la marca En Contraplacado`
    );
  };

  const handleToggleSpotUv = (order: ProductionOrder) => {
    const nextState = !order.inSpotUv;
    if (onToggleInSpotUv) {
      onToggleInSpotUv(order.id);
    } else {
      storageService.toggleOrderInSpotUv(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `☀️ OP ${order.id} marcada como EN UV SECTORIZADO`
        : `☀️ OP ${order.id}: se retiró la marca En UV Sectorizado`
    );
  };

  const handleToggleLaminating = (order: ProductionOrder) => {
    const nextState = !order.inLaminating;
    if (onToggleInLaminating) {
      onToggleInLaminating(order.id);
    } else {
      storageService.toggleOrderInLaminating(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `🛡️ OP ${order.id} marcada como EN PLASTIFICADO`
        : `🛡️ OP ${order.id}: se retiró la marca En Plastificado`
    );
  };

  const handleToggleFoils = (order: ProductionOrder) => {
    const nextState = !order.inFoils;
    if (onToggleInFoils) {
      onToggleInFoils(order.id);
    } else {
      storageService.toggleOrderInFoils(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `✨ OP ${order.id} marcada como EN FOILS`
        : `✨ OP ${order.id}: se retiró la marca En Foils`
    );
  };

  const handleTogglePerforation = (order: ProductionOrder) => {
    const nextState = !order.inPerforation;
    if (onToggleInPerforation) {
      onToggleInPerforation(order.id);
    } else {
      storageService.toggleOrderInPerforation(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `🔘 OP ${order.id} marcada como EN PERFORACIÓN`
        : `🔘 OP ${order.id}: se retiró la marca En Perforación`
    );
  };

  const handleToggleCutting = (order: ProductionOrder) => {
    const nextState = !order.inCutting;
    if (onToggleInCutting) {
      onToggleInCutting(order.id);
    } else {
      storageService.toggleOrderInCutting(order.id, getFallbackUser());
    }
    showToast(
      nextState
        ? `🔪 OP ${order.id} marcada como EN CORTE`
        : `🔪 OP ${order.id}: se retiró la marca En Corte`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs uppercase font-mono tracking-wider text-cyan-400 font-extrabold bg-cyan-950/80 px-2.5 py-0.5 rounded border border-cyan-800/80 flex items-center space-x-1.5">
                <Wrench className="w-3.5 h-3.5" />
                <span>ACABADOS (POST-PRENSA)</span>
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-xs text-slate-300">
                Operador: <strong>{currentUser?.fullName || 'Operario de Acabados'}</strong>
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-white mt-1">
              Órdenes Terminadas en Impresión — Control de Acabados
            </h2>
          </div>

          <div className="flex items-center space-x-2">
            <span className="font-mono text-xs font-bold text-cyan-300 bg-cyan-950 px-3 py-1.5 rounded-xl border border-cyan-800">
              {ordersFromPrinting.length} órdenes en Acabados
            </span>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {feedbackToast && (
        <div className="p-3 bg-cyan-950 border border-cyan-500 rounded-xl text-xs text-cyan-100 flex items-center justify-between shadow-lg animate-in fade-in duration-150">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{feedbackToast}</span>
          </div>
          <button type="button" onClick={() => setFeedbackToast(null)} className="text-cyan-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* Controls Bar: Search & Station Status Filters */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-md">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setOpFilterStatus('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all ${
              opFilterStatus === 'all'
                ? 'bg-cyan-600 text-white shadow'
                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Todas las OCs ({ordersFromPrinting.length})
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_revision')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_revision'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-950 text-amber-300 hover:text-white border border-slate-800'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>En Revisión ({ordersInRevisionCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_die_cut')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_die_cut'
                ? 'bg-indigo-600 text-white shadow'
                : 'bg-slate-950 text-indigo-300 hover:text-white border border-slate-800'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>En Troquelado ({ordersInDieCutCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_threading')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_threading'
                ? 'bg-fuchsia-600 text-white shadow'
                : 'bg-slate-950 text-fuchsia-300 hover:text-white border border-slate-800'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>En Enhebrado ({ordersInThreadingCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_mounting')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_mounting'
                ? 'bg-teal-600 text-white shadow'
                : 'bg-slate-950 text-teal-300 hover:text-white border border-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>En Contraplacado ({ordersInMountingCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_spot_uv')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_spot_uv'
                ? 'bg-lime-600 text-slate-950 shadow'
                : 'bg-slate-950 text-lime-300 hover:text-white border border-slate-800'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>En UV Sectorizado ({ordersInSpotUvCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_laminating')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_laminating'
                ? 'bg-orange-600 text-white shadow'
                : 'bg-slate-950 text-orange-300 hover:text-white border border-slate-800'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>En Plastificado ({ordersInLaminatingCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_foils')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_foils'
                ? 'bg-yellow-500 text-slate-950 shadow'
                : 'bg-slate-950 text-yellow-300 hover:text-white border border-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>En Foils ({ordersInFoilsCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_perforation')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_perforation'
                ? 'bg-rose-600 text-white shadow'
                : 'bg-slate-950 text-rose-300 hover:text-white border border-slate-800'
            }`}
          >
            <CircleDot className="w-3.5 h-3.5" />
            <span>En Perforación ({ordersInPerforationCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('in_cutting')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'in_cutting'
                ? 'bg-emerald-600 text-white shadow'
                : 'bg-slate-950 text-emerald-300 hover:text-white border border-slate-800'
            }`}
          >
            <Slice className="w-3.5 h-3.5" />
            <span>En Corte ({ordersInCuttingCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('ready_for_audit')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'ready_for_audit'
                ? 'bg-violet-600 text-white shadow'
                : 'bg-slate-950 text-violet-300 hover:text-white border border-slate-800'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Listo para Auditoría ({ordersReadyForAuditCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setOpFilterStatus('ready_for_delivery')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
              opFilterStatus === 'ready_for_delivery'
                ? 'bg-sky-600 text-white shadow'
                : 'bg-slate-950 text-sky-300 hover:text-white border border-slate-800'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Listo por Entregar ({ordersReadyForDeliveryCount})</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="w-full md:w-80 relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={opSearchTerm}
            onChange={(e) => setOpSearchTerm(e.target.value)}
            placeholder="Buscar por OP, OC, cliente, trabajo..."
            className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 shadow-inner"
          />
        </div>
      </div>

      {/* Main Finishing Orders Table */}
      {filteredFinishingOrders.length === 0 ? (
        <div className="p-12 text-center text-slate-500 bg-slate-900 rounded-2xl border border-slate-800 text-xs space-y-2">
          <Printer className="w-8 h-8 text-slate-600 mx-auto mb-1.5" />
          <p className="font-semibold text-slate-400">
            No se encontraron órdenes en Acabados con los criterios seleccionados.
          </p>
          <p className="text-[11px] text-slate-500">
            Solo aparecen aquí las órdenes cuya etapa de Impresión haya sido completada.
          </p>
          {ordersFromPrinting.length > 0 && (opFilterStatus !== 'all' || opSearchTerm) && (
            <button
              type="button"
              onClick={() => {
                setOpFilterStatus('all');
                setOpSearchTerm('');
              }}
              className="mt-2 inline-flex items-center px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition-colors"
            >
              Ver todas las {ordersFromPrinting.length} órdenes en Acabados
            </button>
          )}
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
          {/* Mobile Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-800/80">
            {filteredFinishingOrders.map((order) => {
              const printingStage = order.stages.find((s) => s.id === 'printing');
              const isPrintingDone = printingStage?.status === 'completed';

              return (
                <div key={order.id} className="p-3 space-y-2.5">
                  {/* Top row: OP + Item Code + OC + Priority + Delivery */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-mono tabular-nums text-xs font-black text-cyan-400 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800 whitespace-nowrap">
                        {order.id}
                      </span>
                      {order.itemCode && (
                        <span className="font-mono tabular-nums text-[10px] font-bold text-amber-300 bg-amber-950/60 border border-amber-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                          {order.itemCode}
                        </span>
                      )}
                      {order.purchaseOrder ? (
                        <span
                          className="font-mono tabular-nums text-[10px] font-bold text-indigo-300 bg-indigo-950/60 border border-indigo-800/80 px-1.5 py-0.5 rounded whitespace-nowrap"
                          title={`OC: ${order.purchaseOrder}`}
                        >
                          OC: {order.purchaseOrder}
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-slate-500 px-1 py-0.5 whitespace-nowrap">
                          OC: —
                        </span>
                      )}
                      <PriorityBadge
                        priority={order.priority}
                        priorityMode={order.priorityMode || 'auto'}
                        deliveryDate={order.deliveryDate}
                        orderId={order.id}
                        interactive={Boolean(onUpdatePriority)}
                        size="sm"
                        onUpdatePriority={
                          onUpdatePriority
                            ? (newP, newMode) => onUpdatePriority(order.id, newP, newMode)
                            : undefined
                        }
                      />
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums font-bold text-amber-400 text-[11px]">
                        {new Date(order.deliveryDate).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </div>
                      {isPrintingDone && (
                        <div className="text-[10px] font-mono font-bold text-emerald-400 flex items-center justify-end space-x-1">
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Prensa OK</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Active station status badge */}
                  {(order.inRevision || order.inDieCut || order.inThreading || order.inMounting || order.inSpotUv || order.inLaminating || order.inFoils || order.inPerforation || order.inCutting || order.readyForAudit || order.readyForDelivery) && (
                    <div className="flex flex-wrap gap-1">
                      {order.inRevision && (
                        <span className="text-[9px] font-mono font-black text-amber-200 bg-amber-950/90 border border-amber-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Eye className="w-2.5 h-2.5 text-amber-300" />
                          <span>EN REVISIÓN</span>
                        </span>
                      )}
                      {order.inDieCut && (
                        <span className="text-[9px] font-mono font-black text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Scissors className="w-2.5 h-2.5 text-indigo-300" />
                          <span>EN TROQUELADO</span>
                        </span>
                      )}
                      {order.inThreading && (
                        <span className="text-[9px] font-mono font-black text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Link2 className="w-2.5 h-2.5 text-fuchsia-300" />
                          <span>EN ENHEBRADO</span>
                        </span>
                      )}
                      {order.inMounting && (
                        <span className="text-[9px] font-mono font-black text-teal-200 bg-teal-950/90 border border-teal-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Layers className="w-2.5 h-2.5 text-teal-300" />
                          <span>EN CONTRAPLACADO</span>
                        </span>
                      )}
                      {order.inSpotUv && (
                        <span className="text-[9px] font-mono font-black text-lime-200 bg-lime-950/90 border border-lime-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Sun className="w-2.5 h-2.5 text-lime-300" />
                          <span>EN UV SECTORIZADO</span>
                        </span>
                      )}
                      {order.inLaminating && (
                        <span className="text-[9px] font-mono font-black text-orange-200 bg-orange-950/90 border border-orange-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Shield className="w-2.5 h-2.5 text-orange-300" />
                          <span>EN PLASTIFICADO</span>
                        </span>
                      )}
                      {order.inFoils && (
                        <span className="text-[9px] font-mono font-black text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Sparkles className="w-2.5 h-2.5 text-yellow-300" />
                          <span>EN FOILS</span>
                        </span>
                      )}
                      {order.inPerforation && (
                        <span className="text-[9px] font-mono font-black text-rose-200 bg-rose-950/90 border border-rose-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <CircleDot className="w-2.5 h-2.5 text-rose-300" />
                          <span>EN PERFORACIÓN</span>
                        </span>
                      )}
                      {order.inCutting && (
                        <span className="text-[9px] font-mono font-black text-emerald-200 bg-emerald-950/90 border border-emerald-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Slice className="w-2.5 h-2.5 text-emerald-300" />
                          <span>EN CORTE</span>
                        </span>
                      )}
                      {order.readyForAudit && (
                        <span className="text-[9px] font-mono font-black text-violet-200 bg-violet-950/90 border border-violet-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <ClipboardCheck className="w-2.5 h-2.5 text-violet-300" />
                          <span>LISTO AUDITORÍA</span>
                        </span>
                      )}
                      {order.readyForDelivery && (
                        <span className="text-[9px] font-mono font-black text-sky-200 bg-sky-950/90 border border-sky-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                          <Truck className="w-2.5 h-2.5 text-sky-300" />
                          <span>LISTO POR ENTREGAR</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Client / Job / Saldo */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-slate-300 truncate">{order.client}</div>
                      <div className="font-extrabold text-white text-sm line-clamp-2 mt-0.5">{order.jobName}</div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        Material: <span className="text-slate-200 font-medium">{order.paper || 'No especificado'}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 bg-slate-950/80 border border-slate-800 rounded-lg px-2 py-1">
                      <div className="text-[9px] uppercase text-slate-500">Saldo</div>
                      <div className="font-mono tabular-nums font-extrabold text-white text-xs">
                        {formatQuantity(order.quantity)}
                      </div>
                      {order.sheetsInRun ? (
                        <div className="font-mono tabular-nums text-[10px] text-cyan-400 font-semibold">
                          {formatQuantity(order.sheetsInRun)} plg
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {order.finishingDetails && (
                    <div className="p-2 rounded-lg bg-slate-950/90 border border-cyan-900/60 text-[11px] text-slate-200">
                      <span className="text-cyan-400 font-bold uppercase mr-1">Excel:</span>
                      {order.finishingDetails}
                    </div>
                  )}

                  {/* Primary Row Actions: Ruta & Entregado */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenTravelerModal(order)}
                      className="flex-1 py-2 px-3 rounded-lg text-xs text-slate-200 flex items-center justify-center space-x-1.5 bg-slate-950 border border-slate-800 hover:bg-slate-800"
                    >
                      <Printer className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Hoja Ruta</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeliverOrder(order)}
                      className="flex-1 py-2 px-3 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 flex items-center justify-center space-x-1.5 transition-colors"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>Entregado</span>
                    </button>
                  </div>

                  {/* 10 Exclusive Finishing Actions in 2-col touch grid */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleToggleRevision(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inRevision
                          ? 'bg-amber-600 text-slate-950 border-amber-400'
                          : 'bg-amber-950/60 text-amber-200 border-amber-700/80'
                      }`}
                    >
                      <Eye className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inRevision ? '✓ EN REVISION' : 'EN REVISION'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleDieCut(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inDieCut
                          ? 'bg-indigo-600 text-white border-indigo-400'
                          : 'bg-indigo-950/60 text-indigo-200 border-indigo-700/80'
                      }`}
                    >
                      <Scissors className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inDieCut ? '✓ EN TROQUELADO' : 'EN TROQUELADO'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleThreading(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inThreading
                          ? 'bg-fuchsia-600 text-white border-fuchsia-400'
                          : 'bg-fuchsia-950/60 text-fuchsia-200 border-fuchsia-700/80'
                      }`}
                    >
                      <Link2 className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inThreading ? '✓ EN ENHEBRADO' : 'EN ENHEBRADO'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleMounting(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inMounting
                          ? 'bg-teal-600 text-white border-teal-400'
                          : 'bg-teal-950/60 text-teal-200 border-teal-700/80'
                      }`}
                    >
                      <Layers className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inMounting ? '✓ EN CONTRAPLACADO' : 'EN CONTRAPLACADO'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleSpotUv(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inSpotUv
                          ? 'bg-lime-600 text-slate-950 border-lime-400'
                          : 'bg-lime-950/60 text-lime-200 border-lime-700/80'
                      }`}
                    >
                      <Sun className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inSpotUv ? '✓ EN UV SECTORIZADO' : 'EN UV SECTORIZADO'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleLaminating(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inLaminating
                          ? 'bg-orange-600 text-white border-orange-400'
                          : 'bg-orange-950/60 text-orange-200 border-orange-700/80'
                      }`}
                    >
                      <Shield className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inLaminating ? '✓ EN PLASTIFICADO' : 'EN PLASTIFICADO'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleFoils(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inFoils
                          ? 'bg-yellow-500 text-slate-950 border-yellow-300'
                          : 'bg-yellow-950/60 text-yellow-200 border-yellow-700/80'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inFoils ? '✓ EN FOILS' : 'EN FOILS'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTogglePerforation(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inPerforation
                          ? 'bg-rose-600 text-white border-rose-400'
                          : 'bg-rose-950/60 text-rose-200 border-rose-700/80'
                      }`}
                    >
                      <CircleDot className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inPerforation ? '✓ EN PERFORACION' : 'EN PERFORACION'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleCutting(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.inCutting
                          ? 'bg-emerald-600 text-white border-emerald-400'
                          : 'bg-emerald-950/60 text-emerald-200 border-emerald-700/80'
                      }`}
                    >
                      <Slice className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.inCutting ? '✓ EN CORTE' : 'EN CORTE'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleAuditReady(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.readyForAudit
                          ? 'bg-violet-600 text-white border-violet-400'
                          : 'bg-violet-950/60 text-violet-200 border-violet-700/80'
                      }`}
                    >
                      <ClipboardCheck className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.readyForAudit ? '✓ Listo Auditoría' : 'Listo Auditoría'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleDeliveryReady(order)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-center space-x-1 transition-colors ${
                        order.readyForDelivery
                          ? 'bg-sky-600 text-white border-sky-400'
                          : 'bg-sky-950/60 text-sky-200 border-sky-700/80'
                      }`}
                    >
                      <Truck className="w-3 h-3 shrink-0" />
                      <span className="truncate">{order.readyForDelivery ? '✓ LISTO POR ENTREGAR' : 'LISTO POR ENTREGAR'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                  <th className="py-2.5 px-2.5 xl:px-3 whitespace-nowrap">Prioridad / Entrega</th>
                  <th className="py-2.5 px-2.5 xl:px-3 whitespace-nowrap">OP / OC / Estado</th>
                  <th className="py-2.5 px-2.5 xl:px-3">Cliente / Trabajo / Material</th>
                  <th className="py-2.5 px-2.5 xl:px-3 text-right whitespace-nowrap">Saldo</th>
                  <th className="py-2.5 px-2.5 xl:px-3 text-right">Estaciones y Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs text-slate-200">
                {filteredFinishingOrders.map((order) => {
                  const printingStage = order.stages.find((s) => s.id === 'printing');
                  const isPrintingDone = printingStage?.status === 'completed';

                  return (
                    <tr key={order.id} className="hover:bg-slate-800/40 transition-colors">
                      {/* 1. Prioridad & Entrega */}
                      <td className="py-3 px-2.5 xl:px-3 whitespace-nowrap align-top">
                        <PriorityBadge
                          priority={order.priority}
                          priorityMode={order.priorityMode || 'auto'}
                          deliveryDate={order.deliveryDate}
                          orderId={order.id}
                          interactive={Boolean(onUpdatePriority)}
                          size="sm"
                          onUpdatePriority={
                            onUpdatePriority
                              ? (newP, newMode) => onUpdatePriority(order.id, newP, newMode)
                              : undefined
                          }
                        />
                        <div className="font-mono tabular-nums font-bold text-amber-400 text-[11px] mt-1.5">
                          {new Date(order.deliveryDate).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric'
                          })}
                        </div>
                        {isPrintingDone && (
                          <div className="text-[10px] font-mono font-bold text-emerald-400 mt-1 flex items-center space-x-1">
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span>Prensa OK</span>
                          </div>
                        )}
                      </td>

                      {/* 2. OP, OC & Estado */}
                      <td className="py-3 px-2.5 xl:px-3 align-top max-w-[175px]">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-mono tabular-nums text-xs font-black text-cyan-400 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800 whitespace-nowrap">
                            {order.id}
                          </span>
                          {order.itemCode && (
                            <span className="font-mono tabular-nums text-[10px] font-bold text-amber-300 bg-amber-950/60 border border-amber-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                              {order.itemCode}
                            </span>
                          )}
                        </div>
                        <div className="mt-1">
                          {order.purchaseOrder ? (
                            <span
                              className="inline-block font-mono tabular-nums text-[10px] font-bold text-indigo-300 bg-indigo-950/60 border border-indigo-800/80 px-1.5 py-0.5 rounded max-w-full truncate"
                              title={`OC: ${order.purchaseOrder}`}
                            >
                              OC: {order.purchaseOrder}
                            </span>
                          ) : (
                            <span className="inline-block font-mono text-[10px] text-slate-500">
                              OC: —
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-start gap-1 mt-1.5">
                          {order.inRevision && (
                            <span className="text-[9px] font-mono font-black text-amber-200 bg-amber-950/90 border border-amber-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Eye className="w-2.5 h-2.5 text-amber-300" />
                              <span>EN REVISIÓN</span>
                            </span>
                          )}
                          {order.inDieCut && (
                            <span className="text-[9px] font-mono font-black text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Scissors className="w-2.5 h-2.5 text-indigo-300" />
                              <span>EN TROQUELADO</span>
                            </span>
                          )}
                          {order.inThreading && (
                            <span className="text-[9px] font-mono font-black text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Link2 className="w-2.5 h-2.5 text-fuchsia-300" />
                              <span>EN ENHEBRADO</span>
                            </span>
                          )}
                          {order.inMounting && (
                            <span className="text-[9px] font-mono font-black text-teal-200 bg-teal-950/90 border border-teal-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Layers className="w-2.5 h-2.5 text-teal-300" />
                              <span>EN CONTRAPLACADO</span>
                            </span>
                          )}
                          {order.inSpotUv && (
                            <span className="text-[9px] font-mono font-black text-lime-200 bg-lime-950/90 border border-lime-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Sun className="w-2.5 h-2.5 text-lime-300" />
                              <span>EN UV SECTORIZADO</span>
                            </span>
                          )}
                          {order.inLaminating && (
                            <span className="text-[9px] font-mono font-black text-orange-200 bg-orange-950/90 border border-orange-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Shield className="w-2.5 h-2.5 text-orange-300" />
                              <span>EN PLASTIFICADO</span>
                            </span>
                          )}
                          {order.inFoils && (
                            <span className="text-[9px] font-mono font-black text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Sparkles className="w-2.5 h-2.5 text-yellow-300" />
                              <span>EN FOILS</span>
                            </span>
                          )}
                          {order.inPerforation && (
                            <span className="text-[9px] font-mono font-black text-rose-200 bg-rose-950/90 border border-rose-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <CircleDot className="w-2.5 h-2.5 text-rose-300" />
                              <span>EN PERFORACIÓN</span>
                            </span>
                          )}
                          {order.inCutting && (
                            <span className="text-[9px] font-mono font-black text-emerald-200 bg-emerald-950/90 border border-emerald-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Slice className="w-2.5 h-2.5 text-emerald-300" />
                              <span>EN CORTE</span>
                            </span>
                          )}
                          {order.readyForAudit && (
                            <span className="text-[9px] font-mono font-black text-violet-200 bg-violet-950/90 border border-violet-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <ClipboardCheck className="w-2.5 h-2.5 text-violet-300" />
                              <span>LISTO AUDITORÍA</span>
                            </span>
                          )}
                          {order.readyForDelivery && (
                            <span className="text-[9px] font-mono font-black text-sky-200 bg-sky-950/90 border border-sky-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                              <Truck className="w-2.5 h-2.5 text-sky-300" />
                              <span>LISTO POR ENTREGAR</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 3. Cliente / Trabajo / Material */}
                      <td className="py-3 px-2.5 xl:px-3 align-top max-w-[260px] xl:max-w-xs">
                        <div className="text-[11px] font-bold text-slate-300 truncate">{order.client}</div>
                        <div className="font-extrabold text-white text-xs line-clamp-2 mt-0.5">{order.jobName}</div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5" title={order.paper}>
                          Material: <span className="text-slate-200 font-medium">{order.paper || 'No especificado'}</span>
                        </div>
                        {order.finishingDetails && (
                          <div
                            className="mt-1.5 p-1.5 rounded-lg bg-slate-950/90 border border-cyan-900/60 text-[10px] text-slate-200 line-clamp-2"
                            title={order.finishingDetails}
                          >
                            <span className="text-cyan-400 font-bold uppercase mr-1">Excel:</span>
                            {order.finishingDetails}
                          </div>
                        )}
                      </td>

                      {/* 4. Saldo */}
                      <td className="py-3 px-2.5 xl:px-3 whitespace-nowrap text-right align-top">
                        <div className="font-mono tabular-nums font-extrabold text-white text-xs">
                          {formatQuantity(order.quantity)}
                        </div>
                        {order.sheetsInRun ? (
                          <div className="font-mono tabular-nums text-[10px] text-cyan-400 font-semibold">
                            {formatQuantity(order.sheetsInRun)} plg
                          </div>
                        ) : null}
                      </td>

                      {/* 5. Estaciones y Acciones */}
                      <td className="py-3 px-2.5 xl:px-3 text-right align-top">
                        <div className="flex flex-col items-end gap-1.5 ml-auto max-w-[460px] xl:max-w-[580px]">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenTravelerModal(order)}
                              className="px-2 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white flex items-center space-x-1 bg-slate-950 border border-slate-800 hover:bg-slate-800 whitespace-nowrap shrink-0"
                              title="Hoja de Ruta"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Ruta</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeliverOrder(order)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 flex items-center space-x-1 transition-colors whitespace-nowrap shrink-0"
                              title="Marcar OP como Entregada y eliminarla de Lista de Órdenes y Total"
                            >
                              <PackageCheck className="w-3 h-3" />
                              <span>Entregado</span>
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleRevision(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inRevision
                                  ? 'bg-amber-600 hover:bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-amber-950/60 hover:bg-amber-900/80 text-amber-200 border-amber-700/80'
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{order.inRevision ? '✓ EN REVISION' : 'EN REVISION'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleDieCut(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inDieCut
                                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400'
                                  : 'bg-indigo-950/60 hover:bg-indigo-900/80 text-indigo-200 border-indigo-700/80'
                              }`}
                            >
                              <Scissors className="w-3 h-3" />
                              <span>{order.inDieCut ? '✓ EN TROQUELADO' : 'EN TROQUELADO'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleThreading(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inThreading
                                  ? 'bg-fuchsia-600 hover:bg-fuchsia-500 text-white border-fuchsia-400'
                                  : 'bg-fuchsia-950/60 hover:bg-fuchsia-900/80 text-fuchsia-200 border-fuchsia-700/80'
                              }`}
                            >
                              <Link2 className="w-3 h-3" />
                              <span>{order.inThreading ? '✓ EN ENHEBRADO' : 'EN ENHEBRADO'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleMounting(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inMounting
                                  ? 'bg-teal-600 hover:bg-teal-500 text-white border-teal-400'
                                  : 'bg-teal-950/60 hover:bg-teal-900/80 text-teal-200 border-teal-700/80'
                              }`}
                            >
                              <Layers className="w-3 h-3" />
                              <span>{order.inMounting ? '✓ EN CONTRAPLACADO' : 'EN CONTRAPLACADO'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleSpotUv(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inSpotUv
                                  ? 'bg-lime-600 hover:bg-lime-500 text-slate-950 border-lime-400'
                                  : 'bg-lime-950/60 hover:bg-lime-900/80 text-lime-200 border-lime-700/80'
                              }`}
                            >
                              <Sun className="w-3 h-3" />
                              <span>{order.inSpotUv ? '✓ EN UV SECTORIZADO' : 'EN UV SECTORIZADO'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleLaminating(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inLaminating
                                  ? 'bg-orange-600 hover:bg-orange-500 text-white border-orange-400'
                                  : 'bg-orange-950/60 hover:bg-orange-900/80 text-orange-200 border-orange-700/80'
                              }`}
                            >
                              <Shield className="w-3 h-3" />
                              <span>{order.inLaminating ? '✓ EN PLASTIFICADO' : 'EN PLASTIFICADO'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleFoils(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inFoils
                                  ? 'bg-yellow-500 hover:bg-yellow-400 text-slate-950 border-yellow-300'
                                  : 'bg-yellow-950/60 hover:bg-yellow-900/80 text-yellow-200 border-yellow-700/80'
                              }`}
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>{order.inFoils ? '✓ EN FOILS' : 'EN FOILS'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleTogglePerforation(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inPerforation
                                  ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400'
                                  : 'bg-rose-950/60 hover:bg-rose-900/80 text-rose-200 border-rose-700/80'
                              }`}
                            >
                              <CircleDot className="w-3 h-3" />
                              <span>{order.inPerforation ? '✓ EN PERFORACION' : 'EN PERFORACION'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleCutting(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.inCutting
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                                  : 'bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-200 border-emerald-700/80'
                              }`}
                            >
                              <Slice className="w-3 h-3" />
                              <span>{order.inCutting ? '✓ EN CORTE' : 'EN CORTE'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleAuditReady(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.readyForAudit
                                  ? 'bg-violet-600 hover:bg-violet-500 text-white border-violet-400'
                                  : 'bg-violet-950/60 hover:bg-violet-900/80 text-violet-200 border-violet-700/80'
                              }`}
                            >
                              <ClipboardCheck className="w-3 h-3" />
                              <span>{order.readyForAudit ? '✓ Listo Auditoría' : 'Listo Auditoría'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleDeliveryReady(order)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                                order.readyForDelivery
                                  ? 'bg-sky-600 hover:bg-sky-500 text-white border-sky-400'
                                  : 'bg-sky-950/60 hover:bg-sky-900/80 text-sky-200 border-sky-700/80'
                              }`}
                            >
                              <Truck className="w-3 h-3" />
                              <span>{order.readyForDelivery ? '✓ LISTO POR ENTREGAR' : 'LISTO POR ENTREGAR'}</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
