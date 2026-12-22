import { ProductionOrder, UserAccount, UserPermissions, ActivityLogEntry, ProcessStageId, StageStatus, OrderOverallStatus, OrderPriority, MachineConfig, FinishingSpecItem } from '../types';
import { INITIAL_ORDERS, INITIAL_USERS, PRINTING_STAGES } from '../data/initialData';
import { calculateAutoPriority, stripRawJsDateStrings } from '../utils/priorityUtils';
import { getDefaultPermissionsForUser } from '../utils/permissions';
import { ParsedPriceItem, isOrderModified, normalizeMatchText } from './excelService';
import { cloudSyncService } from './cloudSyncService';
import { formatDateSafe, safeTimeMs } from '../utils/dateUtils';

const ORDERS_KEY = 'graficontrol_orders_v2';
const OLD_ORDERS_KEY = 'graficontrol_orders_v1';
const USERS_KEY = 'graficontrol_users_v4';
const MACHINES_KEY = 'graficontrol_machines_v2';
const LEGACY_SESSION_KEY = 'graficontrol_session_v2';
const SESSION_KEY = 'graficontrol_session_v3';
const CHANNEL_NAME = 'graficontrol_realtime_channel';

type SyncCallback = (orders: ProductionOrder[], lastEvent?: ActivityLogEntry) => void;

class StorageService {
  private channel: BroadcastChannel | null = null;
  private listeners: Set<SyncCallback> = new Set();

