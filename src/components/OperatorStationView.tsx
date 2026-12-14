import React, { useState, useMemo } from 'react';
import {
  Wrench,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Printer,
  Layers,
  Sparkles,
  Check,
  ListChecks,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Inbox,
  Search,
  MessageSquare,
  PackageCheck,
  ClipboardCheck,
  Truck,
  Eye,
  Scissors,
  Link2,
  Sun,
  Shield
} from 'lucide-react';
import { ProductionOrder, ProcessStageId, UserAccount, StageStatus, OrderPriority } from '../types';
import { FINISHING_STAGES, PRINTING_STAGES } from '../data/initialData';
import { storageService } from '../services/storageService';
import { PriorityBadge } from './PriorityBadge';
import { FinishingProcessChecklist } from './FinishingProcessChecklist';
import { FinishingProcessAccordion } from './FinishingProcessAccordion';
import { formatQuantity } from '../utils/numberUtils';

interface OperatorStationViewProps {
  orders: ProductionOrder[];
  currentUser?: UserAccount | null;
  onOpenStageModal: (order: ProductionOrder, stageId?: ProcessStageId) => void;
  onOpenTravelerModal: (order: ProductionOrder) => void;
  onQuickAdvance: (order: ProductionOrder) => void;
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
  onToggleCheckStage?: (orderId: string, stageId: ProcessStageId) => void;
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
}

export const OperatorStationView: React.FC<OperatorStationViewProps> = ({
  orders,
  currentUser,
  onOpenStageModal,
  onOpenTravelerModal,
  onQuickAdvance,
  onUpdateStage,
  onToggleCheckStage,
  onUpdateTimer,
  onUpdatePriority,
  onUpdateSheetsInRun,
  onMarkDelivered,
  onToggleReadyForAudit,
  onToggleReadyForDelivery,
  onToggleInRevision,
  onToggleInDieCut,
  onToggleInThreading,
  onToggleInMounting,
  onToggleInSpotUv,
  onToggleInLaminating,
  onToggleInFoils
}) => {
  const finishingStagesList = FINISHING_STAGES;

  const [viewMode, setViewMode] = useState<'by_order' | 'checklist'>('by_order');
  const [checklistSearchTerm, setChecklistSearchTerm] = useState('');
  const [opSearchTerm, setOpSearchTerm] = useState('');
  const [opFilterStatus, setOpFilterStatus] = useState<
    'all' | 'needs_placement' | 'placed' | 'in_revision' | 'in_die_cut' | 'in_threading' | 'in_mounting' | 'in_spot_uv' | 'in_laminating' | 'in_foils' | 'ready_for_audit' | 'ready_for_delivery'
  >('all');
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [showIncomingPanel, setShowIncomingPanel] = useState<boolean>(true);
  const [expandedIncomingOrderIds, setExpandedIncomingOrderIds] = useState<Set<string>>(new Set());
  const [expandedByOrderIds, setExpandedByOrderIds] = useState<Set<string>>(new Set());

  const toggleIncomingOrderAccordion = (orderId: string) => {
    setExpandedIncomingOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  const toggleByOrderAccordion = (orderId: string) => {
    setExpandedByOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  // Quick 1-click toggle of a single finishing process on an OP
  const handleQuickToggleProcess = (order: ProductionOrder, stageId: ProcessStageId) => {
    const actingUser = currentUser || {
      id: 'u-op',
      username: 'operario',
      fullName: 'Operario de Acabados',
      role: 'operator'
    };

    const currentSpecs: Record<string, any> = {};
    FINISHING_STAGES.forEach((st) => {
      const s = order.stages.find((stage) => stage.id === st.id);
      const isCurrentlyReq = s?.required !== undefined ? s.required : false;
      currentSpecs[st.id] = {
        required: st.id === stageId ? !isCurrentlyReq : isCurrentlyReq,
        type: s?.customFinishingDetail || 'Estándar',
        instructions: s?.notes || '',
        machine: s?.machine || st.defaultMachines[0]
      };
    });

    const updated = storageService.updateOrderFinishingProcesses(
      order.id,
      currentSpecs,
      actingUser as UserAccount
    );
    if (updated) {
      const isNowReq = currentSpecs[stageId].required;
      const stageName = FINISHING_STAGES.find((s) => s.id === stageId)?.name || stageId;
      setFeedbackToast(
        isNowReq
          ? `✓ Proceso [${stageName}] COLOCADO en ${order.id}`
          : `✕ Proceso [${stageName}] RETIRADO de ${order.id}`
      );
      setTimeout(() => setFeedbackToast(null), 3000);
    }
  };

  // Utility to set all or clear all finishing processes on an OP
  const handleToggleAllProcesses = (
    order: ProductionOrder,
    action: 'all' | 'none'
  ) => {
    const actingUser = currentUser || {
      id: 'u-op',
      username: 'operario',
      fullName: 'Operario de Acabados',
      role: 'operator'
    };

    const targetStages = action === 'all' ? new Set(FINISHING_STAGES.map((s) => s.id)) : new Set<ProcessStageId>();
    const newSpecs: Record<string, any> = {};
    FINISHING_STAGES.forEach((st) => {
      const s = order.stages.find((stage) => stage.id === st.id);
      newSpecs[st.id] = {
        required: targetStages.has(st.id),
        type: s?.customFinishingDetail || 'Estándar',
        instructions: s?.notes || '',
        machine: s?.machine || st.defaultMachines[0]
      };
    });

    const updated = storageService.updateOrderFinishingProcesses(
      order.id,
      newSpecs,
      actingUser as UserAccount
    );
    if (updated) {
      setFeedbackToast(
        action === 'all'
          ? `✓ Se colocaron todos los 9 procesos de acabados en ${order.id}`
          : `✕ Se retiraron los procesos de ${order.id}`
      );
      setTimeout(() => setFeedbackToast(null), 3000);
    }
  };

  // Requirement: "Los procesos que aparezcan en cada op solo el acabados, y sea para marcar manualmente"
  // Requirement: "Cuando se marque despacho colocarlo como oc completada"
  const handleToggleManualProcessCheck = (order: ProductionOrder, stageId: ProcessStageId) => {
    const actingUser = currentUser || {
      id: 'u-op',
      username: 'operario',
      fullName: 'Operario de Acabados',
      role: 'operator'
    };

    const targetStage = order.stages.find((s) => s.id === stageId);
    // Ensure stage is placed/required so it can be completed
    if (targetStage?.required === false) {
      const specs: Record<string, any> = {};
      FINISHING_STAGES.forEach((st) => {
        const s = order.stages.find((stage) => stage.id === st.id);
        specs[st.id] = {
          required: st.id === stageId ? true : (s?.required !== false),
          type: s?.customFinishingDetail || 'Estándar',
          instructions: s?.notes || '',
          machine: s?.machine || st.defaultMachines[0]
        };
      });
      storageService.updateOrderFinishingProcesses(order.id, specs, actingUser as UserAccount);
    }

    if (onToggleCheckStage) {
      onToggleCheckStage(order.id, stageId);
    } else {
      const res = storageService.toggleStageCheck(order.id, stageId, actingUser as UserAccount);
      setFeedbackToast(res.message);
      setTimeout(() => setFeedbackToast(null), 3500);
    }
  };

  // 1-Click: Mark all finishing processes as completed (which finishes the OC!)
  const handleMarkAllFinished = (order: ProductionOrder) => {
    const actingUser = currentUser || {
      id: 'u-op',
      username: 'operario',
      fullName: 'Operario de Acabados',
      role: 'operator'
    };
    const specs: Record<string, any> = {};
    FINISHING_STAGES.forEach((st) => {
      const s = order.stages.find((stage) => stage.id === st.id);
      specs[st.id] = {
        required: true,
        type: s?.customFinishingDetail || 'Estándar',
        instructions: s?.notes || '',
        machine: s?.machine || st.defaultMachines[0]
      };
    });
    storageService.updateOrderFinishingProcesses(order.id, specs, actingUser as UserAccount);
    FINISHING_STAGES.forEach((st) => {
      storageService.updateStage(order.id, st.id, { status: 'completed' }, actingUser as UserAccount);
    });
    // Explicitly update dispatch to completed -> completes the OC
    storageService.updateStage(order.id, 'dispatch', { status: 'completed' }, actingUser as UserAccount);
    if (onToggleCheckStage) {
      onToggleCheckStage(order.id, 'dispatch');
    }
    setFeedbackToast(`✓ Todos los acabados marcados: ¡Orden ${order.id} finalizada como OC Completada!`);
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  // 1-Click: Unmark all finishing processes
  const handleUnmarkAll = (order: ProductionOrder) => {
    const actingUser = currentUser || {
      id: 'u-op',
      username: 'operario',
      fullName: 'Operario de Acabados',
      role: 'operator'
    };
    FINISHING_STAGES.forEach((st) => {
      storageService.updateStage(order.id, st.id, { status: 'pending' }, actingUser as UserAccount);
    });
    if (onToggleCheckStage) {
      onToggleCheckStage(order.id, 'dispatch');
    }
    setFeedbackToast(`✕ Se desmarcaron los acabados de ${order.id}`);
    setTimeout(() => setFeedbackToast(null), 3000);
  };

  // Requirement: "Que las op una vez terminadas en impresión se visualice en la estación de acabados, y los procesos se colocan manual"
  // All active orders whose printing stage is COMPLETED and are now in the finishing department
  const ordersFromPrinting = useMemo(() => {
    return orders
      .filter((o) => {
        if (o.status === 'finalizada' || o.status === 'entregada') return false;
        const printingStage = o.stages.find((s) => s.id === 'printing');
        return printingStage?.status === 'completed';
      })
      .sort((a, b) => {
        const aPlaced = a.stages.filter((s) => s.id !== 'printing' && s.required !== false).length;
        const bPlaced = b.stages.filter((s) => s.id !== 'printing' && s.required !== false).length;
        // Prioritize orders that need finishing processes placed manually
        if (aPlaced === 0 && bPlaced > 0) return -1;
        if (bPlaced === 0 && aPlaced > 0) return 1;
        const weight = { urgente: 4, alta: 3, normal: 2, baja: 1 };
        return weight[b.priority] - weight[a.priority];
      });
  }, [orders]);

  const ordersNeedingPlacementCount = useMemo(() => {
    return ordersFromPrinting.filter(
      (o) => o.stages.filter((s) => s.id !== 'printing' && s.required !== false).length === 0
    ).length;
  }, [ordersFromPrinting]);

  const ordersWithPlacementCount = useMemo(() => {
    return ordersFromPrinting.length - ordersNeedingPlacementCount;
  }, [ordersFromPrinting, ordersNeedingPlacementCount]);

  const ordersReadyForAuditCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.readyForAudit)).length;
  }, [ordersFromPrinting]);

  const ordersReadyForDeliveryCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.readyForDelivery)).length;
  }, [ordersFromPrinting]);

  const ordersInRevisionCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.inRevision)).length;
  }, [ordersFromPrinting]);

  const ordersInDieCutCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.inDieCut)).length;
  }, [ordersFromPrinting]);

  const ordersInThreadingCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.inThreading)).length;
  }, [ordersFromPrinting]);

  const ordersInMountingCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.inMounting)).length;
  }, [ordersFromPrinting]);

  const ordersInSpotUvCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.inSpotUv)).length;
  }, [ordersFromPrinting]);

  const ordersInLaminatingCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.inLaminating)).length;
  }, [ordersFromPrinting]);

  const ordersInFoilsCount = useMemo(() => {
    return ordersFromPrinting.filter((o) => Boolean(o.inFoils)).length;
  }, [ordersFromPrinting]);

  // All active orders in the plant that have finished printing and are in finishing
  const finishingOrders = useMemo(() => {
    return orders
      .filter((o) => {
        if (o.status === 'finalizada' || o.status === 'entregada') return false;
        const printingStage = o.stages.find((s) => s.id === 'printing');
        if (printingStage?.status !== 'completed') return false;

        // Search filter
        if (checklistSearchTerm) {
          const t = checklistSearchTerm.toLowerCase();
          const match =
            o.id.toLowerCase().includes(t) ||
            (o.itemCode && o.itemCode.toLowerCase().includes(t)) ||
            o.client.toLowerCase().includes(t) ||
            o.jobName.toLowerCase().includes(t);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const weight = { urgente: 4, alta: 3, normal: 2, baja: 1 };
        return weight[b.priority] - weight[a.priority];
      });
  }, [orders, checklistSearchTerm]);

  // Solo OCs ya impresas disponibles para colocar y marcar procesos de acabados por OP
  const ordersForProcessPlacement = useMemo(() => {
    return orders
      .filter((o) => {
        if (o.status === 'finalizada' || o.status === 'entregada') return false;

        const printingStage = o.stages.find((s) => s.id === 'printing');
        const isPrintingDone = printingStage?.status === 'completed';
        if (!isPrintingDone) return false;

        const placedFinishes = o.stages.filter((s) => s.id !== 'printing' && s.required !== false);
        const needsPlacement = placedFinishes.length === 0;

        // Status filter
        if (opFilterStatus === 'needs_placement' && !needsPlacement) return false;
        if (opFilterStatus === 'placed' && needsPlacement) return false;
        if (opFilterStatus === 'in_revision' && !o.inRevision) return false;
        if (opFilterStatus === 'in_die_cut' && !o.inDieCut) return false;
        if (opFilterStatus === 'in_threading' && !o.inThreading) return false;
        if (opFilterStatus === 'in_mounting' && !o.inMounting) return false;
        if (opFilterStatus === 'in_spot_uv' && !o.inSpotUv) return false;
        if (opFilterStatus === 'in_laminating' && !o.inLaminating) return false;
        if (opFilterStatus === 'in_foils' && !o.inFoils) return false;
        if (opFilterStatus === 'ready_for_audit' && !o.readyForAudit) return false;
        if (opFilterStatus === 'ready_for_delivery' && !o.readyForDelivery) return false;

        // Search filter
        if (opSearchTerm) {
          const t = opSearchTerm.toLowerCase();
          const match =
            o.id.toLowerCase().includes(t) ||
            (o.itemCode && o.itemCode.toLowerCase().includes(t)) ||
            o.client.toLowerCase().includes(t) ||
            o.jobName.toLowerCase().includes(t);
          if (!match) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const aPlaced = a.stages.filter((s) => s.id !== 'printing' && s.required !== false).length;
        const bPlaced = b.stages.filter((s) => s.id !== 'printing' && s.required !== false).length;

        // OPs finished in printing that need placement come first
        if (aPlaced === 0 && bPlaced > 0) return -1;
        if (bPlaced === 0 && aPlaced > 0) return 1;

        // Priority weighting
        const weight = { urgente: 4, alta: 3, normal: 2, baja: 1 };
        return weight[b.priority] - weight[a.priority];
      });
  }, [orders, opFilterStatus, opSearchTerm]);


  const handleExecuteCheck = (orderId: string, stageId: ProcessStageId) => {
    if (onToggleCheckStage) {
      onToggleCheckStage(orderId, stageId);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      const result = storageService.toggleStageCheck(orderId, stageId, actingUser as UserAccount);
      setFeedbackToast(result.message);
      setTimeout(() => setFeedbackToast(null), 3500);
    }
  };

  const handleDeliverOrder = (order: ProductionOrder) => {
    if (onMarkDelivered) {
      onMarkDelivered(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.markOrderDelivered(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(`📦 OP ${order.id} marcada como ENTREGADA y eliminada de la lista`);
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleAuditReady = (order: ProductionOrder) => {
    const nextReady = !order.readyForAudit;
    if (onToggleReadyForAudit) {
      onToggleReadyForAudit(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderReadyForAudit(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextReady
        ? `📋 OP ${order.id} marcada como LISTO PARA AUDITORÍA`
        : `📋 OP ${order.id}: se retiró la marca Listo para Auditoría`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleDeliveryReady = (order: ProductionOrder) => {
    const nextReady = !order.readyForDelivery;
    if (onToggleReadyForDelivery) {
      onToggleReadyForDelivery(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderReadyForDelivery(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextReady
        ? `🚚 OP ${order.id} marcada como LISTO POR ENTREGAR`
        : `🚚 OP ${order.id}: se retiró la marca Listo por Entregar`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleRevision = (order: ProductionOrder) => {
    const nextState = !order.inRevision;
    if (onToggleInRevision) {
      onToggleInRevision(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderInRevision(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextState
        ? `🔍 OP ${order.id} marcada como EN REVISIÓN`
        : `🔍 OP ${order.id}: se retiró la marca En Revisión`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleDieCut = (order: ProductionOrder) => {
    const nextState = !order.inDieCut;
    if (onToggleInDieCut) {
      onToggleInDieCut(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderInDieCut(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextState
        ? `✂️ OP ${order.id} marcada como EN TROQUELADO`
        : `✂️ OP ${order.id}: se retiró la marca En Troquelado`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleThreading = (order: ProductionOrder) => {
    const nextState = !order.inThreading;
    if (onToggleInThreading) {
      onToggleInThreading(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderInThreading(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextState
        ? `🧵 OP ${order.id} marcada como EN ENHEBRADO`
        : `🧵 OP ${order.id}: se retiró la marca En Enhebrado`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleMounting = (order: ProductionOrder) => {
    const nextState = !order.inMounting;
    if (onToggleInMounting) {
      onToggleInMounting(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderInMounting(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextState
        ? `📚 OP ${order.id} marcada como EN CONTRAPLACADO`
        : `📚 OP ${order.id}: se retiró la marca En Contraplacado`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleSpotUv = (order: ProductionOrder) => {
    const nextState = !order.inSpotUv;
    if (onToggleInSpotUv) {
      onToggleInSpotUv(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderInSpotUv(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextState
        ? `☀️ OP ${order.id} marcada como EN UV SECTORIZADO`
        : `☀️ OP ${order.id}: se retiró la marca En UV Sectorizado`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleLaminating = (order: ProductionOrder) => {
    const nextState = !order.inLaminating;
    if (onToggleInLaminating) {
      onToggleInLaminating(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderInLaminating(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextState
        ? `🛡️ OP ${order.id} marcada como EN PLASTIFICADO`
        : `🛡️ OP ${order.id}: se retiró la marca En Plastificado`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const handleToggleFoils = (order: ProductionOrder) => {
    const nextState = !order.inFoils;
    if (onToggleInFoils) {
      onToggleInFoils(order.id);
    } else {
      const actingUser = currentUser || {
        id: 'u-op',
        username: 'operario',
        fullName: 'Operario de Acabados',
        role: 'operator'
      };
      storageService.toggleOrderInFoils(order.id, actingUser as UserAccount);
    }
    setFeedbackToast(
      nextState
        ? `✨ OP ${order.id} marcada como EN FOILS`
        : `✨ OP ${order.id}: se retiró la marca En Foils`
    );
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  return (
    <div className="space-y-6">
      {/* Station Selector Bar: EXCLUSIVELY Finishing Stages (No Impresión!) */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-md space-y-3">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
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
              {viewMode === 'by_order'
                ? 'Colocar Procesos de Acabados por Orden de Trabajo (OP)'
                : 'Ruta Secuencial de Acabados por Orden de Trabajo'}
            </h2>
          </div>

          {/* View mode toggle: By OP vs Checklist view */}
          <div className="flex items-center space-x-2">
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs gap-1">
              <button
                type="button"
                onClick={() => setViewMode('by_order')}
                className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg font-bold transition-all ${
                  viewMode === 'by_order'
                    ? 'bg-cyan-600 text-white shadow ring-1 ring-cyan-400/50'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-cyan-300" />
                <span>Colocar Procesos por OP</span>
                {ordersNeedingPlacementCount > 0 && (
                  <span className="bg-amber-400 text-slate-950 text-[10px] font-black px-1.5 py-0.2 rounded-full ml-1 animate-pulse">
                    {ordersNeedingPlacementCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setViewMode('checklist')}
                className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg font-bold transition-all ${
                  viewMode === 'checklist'
                    ? 'bg-cyan-600 text-white shadow ring-1 ring-cyan-400/50'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>Checklist por Proceso</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Toast if any */}
      {feedbackToast && (
        <div className="p-3 bg-cyan-950 border border-cyan-500 rounded-xl text-xs text-cyan-100 flex items-center justify-between shadow-lg animate-in fade-in duration-150">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{feedbackToast}</span>
          </div>
          <button onClick={() => setFeedbackToast(null)} className="text-cyan-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* BANDEJA DEDICADA: ÓRDENES TERMINADAS EN IMPRESIÓN (TRANSFERIDAS A ACABADOS) */}
      <div className="bg-slate-900 border border-cyan-800/70 rounded-2xl p-4 sm:p-5 shadow-xl space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-start sm:items-center space-x-3">
            <div className="p-2.5 bg-cyan-950 border border-cyan-700/80 rounded-xl text-cyan-400 shadow-inner">
              <Inbox className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center space-x-2">
                  <span>Órdenes Terminadas en Impresión (Pasan a Acabados)</span>
                </h3>
                <span className="font-mono text-xs font-bold text-cyan-300 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800">
                  {ordersFromPrinting.length} listas
                </span>
                {ordersNeedingPlacementCount > 0 && (
                  <span className="text-[10px] font-black text-amber-300 bg-amber-950 px-2.5 py-0.5 rounded border border-amber-600/80 animate-pulse flex items-center space-x-1">
                    <AlertTriangle className="w-3 h-3 text-amber-400" />
                    <span>{ordersNeedingPlacementCount} pendientes de colocar procesos</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Una vez concluido el tiraje en prensa, las OPs se reciben en esta estación donde <strong>los procesos de acabados se colocan de forma manual</strong>.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowIncomingPanel(!showIncomingPanel)}
            className="self-start sm:self-auto text-xs text-cyan-300 hover:text-white font-semibold flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-700 transition-colors shadow-sm"
          >
            <span>{showIncomingPanel ? 'Plegar Bandeja' : `Desplegar Bandeja (${ordersFromPrinting.length})`}</span>
            {showIncomingPanel ? <ChevronUp className="w-3.5 h-3.5 text-cyan-400" /> : <ChevronDown className="w-3.5 h-3.5 text-cyan-400" />}
          </button>
        </div>

        {showIncomingPanel && (
          <div className="space-y-3 pt-1">
            {ordersFromPrinting.length === 0 ? (
              <div className="p-8 text-center text-slate-500 bg-slate-950/60 rounded-xl border border-slate-800/80 text-xs space-y-1">
                <Printer className="w-8 h-8 text-slate-600 mx-auto mb-1.5" />
                <p className="font-semibold text-slate-400">No hay órdenes pendientes transferidas de impresión en este momento.</p>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                  Al completar la etapa de «Impresión» en el Tablero de Planta, las OPs aparecerán automáticamente en esta bandeja para colocar sus acabados técnicos manualmente.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                      <th className="py-2.5 px-3 w-28">Prioridad</th>
                      <th className="py-2.5 px-3 w-36">OP / Cód.</th>
                      <th className="py-2.5 px-3 min-w-[180px]">Cliente / Trabajo / Material</th>
                      <th className="py-2.5 px-3 w-24 text-right">Saldo</th>
                      <th className="py-2.5 px-3 min-w-[180px]">Procesos Colocados</th>
                      <th className="py-2.5 px-3 min-w-[290px] text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs text-slate-200">
                    {ordersFromPrinting.map((order) => {
                      const placedFinishes = order.stages.filter((s) => s.id !== 'printing' && s.required !== false);
                      const needsPlacement = placedFinishes.length === 0;
                      const isExpanded = expandedIncomingOrderIds.has(order.id);

                      return (
                        <React.Fragment key={order.id}>
                          <tr
                            className={`transition-colors ${
                              needsPlacement
                                ? 'bg-amber-950/15 hover:bg-amber-950/25'
                                : 'hover:bg-slate-900/70'
                            }`}
                          >
                            {/* 1. Prioridad */}
                            <td className="py-3 px-3 whitespace-nowrap align-top">
                              <PriorityBadge
                                priority={order.priority}
                                priorityMode={order.priorityMode || 'auto'}
                                deliveryDate={order.deliveryDate}
                                orderId={order.id}
                                size="sm"
                              />
                              <div className="text-[10px] font-mono text-emerald-400 mt-1 flex items-center space-x-1">
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span>Prensa OK</span>
                              </div>
                            </td>

                            {/* 2. OP / Cód. */}
                            <td className="py-3 px-3 whitespace-nowrap align-top">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-mono text-xs font-black text-cyan-400 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800/80">
                                  {order.id}
                                </span>
                                {order.itemCode && (
                                  <span className="font-mono text-[10px] font-bold text-amber-300 bg-amber-950/60 border border-amber-800/60 px-1.5 py-0.5 rounded">
                                    {order.itemCode}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1 mt-1">
                                {order.inRevision && (
                                  <span className="text-[9px] font-mono font-bold text-amber-200 bg-amber-950/90 border border-amber-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Eye className="w-2.5 h-2.5 text-amber-300" />
                                    <span>En Revisión</span>
                                  </span>
                                )}
                                {order.inDieCut && (
                                  <span className="text-[9px] font-mono font-bold text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Scissors className="w-2.5 h-2.5 text-indigo-300" />
                                    <span>En Troquelado</span>
                                  </span>
                                )}
                                {order.inThreading && (
                                  <span className="text-[9px] font-mono font-bold text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Link2 className="w-2.5 h-2.5 text-fuchsia-300" />
                                    <span>En Enhebrado</span>
                                  </span>
                                )}
                                {order.inMounting && (
                                  <span className="text-[9px] font-mono font-bold text-teal-200 bg-teal-950/90 border border-teal-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Layers className="w-2.5 h-2.5 text-teal-300" />
                                    <span>En Contraplacado</span>
                                  </span>
                                )}
                                {order.inSpotUv && (
                                  <span className="text-[9px] font-mono font-bold text-lime-200 bg-lime-950/90 border border-lime-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Sun className="w-2.5 h-2.5 text-lime-300" />
                                    <span>En UV Sectorizado</span>
                                  </span>
                                )}
                                {order.inLaminating && (
                                  <span className="text-[9px] font-mono font-bold text-orange-200 bg-orange-950/90 border border-orange-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Shield className="w-2.5 h-2.5 text-orange-300" />
                                    <span>En Plastificado</span>
                                  </span>
                                )}
                                {order.inFoils && (
                                  <span className="text-[9px] font-mono font-bold text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Sparkles className="w-2.5 h-2.5 text-yellow-300" />
                                    <span>En Foils</span>
                                  </span>
                                )}
                                {order.readyForAudit && (
                                  <span className="text-[9px] font-mono font-bold text-violet-200 bg-violet-950/90 border border-violet-600/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <ClipboardCheck className="w-2.5 h-2.5 text-violet-300" />
                                    <span>Auditoría</span>
                                  </span>
                                )}
                                {order.readyForDelivery && (
                                  <span className="text-[9px] font-mono font-bold text-sky-200 bg-sky-950/90 border border-sky-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <Truck className="w-2.5 h-2.5 text-sky-300" />
                                    <span>Por Entregar</span>
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 3. Cliente / Trabajo / Material */}
                            <td className="py-3 px-3 align-top max-w-xs">
                              <div className="text-[11px] text-slate-400 font-semibold truncate">{order.client}</div>
                              <div className="font-bold text-white text-xs line-clamp-1 mt-0.5">{order.jobName}</div>
                              <div className="text-[11px] text-slate-400 truncate mt-0.5" title={order.paper}>
                                Material: <span className="text-slate-200">{order.paper || 'No especificado'}</span>
                              </div>
                              {order.finishingDetails && (
                                <div className="mt-1 text-[10px] text-cyan-300 line-clamp-1" title={order.finishingDetails}>
                                  <span className="text-cyan-400 font-bold uppercase mr-1">Excel:</span>
                                  {order.finishingDetails}
                                </div>
                              )}
                            </td>

                            {/* 4. Saldo */}
                            <td className="py-3 px-3 whitespace-nowrap text-right align-top font-mono">
                              <div className="font-extrabold text-white text-xs">
                                {formatQuantity(order.quantity)}
                              </div>
                              <div className="text-[10px] text-cyan-400">
                                {formatQuantity(order.sheetsInRun || 0)} plg
                              </div>
                            </td>

                            {/* 5. Procesos Colocados */}
                            <td className="py-3 px-3 align-top">
                              {needsPlacement ? (
                                <span className="inline-flex items-center space-x-1 text-[10px] font-bold text-amber-300 bg-amber-950/70 border border-amber-600/70 px-2 py-0.5 rounded">
                                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                                  <span>Pendiente colocar manual</span>
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  <div className="text-[10px] text-cyan-300 font-bold">
                                    {placedFinishes.length} colocados ·{' '}
                                    <span className="text-slate-300 font-mono">
                                      {PRINTING_STAGES.find((s) => s.id === order.currentStageId)?.shortName || order.currentStageId}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {placedFinishes.map((pf) => (
                                      <span
                                        key={pf.id}
                                        className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                                          pf.status === 'completed'
                                            ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                                            : pf.status === 'in_progress'
                                            ? 'bg-cyan-950 text-cyan-300 border-cyan-700 animate-pulse'
                                            : 'bg-slate-800 text-slate-300 border-slate-700'
                                        }`}
                                      >
                                        {PRINTING_STAGES.find((s) => s.id === pf.id)?.shortName || pf.name}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </td>

                            {/* 6. Acciones */}
                            <td className="py-3 px-3 text-right align-top">
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleIncomingOrderAccordion(order.id)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    isExpanded
                                      ? 'bg-cyan-900 text-cyan-100 border-cyan-600'
                                      : needsPlacement
                                      ? 'bg-amber-600 hover:bg-amber-500 text-slate-950 border-amber-500'
                                      : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700'
                                  }`}
                                >
                                  <SlidersHorizontal className="w-3 h-3" />
                                  <span>{isExpanded ? 'Plegar' : needsPlacement ? '+ Colocar' : 'Ver / Colocar'}</span>
                                  {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleRevision(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.inRevision
                                      ? 'bg-amber-600 hover:bg-amber-500 text-slate-950 border-amber-400'
                                      : 'bg-amber-950/50 hover:bg-amber-900/70 text-amber-200 border-amber-700/80'
                                  }`}
                                  title="Marcar / quitar EN REVISION"
                                >
                                  <Eye className="w-3 h-3 shrink-0" />
                                  <span>{order.inRevision ? '✓ EN REVISION' : 'EN REVISION'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleDieCut(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.inDieCut
                                      ? 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400'
                                      : 'bg-indigo-950/50 hover:bg-indigo-900/70 text-indigo-200 border-indigo-700/80'
                                  }`}
                                  title="Marcar / quitar EN TROQUELADO"
                                >
                                  <Scissors className="w-3 h-3 shrink-0" />
                                  <span>{order.inDieCut ? '✓ EN TROQUELADO' : 'EN TROQUELADO'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleThreading(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.inThreading
                                      ? 'bg-fuchsia-600 hover:bg-fuchsia-500 text-white border-fuchsia-400'
                                      : 'bg-fuchsia-950/50 hover:bg-fuchsia-900/70 text-fuchsia-200 border-fuchsia-700/80'
                                  }`}
                                  title="Marcar / quitar EN ENHEBRADO"
                                >
                                  <Link2 className="w-3 h-3 shrink-0" />
                                  <span>{order.inThreading ? '✓ EN ENHEBRADO' : 'EN ENHEBRADO'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleMounting(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.inMounting
                                      ? 'bg-teal-600 hover:bg-teal-500 text-white border-teal-400'
                                      : 'bg-teal-950/50 hover:bg-teal-900/70 text-teal-200 border-teal-700/80'
                                  }`}
                                  title="Marcar / quitar EN CONTRAPLACADO"
                                >
                                  <Layers className="w-3 h-3 shrink-0" />
                                  <span>{order.inMounting ? '✓ EN CONTRAPLACADO' : 'EN CONTRAPLACADO'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleSpotUv(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.inSpotUv
                                      ? 'bg-lime-600 hover:bg-lime-500 text-slate-950 border-lime-400'
                                      : 'bg-lime-950/50 hover:bg-lime-900/70 text-lime-200 border-lime-700/80'
                                  }`}
                                  title="Marcar / quitar EN UV SECTORIZADO"
                                >
                                  <Sun className="w-3 h-3 shrink-0" />
                                  <span>{order.inSpotUv ? '✓ EN UV SECTORIZADO' : 'EN UV SECTORIZADO'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleLaminating(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.inLaminating
                                      ? 'bg-orange-600 hover:bg-orange-500 text-white border-orange-400'
                                      : 'bg-orange-950/50 hover:bg-orange-900/70 text-orange-200 border-orange-700/80'
                                  }`}
                                  title="Marcar / quitar EN PLASTIFICADO"
                                >
                                  <Shield className="w-3 h-3 shrink-0" />
                                  <span>{order.inLaminating ? '✓ EN PLASTIFICADO' : 'EN PLASTIFICADO'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleFoils(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.inFoils
                                      ? 'bg-yellow-500 hover:bg-yellow-400 text-slate-950 border-yellow-300'
                                      : 'bg-yellow-950/50 hover:bg-yellow-900/70 text-yellow-200 border-yellow-700/80'
                                  }`}
                                  title="Marcar / quitar EN FOILS"
                                >
                                  <Sparkles className="w-3 h-3 shrink-0" />
                                  <span>{order.inFoils ? '✓ EN FOILS' : 'EN FOILS'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleAuditReady(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.readyForAudit
                                      ? 'bg-violet-600 hover:bg-violet-500 text-white border-violet-400'
                                      : 'bg-violet-950/50 hover:bg-violet-900/70 text-violet-200 border-violet-700/80'
                                  }`}
                                  title="Marcar / quitar Listo para Auditoría"
                                >
                                  <ClipboardCheck className="w-3 h-3 shrink-0" />
                                  <span>{order.readyForAudit ? '✓ Auditoría' : 'Listo Auditoría'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleDeliveryReady(order)}
                                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                    order.readyForDelivery
                                      ? 'bg-sky-600 hover:bg-sky-500 text-white border-sky-400'
                                      : 'bg-sky-950/50 hover:bg-sky-900/70 text-sky-200 border-sky-700/80'
                                  }`}
                                  title="Marcar / quitar LISTO POR ENTREGAR"
                                >
                                  <Truck className="w-3 h-3 shrink-0" />
                                  <span>{order.readyForDelivery ? '✓ LISTO POR ENTREGAR' : 'LISTO POR ENTREGAR'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeliverOrder(order)}
                                  className="py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center space-x-1 bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 transition-all"
                                  title="Marcar esta OP como Entregada y eliminarla de la lista"
                                >
                                  <PackageCheck className="w-3 h-3" />
                                  <span>Entregado</span>
                                </button>
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-900/90">
                              <td colSpan={6} className="p-3 border-t border-slate-800/80">
                                <FinishingProcessAccordion
                                  order={order}
                                  currentUser={currentUser}
                                  defaultExpanded={true}
                                  compact={true}
                                  titlePrefix={`OP ${order.id}`}
                                />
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
        )}
      </div>

      {/* VIEW MODE: COLOCAR PROCESOS POR OP */}
      {viewMode === 'by_order' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Controls Bar: Search & Status Filters */}
          <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-md">
            {/* Filter Pills */}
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
                Todas las OCs Impresas ({ordersFromPrinting.length})
              </button>

              <button
                type="button"
                onClick={() => setOpFilterStatus('needs_placement')}
                className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all ${
                  opFilterStatus === 'needs_placement'
                    ? 'bg-amber-600 text-slate-950 shadow'
                    : 'bg-slate-950 text-amber-300 hover:text-white border border-slate-800'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>⚠️ Pendientes de Colocar ({ordersNeedingPlacementCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setOpFilterStatus('placed')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-all ${
                  opFilterStatus === 'placed'
                    ? 'bg-cyan-600 text-white shadow'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                ✓ Con Procesos Colocados ({ordersWithPlacementCount})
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
                placeholder="Buscar por OP, cliente, trabajo..."
                className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 shadow-inner"
              />
            </div>
          </div>

          {/* Helper Tips Banner */}
          <div className="p-3 bg-gradient-to-r from-cyan-950/40 via-slate-900 to-slate-950 border border-cyan-800/40 rounded-xl text-xs text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>
                <strong>Control de Acabados por OP:</strong> Marca manualmente cada uno de los <strong>9 procesos de acabados</strong> (PLASTIFICADO, UV SECTORIZADO, REPUJADO, CONTRAPLACADO, REVISIÓN PLIEGOS, CORTE, TROQUELADO, CALIDAD, DESPACHO). Al marcar <strong>DESPACHO</strong> se coloca la orden como <strong>OC Completada</strong>.
              </span>
            </div>
            <span className="text-[11px] font-mono text-cyan-400 whitespace-nowrap">
              {ordersForProcessPlacement.length} OPs listadas
            </span>
          </div>

          {/* List of OPs (Table View) */}
          {ordersForProcessPlacement.length === 0 ? (
            <div className="p-12 text-center text-slate-500 bg-slate-900 rounded-2xl border border-slate-800 text-xs space-y-1">
              <p className="font-semibold text-slate-400">
                No se encontraron OCs ya impresas en acabados con los filtros seleccionados.
              </p>
              <p className="text-[11px] text-slate-500">
                Solo aparecen aquí las órdenes cuya etapa de Impresión haya sido completada.
              </p>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                      <th className="py-3 px-3 w-28">Prioridad / Entrega</th>
                      <th className="py-3 px-3 w-36">OP / Estado</th>
                      <th className="py-3 px-3 min-w-[180px]">Cliente / Trabajo / Material</th>
                      <th className="py-3 px-3 w-28 text-right">Saldo / Etapa</th>
                      <th className="py-3 px-3 min-w-[280px]">Procesos de Acabados (1-clic)</th>
                      <th className="py-3 px-3 min-w-[270px] text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs text-slate-200">
                    {ordersForProcessPlacement.map((order) => {
                      const printingStage = order.stages.find((s) => s.id === 'printing');
                      const isPrintingDone = printingStage?.status === 'completed';
                      const placedFinishes = order.stages.filter((s) => s.id !== 'printing' && s.required !== false);
                      const needsPlacement = placedFinishes.length === 0;
                      const isExpanded = expandedByOrderIds.has(order.id);
                      const currentStageDef = PRINTING_STAGES.find((s) => s.id === order.currentStageId);
                      const completedCount = order.stages.filter((s) => s.id !== 'printing' && s.status === 'completed').length;

                      return (
                        <React.Fragment key={order.id}>
                          <tr
                            className={`transition-colors ${
                              needsPlacement
                                ? 'bg-amber-950/15 hover:bg-amber-950/25'
                                : 'hover:bg-slate-800/40'
                            }`}
                          >
                            {/* 1. Prioridad & Entrega */}
                            <td className="py-3.5 px-3 whitespace-nowrap align-top">
                              <PriorityBadge
                                priority={order.priority}
                                priorityMode={order.priorityMode || 'auto'}
                                deliveryDate={order.deliveryDate}
                                orderId={order.id}
                                interactive={true}
                                size="sm"
                              />
                              <div className="font-mono font-bold text-amber-400 text-[11px] mt-1.5">
                                {new Date(order.deliveryDate).toLocaleDateString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric'
                                })}
                              </div>
                              {isPrintingDone ? (
                                <div className="text-[10px] font-mono font-bold text-emerald-400 mt-1 flex items-center space-x-1">
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span>Prensa OK</span>
                                </div>
                              ) : null}
                            </td>

                            {/* 2. OP & Badges */}
                            <td className="py-3.5 px-3 whitespace-nowrap align-top">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-mono text-xs font-black text-cyan-400 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800">
                                  {order.id}
                                </span>
                                {order.itemCode && (
                                  <span className="font-mono text-[10px] font-bold text-amber-300 bg-amber-950/60 border border-amber-800 px-1.5 py-0.5 rounded">
                                    {order.itemCode}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-col items-start gap-1 mt-1.5">
                                {order.status === 'finalizada' && (
                                  <span className="text-[9px] font-mono font-black text-emerald-300 bg-emerald-950/90 border border-emerald-500/80 px-1.5 py-0.5 rounded inline-flex items-center space-x-1">
                                    <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
                                    <span>OC COMPLETADA</span>
                                  </span>
                                )}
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

                            {/* 3. Cliente / Trabajo / Material / Comentario */}
                            <td className="py-3.5 px-3 align-top max-w-xs">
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

                            {/* 4. Saldo & Etapa Actual */}
                            <td className="py-3.5 px-3 whitespace-nowrap text-right align-top">
                              <div className="font-mono font-extrabold text-white text-xs">
                                {formatQuantity(order.quantity)}
                              </div>
                              {order.sheetsInRun ? (
                                <div className="font-mono text-[10px] text-cyan-400 font-semibold">
                                  {formatQuantity(order.sheetsInRun)} plg
                                </div>
                              ) : null}
                              <div className="text-[10px] font-bold text-cyan-300 mt-1">
                                {currentStageDef?.shortName || currentStageDef?.name || order.currentStageId}
                              </div>
                            </td>

                            {/* 5. Procesos de Acabados (9 check pills inline) */}
                            <td className="py-3.5 px-3 align-top">
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-[10px] font-bold text-slate-400">
                                  {completedCount}/9 completados
                                </span>
                                <div className="flex items-center space-x-1">
                                  <button
                                    type="button"
                                    onClick={() => handleMarkAllFinished(order)}
                                    className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/80"
                                    title="Marcar todos los acabados (Completar OC)"
                                  >
                                    ✓ Todos
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleUnmarkAll(order)}
                                    className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-950 hover:bg-slate-800 text-slate-400 border border-slate-800"
                                    title="Desmarcar todos"
                                  >
                                    ✕ Limpiar
                                  </button>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {FINISHING_STAGES.map((stageDef, sIdx) => {
                                  const stage = order.stages.find((s) => s.id === stageDef.id);
                                  const isCompleted = stage?.status === 'completed';
                                  const isDispatch = stageDef.id === 'dispatch';

                                  return (
                                    <button
                                      key={stageDef.id}
                                      type="button"
                                      onClick={() => handleToggleManualProcessCheck(order, stageDef.id)}
                                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center space-x-1 transition-all ${
                                        isCompleted
                                          ? 'bg-emerald-950/90 border-emerald-600 text-emerald-200'
                                          : isDispatch
                                          ? 'bg-amber-950/40 border-amber-600/70 text-amber-200 hover:bg-amber-950/70'
                                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-cyan-500 hover:text-cyan-200'
                                      }`}
                                      title={
                                        isCompleted
                                          ? `✓ [${stageDef.name}] marcado. Clic para desmarcar`
                                          : isDispatch
                                          ? 'Clic para marcar DESPACHO y completar la OC'
                                          : `Clic para marcar [${stageDef.name}]`
                                      }
                                    >
                                      <span className="font-mono text-[9px] opacity-75">#{sIdx + 1}</span>
                                      <span>{stageDef.shortName}</span>
                                      {isCompleted && <Check className="w-2.5 h-2.5 text-emerald-400" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>

                            {/* 6. Acciones */}
                            <td className="py-3.5 px-3 text-right align-top">
                              <div className="flex flex-col items-end gap-1.5">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleByOrderAccordion(order.id)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center space-x-1 border transition-all ${
                                      isExpanded
                                        ? 'bg-cyan-900 text-cyan-100 border-cyan-600'
                                        : 'bg-slate-950 text-cyan-300 hover:text-white border-slate-800 hover:bg-slate-800'
                                    }`}
                                    title="Configurar Especificaciones y Máquinas"
                                  >
                                    <SlidersHorizontal className="w-3 h-3 text-cyan-400" />
                                    <span>Specs</span>
                                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onOpenTravelerModal(order)}
                                    className="px-2 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white flex items-center space-x-1 bg-slate-950 border border-slate-800 hover:bg-slate-800"
                                    title="Hoja de Ruta"
                                  >
                                    <Printer className="w-3 h-3" />
                                    <span>Ruta</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleDeliverOrder(order)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 flex items-center space-x-1 transition-colors"
                                    title="Marcar OP como Entregada y eliminarla de la lista"
                                  >
                                    <PackageCheck className="w-3 h-3" />
                                    <span>Entregado</span>
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-1.5">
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

                          {isExpanded && (
                            <tr className="bg-slate-950/70">
                              <td colSpan={6} className="p-4 border-t border-slate-800/80">
                                <FinishingProcessAccordion
                                  order={order}
                                  currentUser={currentUser}
                                  defaultExpanded={true}
                                  compact={false}
                                  titlePrefix={`OP ${order.id}`}
                                />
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
        </div>
      )}

      {/* VIEW MODE: CHECKLIST VIEW (Lista completa de órdenes con Checklist Secuencial) */}
      {viewMode === 'checklist' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <ListChecks className="w-4 h-4 text-cyan-400" />
                <span>Checklist Secuencial de Acabados por Trabajo ({finishingOrders.length})</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Marca los acabados con un clic en cada paso siguiendo estrictamente el orden del proceso técnico.
              </p>
            </div>

            <div className="w-full sm:w-72">
              <input
                type="text"
                value={checklistSearchTerm}
                onChange={(e) => setChecklistSearchTerm(e.target.value)}
                placeholder="Filtrar por OP, cliente o trabajo..."
                className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
              />
            </div>
          </div>

          <div className="space-y-4">
            {finishingOrders.length === 0 ? (
              <div className="p-12 text-center text-slate-500 bg-slate-900 rounded-2xl border border-slate-800 text-xs">
                No hay órdenes activas en el área de acabados con los criterios de búsqueda.
              </div>
            ) : (
              finishingOrders.map((order) => {
                const currentStageDef = PRINTING_STAGES.find((s) => s.id === order.currentStageId);

                return (
                  <div
                    key={order.id}
                    className="p-5 bg-slate-900 border border-slate-800 rounded-2xl shadow-md space-y-4"
                  >
                    {/* Header info */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-sm font-black text-cyan-400 bg-cyan-950 px-2.5 py-0.5 rounded border border-cyan-800/80">
                            {order.id}
                          </span>
                          {order.itemCode && (
                            <span className="font-mono text-xs font-bold text-amber-300 bg-amber-950/60 border border-amber-800/60 px-2 py-0.5 rounded">
                              {order.itemCode}
                            </span>
                          )}
                          <PriorityBadge
                            priority={order.priority}
                            priorityMode={order.priorityMode || 'auto'}
                            deliveryDate={order.deliveryDate}
                            orderId={order.id}
                            interactive={true}
                            size="sm"
                            showModeIndicator={true}
                          />
                          <span className="text-slate-500">·</span>
                          <span className="text-xs font-semibold text-slate-300">
                            {order.client}
                          </span>
                          {order.inRevision && (
                            <span className="text-[10px] font-mono font-black text-amber-200 bg-amber-950/90 border border-amber-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Eye className="w-3 h-3 text-amber-300" />
                              <span>EN REVISIÓN</span>
                            </span>
                          )}
                          {order.inDieCut && (
                            <span className="text-[10px] font-mono font-black text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Scissors className="w-3 h-3 text-indigo-300" />
                              <span>EN TROQUELADO</span>
                            </span>
                          )}
                          {order.inThreading && (
                            <span className="text-[10px] font-mono font-black text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Link2 className="w-3 h-3 text-fuchsia-300" />
                              <span>EN ENHEBRADO</span>
                            </span>
                          )}
                          {order.inMounting && (
                            <span className="text-[10px] font-mono font-black text-teal-200 bg-teal-950/90 border border-teal-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Layers className="w-3 h-3 text-teal-300" />
                              <span>EN CONTRAPLACADO</span>
                            </span>
                          )}
                          {order.inSpotUv && (
                            <span className="text-[10px] font-mono font-black text-lime-200 bg-lime-950/90 border border-lime-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Sun className="w-3 h-3 text-lime-300" />
                              <span>EN UV SECTORIZADO</span>
                            </span>
                          )}
                          {order.inLaminating && (
                            <span className="text-[10px] font-mono font-black text-orange-200 bg-orange-950/90 border border-orange-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Shield className="w-3 h-3 text-orange-300" />
                              <span>EN PLASTIFICADO</span>
                            </span>
                          )}
                          {order.inFoils && (
                            <span className="text-[10px] font-mono font-black text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Sparkles className="w-3 h-3 text-yellow-300" />
                              <span>EN FOILS</span>
                            </span>
                          )}
                          {order.readyForAudit && (
                            <span className="text-[10px] font-mono font-black text-violet-200 bg-violet-950/90 border border-violet-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <ClipboardCheck className="w-3 h-3 text-violet-300" />
                              <span>LISTO PARA AUDITORÍA</span>
                            </span>
                          )}
                          {order.readyForDelivery && (
                            <span className="text-[10px] font-mono font-black text-sky-200 bg-sky-950/90 border border-sky-500/80 px-2 py-0.5 rounded flex items-center space-x-1">
                              <Truck className="w-3 h-3 text-sky-300" />
                              <span>LISTO POR ENTREGAR</span>
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-base text-white mt-1">
                          {order.jobName}
                        </h4>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Material: <span className="text-slate-200 font-semibold">{order.paper || 'No especificado'}</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <div className="text-right">
                          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                            Saldo:
                          </span>
                          <span className="font-mono font-bold text-white">
                            {formatQuantity(order.quantity)}
                          </span>
                          {order.sheetsInRun ? (
                            <span className="font-mono text-[10px] text-cyan-400 block font-semibold">
                              {formatQuantity(order.sheetsInRun)} plg
                            </span>
                          ) : null}
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                            Etapa Actual:
                          </span>
                          <span className="font-bold text-cyan-300">
                            {currentStageDef?.name || order.currentStageId}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleRevision(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.inRevision
                              ? 'bg-amber-600 hover:bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-950/60'
                              : 'bg-amber-950/60 hover:bg-amber-900/80 text-amber-200 border-amber-700/80'
                          }`}
                          title="Indicar que esta OP está EN REVISION"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{order.inRevision ? '✓ EN REVISION' : 'EN REVISION'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDieCut(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.inDieCut
                              ? 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400 shadow-md shadow-indigo-950/60'
                              : 'bg-indigo-950/60 hover:bg-indigo-900/80 text-indigo-200 border-indigo-700/80'
                          }`}
                          title="Indicar que esta OP está EN TROQUELADO"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          <span>{order.inDieCut ? '✓ EN TROQUELADO' : 'EN TROQUELADO'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleThreading(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.inThreading
                              ? 'bg-fuchsia-600 hover:bg-fuchsia-500 text-white border-fuchsia-400 shadow-md shadow-fuchsia-950/60'
                              : 'bg-fuchsia-950/60 hover:bg-fuchsia-900/80 text-fuchsia-200 border-fuchsia-700/80'
                          }`}
                          title="Indicar que esta OP está EN ENHEBRADO"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{order.inThreading ? '✓ EN ENHEBRADO' : 'EN ENHEBRADO'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleMounting(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.inMounting
                              ? 'bg-teal-600 hover:bg-teal-500 text-white border-teal-400 shadow-md shadow-teal-950/60'
                              : 'bg-teal-950/60 hover:bg-teal-900/80 text-teal-200 border-teal-700/80'
                          }`}
                          title="Indicar que esta OP está EN CONTRAPLACADO"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>{order.inMounting ? '✓ EN CONTRAPLACADO' : 'EN CONTRAPLACADO'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSpotUv(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.inSpotUv
                              ? 'bg-lime-600 hover:bg-lime-500 text-slate-950 border-lime-400 shadow-md shadow-lime-950/60'
                              : 'bg-lime-950/60 hover:bg-lime-900/80 text-lime-200 border-lime-700/80'
                          }`}
                          title="Indicar que esta OP está EN UV SECTORIZADO"
                        >
                          <Sun className="w-3.5 h-3.5" />
                          <span>{order.inSpotUv ? '✓ EN UV SECTORIZADO' : 'EN UV SECTORIZADO'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleLaminating(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.inLaminating
                              ? 'bg-orange-600 hover:bg-orange-500 text-white border-orange-400 shadow-md shadow-orange-950/60'
                              : 'bg-orange-950/60 hover:bg-orange-900/80 text-orange-200 border-orange-700/80'
                          }`}
                          title="Indicar que esta OP está EN PLASTIFICADO"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>{order.inLaminating ? '✓ EN PLASTIFICADO' : 'EN PLASTIFICADO'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFoils(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.inFoils
                              ? 'bg-yellow-500 hover:bg-yellow-400 text-slate-950 border-yellow-300 shadow-md shadow-yellow-950/60'
                              : 'bg-yellow-950/60 hover:bg-yellow-900/80 text-yellow-200 border-yellow-700/80'
                          }`}
                          title="Indicar que esta OP está EN FOILS"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{order.inFoils ? '✓ EN FOILS' : 'EN FOILS'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleAuditReady(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.readyForAudit
                              ? 'bg-violet-600 hover:bg-violet-500 text-white border-violet-400 shadow-md shadow-violet-950/60'
                              : 'bg-violet-950/60 hover:bg-violet-900/80 text-violet-200 border-violet-700/80'
                          }`}
                          title={
                            order.readyForAudit
                              ? 'OP marcada como Listo para Auditoría. Clic para quitar marca'
                              : 'Indicar que esta OP está Listo para Auditoría'
                          }
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>{order.readyForAudit ? '✓ Listo para Auditoría' : 'Listo para Auditoría'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDeliveryReady(order)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center space-x-1.5 transition-colors shrink-0 ${
                            order.readyForDelivery
                              ? 'bg-sky-600 hover:bg-sky-500 text-white border-sky-400 shadow-md shadow-sky-950/60'
                              : 'bg-sky-950/60 hover:bg-sky-900/80 text-sky-200 border-sky-700/80'
                          }`}
                          title={
                            order.readyForDelivery
                              ? 'OP marcada como LISTO POR ENTREGAR. Clic para quitar marca'
                              : 'Indicar que esta OP está LISTO POR ENTREGAR'
                          }
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>{order.readyForDelivery ? '✓ LISTO POR ENTREGAR' : 'LISTO POR ENTREGAR'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeliverOrder(order)}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 shadow-md shadow-emerald-950/60 flex items-center space-x-1.5 transition-colors shrink-0"
                          title="Marcar OP como Entregada y eliminarla de la lista"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>Entregado</span>
                        </button>
                      </div>
                    </div>

                    {/* Comentario de Procesos de Acabados cargado del Excel */}
                    <div className="p-3 bg-slate-950/90 rounded-xl border border-cyan-900/60 text-xs">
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

                    {/* Collapsible Accordion to Place / Configure Finishing Processes */}
                    <FinishingProcessAccordion
                      order={order}
                      currentUser={currentUser}
                      defaultExpanded={false}
                      titlePrefix={`OP ${order.id}`}
                    />

                    {/* Interactive Sequential Finishing Checklist */}
                    <FinishingProcessChecklist
                      order={order}
                      currentUser={currentUser}
                      onToggleCheck={handleExecuteCheck}
                      onOpenStageModal={onOpenStageModal}
                      compact={false}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