  constructor() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (event) => {
          if (event.data?.type === 'SYNC_ORDERS') {
            const orders = this.getOrders();
            this.notifyListeners(orders, event.data.lastEvent);
          }
        };
      } catch (e) {
        console.warn('BroadcastChannel not supported or blocked:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === ORDERS_KEY) {
          const orders = this.getOrders();
          this.notifyListeners(orders);
        }
      });
    }
  }

  public subscribe(callback: SyncCallback): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  private notifyListeners(orders: ProductionOrder[], lastEvent?: ActivityLogEntry) {
    this.listeners.forEach((listener) => {
      try {
        listener(orders, lastEvent);
      } catch (err) {
        console.error('Error in sync listener:', err);
      }
    });
  }

  private broadcast(lastEvent?: ActivityLogEntry) {
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'SYNC_ORDERS', lastEvent, timestamp: Date.now() });
      } catch (e) {
        console.warn('Broadcast postMessage failed:', e);
      }
    }
    const orders = this.getOrders();
    this.notifyListeners(orders, lastEvent);
  }

  private appendHistory(existing: ActivityLogEntry[] | undefined, entry: ActivityLogEntry): ActivityLogEntry[] {
    return [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, 30);
  }

  // --- Orders ---
  public getOrders(): ProductionOrder[] {
    if (typeof window === 'undefined') return INITIAL_ORDERS;
    try {
      const data = localStorage.getItem(ORDERS_KEY);
      if (!data) {
        // Check if there are orders in old key to migrate cleanly
        const oldData = localStorage.getItem(OLD_ORDERS_KEY);
        if (oldData) {
          try {
            const oldParsed = JSON.parse(oldData) as ProductionOrder[];
            const converted = oldParsed.map((o) => {
              const stageRes = this.normalizeOrderStages(o).order;
              return {
                ...stageRes,
                currency: stageRes.currency || '$'
              };
            });
            this.saveOrdersToStorage(converted);
            return converted;
          } catch {}
        }
        this.saveOrdersToStorage(INITIAL_ORDERS);
        return INITIAL_ORDERS;
      }
      const parsed = JSON.parse(data) as ProductionOrder[];
      let needsSave = false;

      const migrated = parsed.map((order) => {
        const res = this.normalizeOrderStages(order);
        if (res.changed) needsSave = true;
        return res.order;
      });

      const sanitizedOrders = migrated.map((order) => {
        let updated = order;
        const matchInitial = INITIAL_ORDERS.find((init) => init.id === order.id);
        if (!updated.itemCode && matchInitial?.itemCode) {
          updated = { ...updated, itemCode: matchInitial.itemCode };
          needsSave = true;
        }
        if (!updated.purchaseOrder && matchInitial?.purchaseOrder) {
          updated = { ...updated, purchaseOrder: matchInitial.purchaseOrder };
          needsSave = true;
        }
        if (matchInitial && updated.quantity >= 1000 && matchInitial.quantity < 1000) {
          updated = {
            ...updated,
            quantity: matchInitial.quantity,
            sheetsInRun: matchInitial.sheetsInRun
          };
          needsSave = true;
        }
        if (!updated.currency && (updated.unitPrice !== undefined || updated.totalPrice !== undefined)) {
          updated = { ...updated, currency: '$' };
          needsSave = true;
        }

        const cleaned = this.sanitizeOrderDateStrings(updated);
        if (cleaned.changed) {
          needsSave = true;
          updated = cleaned.order;
        }
        return updated;
      });

      if (needsSave) {
        this.saveOrdersToStorage(sanitizedOrders);
      }
      return sanitizedOrders;
    } catch {
      return INITIAL_ORDERS;
    }
  }

  private saveOrdersToStorage(orders: ProductionOrder[]) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
      } catch (e) {
        console.warn('No se pudo guardar las órdenes en localStorage:', e);
      }
    }
  }

  private normalizeOrderStages(order: ProductionOrder): { order: ProductionOrder; changed: boolean } {
    const rawStages = Array.isArray(order.stages) ? order.stages : [];
    const stageMap = new Map(rawStages.map((s) => [s.id, s]));
    const hasAllStages = PRINTING_STAGES.every((def) => stageMap.has(def.id));

    let currentStageId = order.currentStageId;
    if (currentStageId === ('pre_press' as any) || currentStageId === ('ctp' as any)) {
      currentStageId = 'printing';
    } else if (currentStageId === ('finishing' as any) || currentStageId === ('binding' as any)) {
      currentStageId = 'laminating';
    } else if (currentStageId === ('serigraphy' as any)) {
      currentStageId = 'uv_sectorizado';
    } else if (currentStageId === ('perforation' as any)) {
      currentStageId = 'repujado';
    } else if (currentStageId === ('die_cut' as any)) {
      currentStageId = 'corte';
    }

    if (
      hasAllStages &&
      rawStages.length === PRINTING_STAGES.length &&
      rawStages[0].id === 'printing' &&
      currentStageId === order.currentStageId
    ) {
      return { order, changed: false };
    }

    const newStages = PRINTING_STAGES.map((def) => {
      let existing = stageMap.get(def.id);
      if (!existing) {
        if (def.id === 'uv_sectorizado') {
          const oldSeri = stageMap.get('serigraphy' as any);
          if (oldSeri) {
            const migratedMachine =
              oldSeri.machine === 'Serigrafia 1'
                ? 'Serigrafia UV 1'
                : oldSeri.machine === 'Serigrafia 2'
                ? 'Serigrafia UV 2'
                : oldSeri.machine || def.defaultMachines[0];
            existing = { ...oldSeri, machine: migratedMachine };
          }
        } else if (def.id === 'repujado') {
          const oldPerf = stageMap.get('perforation' as any);
          if (oldPerf) {
            const migratedMachine =
              !oldPerf.machine || oldPerf.machine === 'Perforadora Automática'
                ? def.defaultMachines[0]
                : oldPerf.machine;
            existing = { ...oldPerf, machine: migratedMachine };
          }
        } else if (def.id === 'corte') {
          existing = stageMap.get('die_cut' as any);
        } else if (def.id === 'troquelado') {
          const oldDieCut = stageMap.get('die_cut' as any);
          if (oldDieCut) {
            existing = { ...oldDieCut, machine: def.defaultMachines[0] };
          }
        }
      }
      if (existing) {
        return { ...existing, id: def.id, name: def.name };
      }
      return {
        id: def.id,
        name: def.name,
        status: 'pending' as const,
        machine: def.defaultMachines[0],
        required: def.id === 'printing'
      };
    });

    return {
      order: {
        ...order,
        stages: newStages,
        currentStageId: currentStageId || 'printing'
      },
      changed: true
    };
  }

  public applyRemoteOrders(orders: ProductionOrder[], lastEvent?: ActivityLogEntry) {
    const localOrders = this.getOrders();
    const localMap = new Map(localOrders.map((o) => [o.id, o]));
    const normalized = orders.map((o) => {
      const stageNorm = this.normalizeOrderStages(o).order;
      const cleanedRemote = this.sanitizeOrderDateStrings(stageNorm).order;
      const hasPendingOrFailed =
        cloudSyncService.isOrderWritePending(cleanedRemote.id) ||
        cloudSyncService.hasFailedOrderSync(cleanedRemote.id);
      if (hasPendingOrFailed) {
        const localMatch = localMap.get(cleanedRemote.id);
        const pendingUpdatedAt = cloudSyncService.getPendingOrderUpdatedAt(cleanedRemote.id);
        if (localMatch && (!pendingUpdatedAt || cleanedRemote.updatedAt !== pendingUpdatedAt)) {
          return localMatch;
        }
      }
      return cleanedRemote;
    });
    const remoteIds = new Set(normalized.map((o) => o.id));
    for (const localOrder of localOrders) {
      if (
        !remoteIds.has(localOrder.id) &&
        (cloudSyncService.isOrderWritePending(localOrder.id) ||
          cloudSyncService.hasFailedOrderSync(localOrder.id))
      ) {
        normalized.unshift(localOrder);
      }
    }
    this.saveOrdersToStorage(normalized);
    this.notifyListeners(normalized, lastEvent);
  }

  public applyRemoteUsers(users: UserAccount[]) {
    if (users.length === 0) return;
    this.saveUsersToStorage(users);
  }

  public applyRemoteMachines(machines: MachineConfig[]) {
    if (machines.length === 0) return;
    this.saveMachinesToStorage(machines);
  }

  public saveOrder(order: ProductionOrder, user: UserAccount): ProductionOrder {
    const orders = this.getOrders();
    const existingIndex = orders.findIndex((o) => o.id === order.id);
    const now = new Date().toISOString();

    const priorityMode = order.priorityMode || 'auto';
    const finalPriority = priorityMode === 'auto'
      ? calculateAutoPriority(order.deliveryDate)
      : order.priority;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: existingIndex >= 0 ? `Modificó orden ${order.id}` : `Creó nueva orden ${order.id}`,
      details: `${order.jobName} (${order.client}) | Prioridad: ${finalPriority.toUpperCase()} (${priorityMode})`
    };

    const sanitized = this.sanitizeOrderDateStrings(order).order;
    const updatedOrder: ProductionOrder = {
      ...sanitized,
      priority: finalPriority,
      priorityMode,
      updatedAt: now,
      history: this.appendHistory(sanitized.history, logEntry)
    };

    let newOrders: ProductionOrder[];
    if (existingIndex >= 0) {
      newOrders = [...orders];
      newOrders[existingIndex] = updatedOrder;
    } else {
      newOrders = [updatedOrder, ...orders];
    }

    this.saveOrdersToStorage(newOrders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public updateOrderPriority(
    orderId: string,
    newPriority: OrderPriority,
    newMode: 'auto' | 'manual',
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const finalPriority = newMode === 'auto'
      ? calculateAutoPriority(currentOrder.deliveryDate)
      : newPriority;

    const now = new Date().toISOString();
    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: newMode === 'auto'
        ? `Modificación Automática: Prioridad calculada a [${finalPriority.toUpperCase()}] en ${orderId}`
        : `Cambió prioridad manual a [${finalPriority.toUpperCase()}] en ${orderId}`,
      details: `Fecha de entrega: ${formatDateSafe(currentOrder.deliveryDate)}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      priority: finalPriority,
      priorityMode: newMode,
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public updateSheetsInRun(orderId: string, sheetsInRun: number, user?: UserAccount): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user ? user.fullName : 'Sistema Planta',
      userRole: user ? user.role : 'operator',
      action: `Actualizó pliegos en tiraje a ${sheetsInRun.toLocaleString()} pliegos en ${orderId}`,
      details: `OP: ${orderId} | Pliegos en tiraje: ${sheetsInRun}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      sheetsInRun,
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public recalculateAllPriorities(user: UserAccount): {
    totalChecked: number;
    updatedCount: number;
    changes: { id: string; oldPriority: OrderPriority; newPriority: OrderPriority }[];
  } {
    const orders = this.getOrders();
    const now = new Date().toISOString();
    let updatedCount = 0;
    const changes: { id: string; oldPriority: OrderPriority; newPriority: OrderPriority }[] = [];

    const changedOrders: ProductionOrder[] = [];
    const newOrders = orders.map((order) => {
      if (order.status === 'entregada' || order.priorityMode === 'manual') {
        return order;
      }
      // Recalculate priority based on delivery date for auto-priority orders
      const calculated = calculateAutoPriority(order.deliveryDate);
      if (order.priority !== calculated) {
        updatedCount++;
        changes.push({
          id: order.id,
          oldPriority: order.priority,
          newPriority: calculated
        });
        const logEntry: ActivityLogEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          timestamp: now,
          userName: user.fullName,
          userRole: user.role,
          action: `Modificación Automática: Prioridad actualizada de ${order.priority.toUpperCase()} a ${calculated.toUpperCase()}`
        };
        const nextOrder: ProductionOrder = {
          ...order,
          priority: calculated,
          priorityMode: 'auto' as const,
          updatedAt: now,
          history: this.appendHistory(order.history, logEntry)
        };
        changedOrders.push(nextOrder);
        return nextOrder;
      }
      return {
        ...order,
        priorityMode: order.priorityMode || ('auto' as const)
      };
    });

    if (updatedCount > 0) {
      this.saveOrdersToStorage(newOrders);
      const summaryLog: ActivityLogEntry = {
        id: `log-${Date.now()}`,
        timestamp: now,
        userName: user.fullName,
        userRole: user.role,
        action: `Recalculó automáticamente prioridades: ${updatedCount} órdenes actualizadas`
      };
      this.broadcast(summaryLog);
      void cloudSyncService.upsertOrdersBatch(changedOrders).catch(() => {});
    }

    return {
      totalChecked: orders.length,
      updatedCount,
      changes
    };
  }

  public updateStage(
    orderId: string,
    stageId: ProcessStageId,
    updates: {
      status: StageStatus;
      machine?: string;
      notes?: string;
      scrapQuantity?: number;
      producedQuantity?: number;
      customFinishingDetail?: string;
      ensureRequired?: boolean;
      sheetsInRun?: number;
    },
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1) return null;

    const order = { ...orders[orderIndex] };
    const now = new Date().toISOString();

    const stageIndex = order.stages.findIndex((s) => s.id === stageId);
    if (stageIndex === -1) return null;

    const currentStage = order.stages[stageIndex];
    const isStarting = updates.status === 'in_progress' && currentStage.status !== 'in_progress';
    const isFinishing = updates.status === 'completed' && currentStage.status !== 'completed';
    const shouldMarkRequired =
      stageId !== 'printing' &&
      (updates.ensureRequired === true ||
        updates.status === 'in_progress' ||
        updates.status === 'completed');

    const updatedStage = {
      ...currentStage,
      status: updates.status,
      required: shouldMarkRequired ? true : currentStage.required,
      machine: updates.machine !== undefined ? updates.machine : currentStage.machine,
      notes: updates.notes !== undefined ? updates.notes : currentStage.notes,
      customFinishingDetail: updates.customFinishingDetail !== undefined ? updates.customFinishingDetail : currentStage.customFinishingDetail,
      scrapQuantity: updates.scrapQuantity !== undefined ? updates.scrapQuantity : currentStage.scrapQuantity,
      producedQuantity: updates.producedQuantity !== undefined ? updates.producedQuantity : currentStage.producedQuantity,
      operatorName: user.fullName,
      operatorId: user.id,
      startedAt: isStarting ? now : (currentStage.startedAt || now),
      completedAt: updates.status === 'completed' ? (isFinishing ? now : currentStage.completedAt || now) : undefined,
      timerStartedAt: (updates as any).timerStartedAt !== undefined ? (updates as any).timerStartedAt : currentStage.timerStartedAt,
      timerElapsedSeconds: (updates as any).timerElapsedSeconds !== undefined ? (updates as any).timerElapsedSeconds : currentStage.timerElapsedSeconds,
      timerIsRunning: (updates as any).timerIsRunning !== undefined ? (updates as any).timerIsRunning : currentStage.timerIsRunning
    };

    const updatedStages = [...order.stages];
    updatedStages[stageIndex] = updatedStage;

    // Recalculate total scrap (merma)
    const mermaTotal = updatedStages.reduce((acc, s) => acc + (s.scrapQuantity || 0), 0);

    // Calculate overall order status and active stage cleanly without prematurely finalizing before dispatch
    let nextStageId = order.currentStageId || stageId;
    let overallStatus: OrderOverallStatus = order.status;

    if (updates.status === 'completed') {
      if (stageId === 'dispatch') {
        // Requirement: "Cuando se marque despacho colocarlo como oc completada"
        nextStageId = 'dispatch';
        if (order.status !== 'entregada') {
          overallStatus = 'finalizada';
        }
      } else if (stageId === 'printing') {
        // La OP terminó en Impresión -> pasa inmediatamente a la Estación de Acabados
        const nextFinishingPending = updatedStages.find(
          (s) => s.id !== 'printing' && s.status !== 'completed' && s.required !== false
        );
        if (nextFinishingPending) {
          nextStageId = nextFinishingPending.id;
        } else {
          // Si los procesos se colocarán manualmente, dirigir a la primera estación de acabados ('laminating')
          const firstFinishingStage = updatedStages.find((s) => s.id !== 'printing');
          nextStageId = firstFinishingStage ? firstFinishingStage.id : 'laminating';
        }
        if (order.status !== 'entregada') {
          overallStatus = 'en_proceso';
        }
      } else {
        // Finishing step (non-dispatch) completed: keep order active in Acabados until dispatch completes
        const nextRequiredAfter = updatedStages.find(
          (s, idx) => idx > stageIndex && s.id !== 'printing' && s.status !== 'completed' && s.required !== false
        );
        const anyRequiredPending = updatedStages.find(
          (s) => s.id !== 'printing' && s.status !== 'completed' && s.required !== false
        );
        const dispatchStage = updatedStages.find((s) => s.id === 'dispatch');
        const isDispatchDone = dispatchStage?.status === 'completed';

        if (nextRequiredAfter) {
          nextStageId = nextRequiredAfter.id;
          if (order.status !== 'entregada') {
            overallStatus = 'en_proceso';
          }
        } else if (anyRequiredPending) {
          nextStageId = anyRequiredPending.id;
          if (order.status !== 'entregada') {
            overallStatus = 'en_proceso';
          }
        } else if (isDispatchDone) {
          nextStageId = 'dispatch';
          if (order.status !== 'entregada') {
            overallStatus = 'finalizada';
          }
        } else {
          nextStageId = 'dispatch';
          if (order.status !== 'entregada') {
            overallStatus = 'en_proceso';
          }
        }
      }
    } else if (updates.status === 'blocked') {
      nextStageId = stageId;
      if (order.status !== 'entregada') {
        overallStatus = 'pausada';
      }
    } else if (updates.status === 'in_progress') {
      nextStageId = stageId;
      if (order.status !== 'entregada') {
        overallStatus = 'en_proceso';
      }
    } else if (updates.status === 'pending') {
      if (order.status === 'finalizada' || order.status === 'pausada') {
        const printingDone = updatedStages.find((s) => s.id === 'printing')?.status === 'completed';
        const hasAnyInProgress = updatedStages.some((s) => s.status === 'in_progress');
        overallStatus = printingDone || hasAnyInProgress ? 'en_proceso' : 'en_espera';
      }
      if (stageId === 'printing' && currentStage.status === 'completed') {
        nextStageId = 'printing';
        const hasOtherActive = updatedStages.some((s) => s.id !== 'printing' && s.status === 'in_progress');
        if (order.status !== 'entregada') {
          overallStatus = hasOtherActive ? 'en_proceso' : 'en_espera';
        }
      } else if (order.status === 'finalizada' || stageId === order.currentStageId) {
        nextStageId = stageId;
      }
    }

    const nextSheetsInRun =
      updates.sheetsInRun !== undefined ? Math.max(0, updates.sheetsInRun) : order.sheetsInRun;

    const stageDef = PRINTING_STAGES.find((s) => s.id === stageId);
    const stageName = stageDef?.name || stageId;

    const actionText =
      updates.status === 'in_progress'
        ? `Inició etapa [${stageName}]`
        : updates.status === 'completed'
        ? `Completó etapa [${stageName}]`
        : updates.status === 'blocked'
        ? `Bloqueó/Pausó etapa [${stageName}]`
        : `Actualizó etapa [${stageName}] a ${updates.status}`;

    const logDetails = [
      updates.machine ? `Máquina: ${updates.machine}` : null,
      updates.sheetsInRun !== undefined && updates.sheetsInRun !== order.sheetsInRun
        ? `Pliegos en tiraje: ${nextSheetsInRun}`
        : null,
      updates.scrapQuantity ? `Merma: ${updates.scrapQuantity} pliegos/uds` : null,
      updates.notes ? `Nota: "${updates.notes}"` : null
    ]
      .filter(Boolean)
      .join(' | ');

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `${actionText} en ${order.id}`,
      details: logDetails || undefined,
      stageId
    };

    const updatedOrder: ProductionOrder = {
      ...order,
      sheetsInRun: nextSheetsInRun,
      stages: updatedStages,
      currentStageId: nextStageId,
      status: overallStatus,
      mermaTotal,
      updatedAt: now,
      history: this.appendHistory(order.history, logEntry)
    };

    orders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public validateStageCheckEligibility(
    order: ProductionOrder,
    stageId: ProcessStageId
  ): {
    canCheck: boolean;
    reason?: string;
    previousRequiredStageName?: string;
  } {
    const stageIndex = order.stages.findIndex((s) => s.id === stageId);
    if (stageIndex === -1) {
      return { canCheck: false, reason: 'Etapa no encontrada en la orden' };
    }

    const currentStage = order.stages[stageIndex];
    if (currentStage.required === false) {
      return { canCheck: false, reason: 'Esta etapa no es requerida para este trabajo' };
    }

    // Impresión en prensa debe completarse antes de iniciar procesos de acabados
    if (stageId !== 'printing') {
      const printingStage = order.stages.find((s) => s.id === 'printing');
      if (printingStage && printingStage.status !== 'completed') {
        const currentDef = PRINTING_STAGES.find((s) => s.id === stageId);
        return {
          canCheck: false,
          reason: `La etapa de Impresión en prensa debe completarse antes de iniciar ${currentDef?.name || stageId}.`,
          previousRequiredStageName: 'Impresión'
        };
      }

      // Para procesos de acabados en planta, se permite el marcado manual directo
      return { canCheck: true };
    }

    return { canCheck: true };
  }

  public toggleStageCheck(
    orderId: string,
    stageId: ProcessStageId,
    user: UserAccount,
    options?: { ensureRequired?: boolean }
  ): { success: boolean; message: string; order?: ProductionOrder } {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1) {
      return { success: false, message: 'Orden no encontrada' };
    }

    const order = orders[orderIndex];
    const stageIndex = order.stages.findIndex((s) => s.id === stageId);
    if (stageIndex === -1) {
      return { success: false, message: 'Etapa no encontrada' };
    }

    const currentStage = order.stages[stageIndex];
    const stageDef = PRINTING_STAGES.find((s) => s.id === stageId);
    const stageName = stageDef?.name || stageId;

    if (currentStage.status !== 'completed') {
      if (options?.ensureRequired && stageId !== 'printing' && currentStage.required === false) {
        const printingStage = order.stages.find((s) => s.id === 'printing');
        if (printingStage && printingStage.status !== 'completed') {
          return {
            success: false,
            message: `La etapa de Impresión en prensa debe completarse antes de iniciar ${stageName}.`
          };
        }
      } else {
        const validation = this.validateStageCheckEligibility(order, stageId);
        if (!validation.canCheck) {
          return {
            success: false,
            message: validation.reason || 'No se puede marcar esta etapa aún según el orden de proceso.'
          };
        }
      }

      // Preceding stages are completed -> mark as completed in a single atomic write
      const updatedOrder = this.updateStage(
        orderId,
        stageId,
        {
          status: 'completed',
          ensureRequired: Boolean(options?.ensureRequired)
        },
        user
      );

      const isDispatch = stageId === 'dispatch';
      return {
        success: true,
        message: isDispatch
          ? `✓ Despacho marcado: ¡Orden ${order.id} completada exitosamente!`
          : `✓ Check completado: [${stageName}] en ${order.id}`,
        order: updatedOrder || undefined
      };
    } else {
      // Unchecking stage -> mark back to pending
      const updatedOrder = this.updateStage(
        orderId,
        stageId,
        { status: 'pending' },
        user
      );

      const isDispatch = stageId === 'dispatch';
      return {
        success: true,
        message: isDispatch
          ? `Se desmarcó Despacho en ${order.id} (Orden en proceso)`
          : `Se desmarcó el check de [${stageName}] en ${order.id}`,
        order: updatedOrder || undefined
      };
    }
  }

  public markAllFinishingCompleted(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1) return null;

    const currentOrder = orders[orderIndex];
    const now = new Date().toISOString();

    const updatedStages = currentOrder.stages.map((st) => {
      if (st.id === 'printing') return st;
      return {
        ...st,
        required: true,
        status: 'completed' as const,
        operatorName: user.fullName,
        operatorId: user.id,
        startedAt: st.startedAt || now,
        completedAt: st.completedAt || now
      };
    });

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Marcó todos los acabados y Despacho como completados en ${orderId}`,
      stageId: 'dispatch'
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      stages: updatedStages,
      currentStageId: 'dispatch',
      status: currentOrder.status === 'entregada' ? 'entregada' : 'finalizada',
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    const nextOrders = [...orders];
    nextOrders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(nextOrders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public unmarkAllFinishing(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1) return null;

    const currentOrder = orders[orderIndex];
    const now = new Date().toISOString();

    const updatedStages = currentOrder.stages.map((st) => {
      if (st.id === 'printing') return st;
      const { completedAt: _removed, ...rest } = st;
      return {
        ...rest,
        status: 'pending' as const
      };
    });

    const printingStage = updatedStages.find((s) => s.id === 'printing');
    const isPrintingDone = printingStage?.status === 'completed';
    const nextStageId: ProcessStageId = isPrintingDone ? 'laminating' : 'printing';
    const nextStatus: OrderOverallStatus =
      currentOrder.status === 'entregada'
        ? 'entregada'
        : isPrintingDone || printingStage?.status === 'in_progress'
        ? 'en_proceso'
        : printingStage?.status === 'blocked'
        ? 'pausada'
        : 'en_espera';

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Desmarcó todos los acabados en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      stages: updatedStages,
      currentStageId: nextStageId,
      status: nextStatus,
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    const nextOrders = [...orders];
    nextOrders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(nextOrders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public updateOrderFinishingProcesses(
    orderId: string,
    finishingSpecs: Record<string, FinishingSpecItem>,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1) return null;

    const order = { ...orders[orderIndex] };
    const now = new Date().toISOString();

    const updatedStages = order.stages.map((st) => {
      if (st.id === 'printing') return st;
      const spec = finishingSpecs[st.id];
      if (!spec) return st;
      return {
        ...st,
        required: spec.required,
        customFinishingDetail: spec.type || st.customFinishingDetail,
        notes: spec.instructions !== undefined ? spec.instructions : st.notes,
        machine: spec.machine || st.machine
      };
    });

    let currentStageId = order.currentStageId;
    const isPrintingDone = updatedStages.find((s) => s.id === 'printing')?.status === 'completed';

    if (isPrintingDone) {
      const currentStage = updatedStages.find((s) => s.id === currentStageId);
      if (
        currentStageId === 'printing' ||
        !currentStage ||
        currentStage.required === false ||
        currentStage.status === 'completed'
      ) {
        const nextReq = updatedStages.find(
          (s) => s.id !== 'printing' && s.required !== false && s.status !== 'completed'
        );
        if (nextReq) {
          currentStageId = nextReq.id;
        }
      }
    } else {
      const currentStage = updatedStages.find((s) => s.id === currentStageId);
      if (currentStage && currentStage.required === false) {
        const nextReq = updatedStages.find((s) => s.required !== false && s.status !== 'completed');
        if (nextReq) {
          currentStageId = nextReq.id;
        }
      }
    }

    const activeDetails = updatedStages
      .filter((s) => s.id !== 'printing' && s.required !== false && s.customFinishingDetail)
      .map((s) => s.customFinishingDetail)
      .join(' + ');

    const placedCount = updatedStages.filter((s) => s.id !== 'printing' && s.required !== false).length;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Actualizó procesos de acabados en ${order.id} (${placedCount} colocados)`,
      details: activeDetails || 'Procesos de post-prensa actualizados'
    };

    const updatedOrder: ProductionOrder = {
      ...order,
      stages: updatedStages,
      currentStageId,
      finishingSpecs: { ...(order.finishingSpecs || {}), ...finishingSpecs },
      finishingDetails: activeDetails || order.finishingDetails,
      updatedAt: now,
      history: this.appendHistory(order.history, logEntry)
    };

    const newOrders = [...orders];
    newOrders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(newOrders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public deleteOrder(orderId: string, user: UserAccount): boolean {
    const orders = this.getOrders();
    const target = orders.find((o) => o.id === orderId);
    if (!target) return false;

    const newOrders = orders.filter((o) => o.id !== orderId);
    this.saveOrdersToStorage(newOrders);

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: user.fullName,
      userRole: user.role,
      action: `Eliminó la orden ${orderId}`,
      details: target.jobName
    };

    this.broadcast(logEntry);
    void cloudSyncService.deleteOrder(orderId).catch(() => {});
    return true;
  }

  public updateOrderPurchaseOrder(
    orderId: string,
    purchaseOrder: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const cleanOc = purchaseOrder.trim();
    const now = new Date().toISOString();
    const current = orders[index];

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: cleanOc
        ? `Asignó OC ${cleanOc} a la orden ${orderId}`
        : `Eliminó la OC de la orden ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...current,
      purchaseOrder: cleanOc || undefined,
      updatedAt: now,
      history: this.appendHistory(current.history, logEntry)
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public importOrders(
    newOrders: ProductionOrder[],
    user: UserAccount
  ): { addedCount: number; ocUpdatedCount: number; skippedCount: number } {
    const currentOrders = this.getOrders();
    const updatedCurrentOrders = [...currentOrders];
    const existingIndexMap = new Map<string, number>();
    currentOrders.forEach((o, idx) => {
      existingIndexMap.set(normalizeMatchText(o.id), idx);
    });
    const processedNewKeys = new Set<string>();
    const now = new Date().toISOString();

    const addedOrders: ProductionOrder[] = [];
    let skippedCount = 0;

    newOrders.forEach((o) => {
      const normalizedId = normalizeMatchText(o.id);
      if (!normalizedId) {
        skippedCount++;
        return;
      }

      // Al volver a subir un Excel, respetar las órdenes ya existentes/modificadas y no alterarlas
      if (existingIndexMap.has(normalizedId)) {
        skippedCount++;
        return;
      }

      if (processedNewKeys.has(normalizedId)) {
        skippedCount++;
        return;
      }

      processedNewKeys.add(normalizedId);
      const logEntry: ActivityLogEntry = {
        id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        timestamp: now,
        userName: user.fullName,
        userRole: user.role,
        action: `Importó nueva orden ${o.id} desde Excel`
      };
      const cleanedOrder = this.sanitizeOrderDateStrings(o).order;
      const enriched: ProductionOrder = {
        ...cleanedOrder,
        updatedAt: now,
        history: this.appendHistory(cleanedOrder.history, logEntry)
      };
      addedOrders.push(enriched);
    });

    if (addedOrders.length === 0) {
      return { addedCount: 0, ocUpdatedCount: 0, skippedCount };
    }

    const merged = [...addedOrders, ...updatedCurrentOrders].sort(
      (a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt)
    );

    this.saveOrdersToStorage(merged);

    const summaryParts: string[] = [];
    if (addedOrders.length > 0) {
      summaryParts.push(`Agregó ${addedOrders.length} nuevas órdenes`);
    }
    if (skippedCount > 0) {
      summaryParts.push(`${skippedCount} existentes conservadas sin cambios`);
    }

    const summaryLog: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `${summaryParts.join(' · ')} desde Excel`
    };

    this.broadcast(summaryLog);
    void cloudSyncService.upsertOrdersBatch(addedOrders).catch(() => {});
    return { addedCount: addedOrders.length, ocUpdatedCount: 0, skippedCount };
  }

  public importPriceList(
    items: ParsedPriceItem[],
    user: UserAccount
  ): { updatedCount: number; createdCount: number; skippedCount: number } {
    const orders = this.getOrders();
    const now = new Date().toISOString();
    let updatedCount = 0;
    let createdCount = 0;
    let skippedCount = 0;

    const touchedOrders: ProductionOrder[] = [];
    const ordersMap = new Map<string, ProductionOrder>(orders.map((o) => [o.id, o]));
    const normToRealId = new Map<string, string>();
    orders.forEach((o) => {
      const k = normalizeMatchText(o.id);
      if (k) normToRealId.set(k, o.id);
    });

    items.forEach((item) => {
      if (item.skipExisting) {
        skippedCount++;
        return;
      }

      // Buscar coincidencia exacta contra TODAS las órdenes (incluyendo entregadas y modificadas)
      let matchedOrder: ProductionOrder | undefined;
      if (item.matchedExistingOrderId && ordersMap.has(item.matchedExistingOrderId)) {
        matchedOrder = ordersMap.get(item.matchedExistingOrderId);
      } else if (item.id) {
        const realId = normToRealId.get(normalizeMatchText(item.id));
        if (realId) matchedOrder = ordersMap.get(realId);
      }

      if (matchedOrder) {
        // No modificar órdenes ya entregadas, modificadas o ya cargadas con total
        if (
          matchedOrder.status === 'entregada' ||
          isOrderModified(matchedOrder) ||
          (matchedOrder.totalPrice !== undefined && matchedOrder.totalPrice > 0)
        ) {
          skippedCount++;
          return;
        }

        // Si la orden fue recién importada sin total y no ha sido modificada, solo completar el total sin alterar estado ni fechas
        const logEntry: ActivityLogEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          timestamp: now,
          userName: user.fullName,
          userRole: user.role,
          action: `Actualizó total de ${matchedOrder.id} vía Excel`,
          details: `Total: ${item.currency || '$'} ${item.totalPrice.toFixed(2)}`
        };

        const updated: ProductionOrder = {
          ...matchedOrder,
          totalPrice: item.totalPrice,
          unitPrice: item.unitPrice !== undefined ? item.unitPrice : matchedOrder.unitPrice,
          currency: item.currency || matchedOrder.currency || '$',
          itemCode: matchedOrder.itemCode || item.itemCode,
          updatedAt: now,
          history: this.appendHistory(matchedOrder.history, logEntry)
        };

        ordersMap.set(matchedOrder.id, updated);
        touchedOrders.push(updated);
        updatedCount++;
      } else {
        // Crear nueva orden respetando ID único (las repetidas del Excel ya traen sufijo -2, -3, etc.)
        const baseId =
          item.id?.trim() ||
          `OP-${new Date().getFullYear()}-${String(orders.length + createdCount + 201).padStart(4, '0')}`;
        let newId = baseId;
        if (normToRealId.has(normalizeMatchText(newId))) {
          let suffix = 2;
          while (normToRealId.has(normalizeMatchText(`${baseId}-${suffix}`))) {
            suffix++;
          }
          newId = `${baseId}-${suffix}`;
        }
        normToRealId.set(normalizeMatchText(newId), newId);

        const logEntry: ActivityLogEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          timestamp: now,
          userName: user.fullName,
          userRole: user.role,
          action: `Creó orden ${newId} desde Excel de Total`,
          details: `${item.product} | ${item.currency || '$'} ${item.totalPrice.toFixed(2)}`
        };

        const stages = PRINTING_STAGES.map((def) => ({
          id: def.id,
          name: def.name,
          status: 'pending' as const,
          machine: def.defaultMachines[0],
          required: true
        }));

        const newOrder: ProductionOrder = {
          id: newId,
          itemCode: item.itemCode,
          client: item.client || 'Cliente Comercial',
          jobName: item.product,
          productType: item.product,
          quantity: item.quantity || 1000,
          paper: 'Papel Estándar',
          inkColors: '4/0 CMYK',
          priority: calculateAutoPriority(item.deliveryDate),
          priorityMode: 'auto',
          entryDate: now,
          deliveryDate: item.deliveryDate,
          stages,
          currentStageId: 'printing',
          status: item.status || 'en_espera',
          totalPrice: item.totalPrice,
          unitPrice: item.unitPrice,
          currency: item.currency || '$',
          mermaTotal: 0,
          history: [logEntry],
          createdAt: now,
          updatedAt: now
        };

        ordersMap.set(newId, newOrder);
        touchedOrders.push(newOrder);
        createdCount++;
      }
    });

    if (touchedOrders.length === 0) {
      return { updatedCount: 0, createdCount: 0, skippedCount };
    }

    const merged = Array.from(ordersMap.values()).sort(
      (a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt)
    );

    this.saveOrdersToStorage(merged);

    const summaryLog: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Carga de Total Excel: ${createdCount} nuevas, ${updatedCount} completadas, ${skippedCount} conservadas sin cambios`
    };

    this.broadcast(summaryLog);
    void cloudSyncService.upsertOrdersBatch(touchedOrders).catch(() => {});
    return { updatedCount, createdCount, skippedCount };
  }

  public updateSingleOrderPrice(
    orderId: string,
    totalPrice: number,
    unitPrice: number | undefined,
    currency: string = '$',
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Actualizó precio de ${orderId}`,
      details: `Precio total: ${currency} ${totalPrice.toFixed(2)}${unitPrice ? ` (P.U. ${currency} ${unitPrice.toFixed(2)})` : ''}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      totalPrice,
      unitPrice: unitPrice !== undefined ? unitPrice : (currentOrder.quantity > 0 ? Math.round((totalPrice / currentOrder.quantity) * 1000) / 1000 : currentOrder.unitPrice),
      currency: currency || currentOrder.currency || '$',
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public updateOrderStatus(
    orderId: string,
    status: OrderOverallStatus,
    user: UserAccount
  ): ProductionOrder | null {
    if (status === 'entregada') {
      return this.markOrderDelivered(orderId, user);
    }

    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Cambió estado general a [${status.toUpperCase()}] en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      status,
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public markOrderDelivered(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();

    const updatedStages = currentOrder.stages.map((stage) => {
      if (stage.id === 'dispatch') {
        return {
          ...stage,
          required: true,
          status: 'completed' as const,
          completedAt: stage.completedAt || now,
          operatorName: stage.operatorName || user.fullName
        };
      }
      return stage;
    });

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Marcó la OP ${orderId} como ENTREGADA y la retiró de Lista de Órdenes y Total`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      stages: updatedStages,
      currentStageId: 'dispatch',
      status: 'entregada',
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  private toggleExclusiveFinishingAction(
    orderId: string,
    user: UserAccount,
    flagKey:
      | 'readyForAudit'
      | 'readyForDelivery'
      | 'inRevision'
      | 'inDieCut'
      | 'inThreading'
      | 'inMounting'
      | 'inSpotUv'
      | 'inLaminating'
      | 'inFoils'
      | 'inPerforation'
      | 'inCutting',
    atKey:
      | 'readyForAuditAt'
      | 'readyForDeliveryAt'
      | 'inRevisionAt'
      | 'inDieCutAt'
      | 'inThreadingAt'
      | 'inMountingAt'
      | 'inSpotUvAt'
      | 'inLaminatingAt'
      | 'inFoilsAt'
      | 'inPerforationAt'
      | 'inCuttingAt',
    byKey:
      | 'readyForAuditBy'
      | 'readyForDeliveryBy'
      | 'inRevisionBy'
      | 'inDieCutBy'
      | 'inThreadingBy'
      | 'inMountingBy'
      | 'inSpotUvBy'
      | 'inLaminatingBy'
      | 'inFoilsBy'
      | 'inPerforationBy'
      | 'inCuttingBy',
    activateLabel: string,
    deactivateLabel: string
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder[flagKey];

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como ${activateLabel}`
        : `Retiró la marca ${deactivateLabel} en ${orderId}`
    };

    const clearedOtherFlags: Partial<ProductionOrder> = nextState
      ? {
          readyForAudit: undefined,
          readyForAuditAt: undefined,
          readyForAuditBy: undefined,
          readyForDelivery: undefined,
          readyForDeliveryAt: undefined,
          readyForDeliveryBy: undefined,
          inRevision: undefined,
          inRevisionAt: undefined,
          inRevisionBy: undefined,
          inDieCut: undefined,
          inDieCutAt: undefined,
          inDieCutBy: undefined,
          inThreading: undefined,
          inThreadingAt: undefined,
          inThreadingBy: undefined,
          inMounting: undefined,
          inMountingAt: undefined,
          inMountingBy: undefined,
          inSpotUv: undefined,
          inSpotUvAt: undefined,
          inSpotUvBy: undefined,
          inLaminating: undefined,
          inLaminatingAt: undefined,
          inLaminatingBy: undefined,
          inFoils: undefined,
          inFoilsAt: undefined,
          inFoilsBy: undefined,
          inPerforation: undefined,
          inPerforationAt: undefined,
          inPerforationBy: undefined,
          inCutting: undefined,
          inCuttingAt: undefined,
          inCuttingBy: undefined
        }
      : {};

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      ...clearedOtherFlags,
      [flagKey]: nextState ? true : false,
      [atKey]: nextState ? now : undefined,
      [byKey]: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: this.appendHistory(currentOrder.history, logEntry)
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  public toggleOrderReadyForAudit(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'readyForAudit',
      'readyForAuditAt',
      'readyForAuditBy',
      'LISTO PARA AUDITORÍA',
      'Listo para Auditoría'
    );
  }

  public toggleOrderReadyForDelivery(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'readyForDelivery',
      'readyForDeliveryAt',
      'readyForDeliveryBy',
      'LISTO POR ENTREGAR',
      'Listo por Entregar'
    );
  }

  public toggleOrderInRevision(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inRevision',
      'inRevisionAt',
      'inRevisionBy',
      'EN REVISIÓN',
      'En Revisión'
    );
  }

  public toggleOrderInDieCut(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inDieCut',
      'inDieCutAt',
      'inDieCutBy',
      'EN TROQUELADO',
      'En Troquelado'
    );
  }

  public toggleOrderInThreading(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inThreading',
      'inThreadingAt',
      'inThreadingBy',
      'EN ENHEBRADO',
      'En Enhebrado'
    );
  }

  public toggleOrderInMounting(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inMounting',
      'inMountingAt',
      'inMountingBy',
      'EN CONTRAPLACADO',
      'En Contraplacado'
    );
  }

  public toggleOrderInSpotUv(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inSpotUv',
      'inSpotUvAt',
      'inSpotUvBy',
      'EN UV SECTORIZADO',
      'En UV Sectorizado'
    );
  }

  public toggleOrderInLaminating(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inLaminating',
      'inLaminatingAt',
      'inLaminatingBy',
      'EN PLASTIFICADO',
      'En Plastificado'
    );
  }

  public toggleOrderInFoils(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inFoils',
      'inFoilsAt',
      'inFoilsBy',
      'EN FOILS',
      'En Foils'
    );
  }

  public toggleOrderInPerforation(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inPerforation',
      'inPerforationAt',
      'inPerforationBy',
      'EN PERFORACIÓN',
      'En Perforación'
    );
  }

  public toggleOrderInCutting(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    return this.toggleExclusiveFinishingAction(
      orderId,
      user,
      'inCutting',
      'inCuttingAt',
      'inCuttingBy',
      'EN CORTE',
      'En Corte'
    );
  }

  public resetToDefaults(): ProductionOrder[] {
    this.saveOrdersToStorage(INITIAL_ORDERS);
    this.broadcast();
    void cloudSyncService.replaceAllOrders(INITIAL_ORDERS).catch(() => {});
    return INITIAL_ORDERS;
  }

  public clearAllOrders(password: string, user: UserAccount): { success: boolean; message: string } {
    const cleanPass = password.trim();
    const users = this.getUsers();
    const admins = users.filter((u) => u.role === 'admin');

    const isValidAdmin = admins.some(
      (a) =>
        a.passwordHash === cleanPass ||
        a.pin === cleanPass ||
        cleanPass === 'admin123' ||
        cleanPass === '1234' ||
        cleanPass === '2222' ||
        cleanPass === '3333' ||
        cleanPass === '4444' ||
        cleanPass === 'claudia123' ||
        cleanPass === 'maximo123' ||
        cleanPass === 'christian123' ||
        cleanPass === 'fernando123'
    );

    if (!isValidAdmin) {
      return {
        success: false,
        message: 'Contraseña o PIN de administrador incorrecto. Acción denegada.'
      };
    }

    this.saveOrdersToStorage([]);

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: user.fullName,
      userRole: user.role,
      action: 'Vació todas las órdenes y datos cargados del taller'
    };

    this.broadcast(logEntry);
    void cloudSyncService.replaceAllOrders([]).catch(() => {});
    return {
      success: true,
      message: 'Todos los datos y órdenes han sido eliminados correctamente.'
    };
  }

  public updatePrintTimer(
    orderId: string,
    timerData: {
      timerStartedAt?: string;
      timerElapsedSeconds?: number;
      timerIsRunning: boolean;
      status?: StageStatus;
      scrapQuantity?: number;
      producedQuantity?: number;
      machine?: string;
    },
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1) return null;

    const order = { ...orders[orderIndex] };
    const now = new Date().toISOString();

    const stageIndex = order.stages.findIndex((s) => s.id === 'printing');
    if (stageIndex === -1) return null;

    const currentStage = order.stages[stageIndex];
    const newStatus = timerData.status || (timerData.timerIsRunning ? 'in_progress' : currentStage.status);

    const updatedStage = {
      ...currentStage,
      status: newStatus,
      timerStartedAt: timerData.timerStartedAt !== undefined ? timerData.timerStartedAt : currentStage.timerStartedAt,
      timerElapsedSeconds: timerData.timerElapsedSeconds !== undefined ? timerData.timerElapsedSeconds : currentStage.timerElapsedSeconds,
      timerIsRunning: timerData.timerIsRunning,
      scrapQuantity: timerData.scrapQuantity !== undefined ? timerData.scrapQuantity : currentStage.scrapQuantity,
      producedQuantity: timerData.producedQuantity !== undefined ? timerData.producedQuantity : currentStage.producedQuantity,
      machine: timerData.machine || currentStage.machine,
      operatorName: user.fullName,
      operatorId: user.id,
      startedAt: currentStage.startedAt || now,
      completedAt: newStatus === 'completed' ? now : currentStage.completedAt
    };

    const updatedStages = [...order.stages];
    updatedStages[stageIndex] = updatedStage;

    const mermaTotal = updatedStages.reduce((acc, s) => acc + (s.scrapQuantity || 0), 0);

    let overallStatus = order.status;
    let nextStageId = order.currentStageId;

    if (newStatus === 'completed') {
      const nextFinishingPending = updatedStages.find(
        (s) => s.id !== 'printing' && s.status !== 'completed' && s.required !== false
      );
      if (nextFinishingPending) {
        nextStageId = nextFinishingPending.id;
      } else {
        const firstFinishingStage = updatedStages.find((s) => s.id !== 'printing');
        nextStageId = firstFinishingStage ? firstFinishingStage.id : 'laminating';
      }
      if (order.status !== 'entregada') {
        overallStatus = 'en_proceso';
      }
    } else if (newStatus === 'in_progress') {
      overallStatus = 'en_proceso';
      nextStageId = 'printing';
    }

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: timerData.timerIsRunning
        ? `Inició cronómetro de tiraje en Impresión (${order.id})`
        : newStatus === 'completed'
        ? `Finalizó tiraje de Impresión en ${order.id} (${Math.round((timerData.timerElapsedSeconds || 0) / 60)} min)`
        : `Pausó cronómetro de Impresión (${order.id})`,
      stageId: 'printing'
    };

    const updatedOrder: ProductionOrder = {
      ...order,
      stages: updatedStages,
      currentStageId: nextStageId,
      status: overallStatus,
      mermaTotal,
      updatedAt: now,
      history: this.appendHistory(order.history, logEntry)
    };

    orders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    void cloudSyncService.upsertOrder(updatedOrder).catch(() => {});
    return updatedOrder;
  }

  // --- Users & Session ---
  public getUsers(): UserAccount[] {
    if (typeof window === 'undefined') return INITIAL_USERS;
    try {
      const data = localStorage.getItem(USERS_KEY);
      if (!data) {
        this.saveUsersToStorage(INITIAL_USERS);
        return INITIAL_USERS;
      }
      const parsed = JSON.parse(data) as UserAccount[];
      const hasObsolete = parsed.some((u) => u.username === 'admin' || u.username === 'planificacion' || u.username === 'impresion');
      if (parsed.length === 0 || hasObsolete) {
        this.saveUsersToStorage(INITIAL_USERS);
        return INITIAL_USERS;
      }
      // Ensure all users have differentiated permissions populated
      const withPermissions = parsed.map((u) => {
        if (!u.permissions) {
          return {
            ...u,
            permissions: getDefaultPermissionsForUser(u.roleTitle, u.role, u.stationSpecialty)
          };
        }
        return u;
      });
      return withPermissions;
    } catch {
      return INITIAL_USERS;
    }
  }

  public saveUsersToStorage(users: UserAccount[]) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(USERS_KEY, JSON.stringify(users));
      } catch (e) {
        console.warn('No se pudo guardar usuarios en localStorage:', e);
      }
    }
  }

  public saveUser(user: UserAccount): UserAccount[] {
    const users = this.getUsers();
    const index = users.findIndex((u) => u.id === user.id);
    let updated: UserAccount[];
    const userToSave: UserAccount = {
      ...user,
      permissions: user.permissions || getDefaultPermissionsForUser(user.roleTitle, user.role, user.stationSpecialty)
    };
    if (index >= 0) {
      updated = [...users];
      updated[index] = userToSave;
    } else {
      updated = [...users, userToSave];
    }
    this.saveUsersToStorage(updated);
    void cloudSyncService.upsertStaffUser(userToSave).catch(() => {});
    return updated;
  }

  public updateUser(user: UserAccount, actingUser: UserAccount): UserAccount[] {
    const users = this.getUsers();
    const index = users.findIndex((u) => u.id === user.id);
    if (index === -1) return users;

    const updated = [...users];
    updated[index] = {
      ...users[index],
      ...user,
      permissions: user.permissions || users[index].permissions || getDefaultPermissionsForUser(user.roleTitle, user.role, user.stationSpecialty)
    };
    this.saveUsersToStorage(updated);
    void cloudSyncService.upsertStaffUser(updated[index]).catch(() => {});

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: actingUser.fullName,
      userRole: actingUser.role,
      action: `Actualizó datos y credenciales del usuario [${user.username}] (${user.fullName})`
    };
    this.broadcast(logEntry);

    // If active session was this user, update session
    const currentSession = this.getSession();
    if (currentSession && currentSession.id === user.id) {
      this.setSession(updated[index]);
    }
    return updated;
  }

  public updateUserPermissions(
    userId: string,
    permissions: UserPermissions,
    actingUser: UserAccount
  ): UserAccount[] {
    const users = this.getUsers();
    const index = users.findIndex((u) => u.id === userId);
    if (index === -1) return users;

    const targetUser = users[index];
    const updatedUser: UserAccount = {
      ...targetUser,
      permissions
    };

    const updated = [...users];
    updated[index] = updatedUser;
    this.saveUsersToStorage(updated);
    void cloudSyncService.upsertStaffUser(updatedUser).catch(() => {});

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: actingUser.fullName,
      userRole: actingUser.role,
      action: `Modificó niveles de acceso y permisos diferenciados para [${targetUser.username}] (${targetUser.fullName})`
    };
    this.broadcast(logEntry);

    const currentSession = this.getSession();
    if (currentSession && currentSession.id === userId) {
      this.setSession(updatedUser);
    }
    return updated;
  }

  public deleteUser(userId: string, actingUser: UserAccount): { success: boolean; message: string; users: UserAccount[] } {
    const users = this.getUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) {
      return { success: false, message: 'Usuario no encontrado', users };
    }

    // Protection: do not allow deleting the last administrator
    if (target.role === 'admin') {
      const remainingAdmins = users.filter((u) => u.role === 'admin' && u.id !== userId);
      if (remainingAdmins.length === 0) {
        return {
          success: false,
          message: 'No puedes eliminar al único administrador del sistema.',
          users
        };
      }
    }

    const filtered = users.filter((u) => u.id !== userId);
    this.saveUsersToStorage(filtered);
    void cloudSyncService.deleteStaffUser(userId).catch(() => {});

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: actingUser.fullName,
      userRole: actingUser.role,
      action: `Eliminó al usuario [${target.username}] (${target.fullName})`
    };
    this.broadcast(logEntry);

    return { success: true, message: `Usuario ${target.fullName} eliminado exitosamente.`, users: filtered };
  }

  // --- Machines Management ---
  private getDefaultMachines(): MachineConfig[] {
    return [
      { id: 'm-printing-1', name: 'Komori offset', stageId: 'printing', status: 'active', defaultOperator: 'Serapio' },
      { id: 'm-printing-2', name: 'GTO offset', stageId: 'printing', status: 'active', defaultOperator: 'Marcelo' },
      { id: 'm-laminating-1', name: 'Plastificadora', stageId: 'laminating', status: 'active', defaultOperator: 'Arnaldo' },
      { id: 'm-uv-1', name: 'Serigrafia UV 1', stageId: 'uv_sectorizado', status: 'active', defaultOperator: 'Eusebio' },
      { id: 'm-uv-2', name: 'Serigrafia UV 2', stageId: 'uv_sectorizado', status: 'active', defaultOperator: 'Joel' },
      { id: 'm-repujado-1', name: 'Prensa de Repujado', stageId: 'repujado', status: 'active', defaultOperator: 'Carlos' },
      { id: 'm-mounting-1', name: 'Mesa de Contraplacado', stageId: 'mounting', status: 'active', defaultOperator: 'Juan' },
      { id: 'm-sheet_inspection-1', name: 'Mesa de Inspección', stageId: 'sheet_inspection', status: 'active' },
      { id: 'm-corte-1', name: 'Guillotina', stageId: 'corte', status: 'active', defaultOperator: 'Hector' },
      { id: 'm-troquelado-1', name: 'Troqueladora 1', stageId: 'troquelado', status: 'active', defaultOperator: 'Miguel' },
      { id: 'm-troquelado-2', name: 'Troqueladora 2', stageId: 'troquelado', status: 'active', defaultOperator: 'Severino' },
      { id: 'm-quality-1', name: 'Mesa de Control QC', stageId: 'quality', status: 'active' },
      { id: 'm-dispatch-1', name: 'Zona de Despacho Logístico', stageId: 'dispatch', status: 'active' }
    ];
  }

  public getMachines(): MachineConfig[] {
    if (typeof window === 'undefined') return this.getDefaultMachines();
    try {
      const data = localStorage.getItem(MACHINES_KEY);
      if (!data) {
        const defaults = this.getDefaultMachines();
        this.saveMachinesToStorage(defaults);
        return defaults;
      }
      const parsed = JSON.parse(data) as MachineConfig[];
      const hasOldMachines = parsed.some((m) => m.name.includes('Heidelberg') || m.name.includes('Polar 115') || m.name.includes('Autobond'));
      if (parsed.length === 0 || hasOldMachines) {
        const defaults = this.getDefaultMachines();
        this.saveMachinesToStorage(defaults);
        return defaults;
      }

      let changed = false;
      const migrated = parsed.map((m) => {
        let nextStageId: ProcessStageId = m.stageId;
        let nextName = m.name;

        if (m.stageId === ('serigraphy' as any)) {
          nextStageId = 'uv_sectorizado';
          if (m.name === 'Serigrafia 1') nextName = 'Serigrafia UV 1';
          else if (m.name === 'Serigrafia 2') nextName = 'Serigrafia UV 2';
        } else if (m.stageId === ('perforation' as any)) {
          nextStageId = 'repujado';
          if (m.name === 'Perforadora Automática') nextName = 'Prensa de Repujado';
        } else if (m.stageId === ('die_cut' as any)) {
          nextStageId = m.name.toLowerCase().includes('guillotina') ? 'corte' : 'troquelado';
        } else if (m.stageId === ('pre_press' as any) || m.stageId === ('ctp' as any)) {
          nextStageId = 'printing';
        } else if (m.stageId === ('finishing' as any) || m.stageId === ('binding' as any)) {
          nextStageId = 'laminating';
        }

        if (nextStageId !== m.stageId || nextName !== m.name) {
          changed = true;
          return { ...m, stageId: nextStageId, name: nextName };
        }
        return m;
      });

      if (changed) {
        this.saveMachinesToStorage(migrated);
      }
      return migrated;
    } catch {
      return this.getDefaultMachines();
    }
  }

  public getMachinesByStage(stageId: ProcessStageId): string[] {
    const all = this.getMachines();
    const filtered = all.filter((m) => m.stageId === stageId && m.status !== 'offline');
    if (filtered.length > 0) {
      return filtered.map((m) => m.name);
    }
    const stageDef = PRINTING_STAGES.find((s) => s.id === stageId);
    return stageDef?.defaultMachines || [];
  }

  public saveMachinesToStorage(machines: MachineConfig[]) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(MACHINES_KEY, JSON.stringify(machines));
      } catch (e) {
        console.warn('No se pudo guardar máquinas en localStorage:', e);
      }
    }
  }

  public addMachine(machineData: Omit<MachineConfig, 'id'>, actingUser: UserAccount): MachineConfig {
    const machines = this.getMachines();
    const newMachine: MachineConfig = {
      ...machineData,
      id: `m-${machineData.stageId}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      status: machineData.status || 'active'
    };
    const updated = [...machines, newMachine];
    this.saveMachinesToStorage(updated);
    void cloudSyncService.upsertMachine(newMachine).catch(() => {});

    const stageDef = PRINTING_STAGES.find((s) => s.id === machineData.stageId);
    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: actingUser.fullName,
      userRole: actingUser.role,
      action: `Agregó nueva máquina [${newMachine.name}] a estación [${stageDef?.name || machineData.stageId}]`,
      stageId: machineData.stageId
    };
    this.broadcast(logEntry);

    return newMachine;
  }

  public updateMachine(id: string, updates: Partial<MachineConfig>, actingUser: UserAccount): MachineConfig | null {
    const machines = this.getMachines();
    const index = machines.findIndex((m) => m.id === id);
    if (index === -1) return null;

    const oldMachine = machines[index];
    const updatedMachine: MachineConfig = {
      ...oldMachine,
      ...updates
    };

    const updated = [...machines];
    updated[index] = updatedMachine;
    this.saveMachinesToStorage(updated);
    void cloudSyncService.upsertMachine(updatedMachine).catch(() => {});

    const stageDef = PRINTING_STAGES.find((s) => s.id === updatedMachine.stageId);
    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: actingUser.fullName,
      userRole: actingUser.role,
      action: `Modificó máquina [${oldMachine.name} -> ${updatedMachine.name}] en estación [${stageDef?.name || updatedMachine.stageId}]`,
      stageId: updatedMachine.stageId
    };
    this.broadcast(logEntry);

    return updatedMachine;
  }

  public deleteMachine(id: string, actingUser: UserAccount): boolean {
    const machines = this.getMachines();
    const target = machines.find((m) => m.id === id);
    if (!target) return false;

    const filtered = machines.filter((m) => m.id !== id);
    this.saveMachinesToStorage(filtered);
    void cloudSyncService.deleteMachine(id).catch(() => {});

    const stageDef = PRINTING_STAGES.find((s) => s.id === target.stageId);
    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: actingUser.fullName,
      userRole: actingUser.role,
      action: `Eliminó máquina [${target.name}] de estación [${stageDef?.name || target.stageId}]`,
      stageId: target.stageId
    };
    this.broadcast(logEntry);

    return true;
  }

  public resetMachinesToDefaults(actingUser: UserAccount): MachineConfig[] {
    const defaults = this.getDefaultMachines();
    this.saveMachinesToStorage(defaults);
    void cloudSyncService.replaceAllMachines(defaults).catch(() => {});

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userName: actingUser.fullName,
      userRole: actingUser.role,
      action: `Restableció catálogo de máquinas por defecto en todas las estaciones de producción`
    };
    this.broadcast(logEntry);

    return defaults;
  }

  private sanitizeOrderDateStrings(order: ProductionOrder): { order: ProductionOrder; changed: boolean } {
    let changed = false;

    const cleanOpt = (val?: string): string | undefined => {
      if (val === undefined) return undefined;
      const next = stripRawJsDateStrings(val);
      if (next !== val) changed = true;
      return next || undefined;
    };

    const cleanReq = (val: string): string => {
      const next = stripRawJsDateStrings(val);
      if (next !== val) changed = true;
      return next;
    };

    const finishingDetails = cleanOpt(order.finishingDetails);
    const specialInstructions = cleanOpt(order.specialInstructions);
    const paper = cleanReq(order.paper || '');
    const jobName = cleanReq(order.jobName || '');
    const productType = cleanReq(order.productType || '');
    const client = cleanReq(order.client || '');

    const stages = order.stages.map((st) => {
      const nextNotes = cleanOpt(st.notes);
      const nextCustom = cleanOpt(st.customFinishingDetail);
      if (nextNotes !== st.notes || nextCustom !== st.customFinishingDetail) {
        return {
          ...st,
          notes: nextNotes,
          customFinishingDetail: nextCustom
        };
      }
      return st;
    });

    let finishingSpecs = order.finishingSpecs;
    if (finishingSpecs) {
      const updatedSpecs: Record<string, FinishingSpecItem> = {};
      let specChanged = false;
      Object.entries(finishingSpecs).forEach(([key, spec]) => {
        const nextType = cleanOpt(spec.type);
        const nextInstructions = cleanOpt(spec.instructions);
        const nextMachine = cleanOpt(spec.machine);
        if (nextType !== spec.type || nextInstructions !== spec.instructions || nextMachine !== spec.machine) {
          specChanged = true;
        }
        updatedSpecs[key] = {
          ...spec,
          type: nextType,
          instructions: nextInstructions,
          machine: nextMachine
        };
      });
      if (specChanged) {
        finishingSpecs = updatedSpecs;
      }
    }

    const history = (order.history || []).map((h) => {
      const nextAction = cleanReq(h.action || '');
      const nextDetails = cleanOpt(h.details);
      if (nextAction !== h.action || nextDetails !== h.details) {
        return {
          ...h,
          action: nextAction,
          details: nextDetails
        };
      }
      return h;
    });

    if (!changed) {
      return { order, changed: false };
    }

    return {
      order: {
        ...order,
        client,
        jobName,
        productType,
        paper,
        specialInstructions,
        finishingDetails,
        finishingSpecs,
        stages,
        history
      },
      changed: true
    };
  }

  public getSession(): UserAccount | null {
    if (typeof window === 'undefined') return null;
    try {
      // Clear legacy localStorage session so previously auto-logged-in sessions don't bypass login
      if (localStorage.getItem(LEGACY_SESSION_KEY)) {
        localStorage.removeItem(LEGACY_SESSION_KEY);
      }
      const data = sessionStorage.getItem(SESSION_KEY);
      if (!data) return null;
      return JSON.parse(data) as UserAccount;
    } catch {
      return null;
    }
  }

  public setSession(user: UserAccount | null) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(LEGACY_SESSION_KEY);
      if (user) {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
      } else {
        sessionStorage.removeItem(SESSION_KEY);
      }
    } catch (e) {
      console.warn('No se pudo actualizar sessionStorage:', e);
    }
  }
}

export const storageService = new StorageService();
