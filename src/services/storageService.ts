import { ProductionOrder, UserAccount, UserPermissions, ActivityLogEntry, ProcessStageId, StageStatus, OrderOverallStatus, OrderPriority, MachineConfig, FinishingSpecItem } from '../types';
import { INITIAL_ORDERS, INITIAL_USERS, PRINTING_STAGES } from '../data/initialData';
import { calculateAutoPriority, stripRawJsDateStrings } from '../utils/priorityUtils';
import { getDefaultPermissionsForUser } from '../utils/permissions';
import { ParsedPriceItem } from './excelService';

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

  // --- Orders ---
  public getOrders(): ProductionOrder[] {
    if (typeof window === 'undefined') return INITIAL_ORDERS;
    try {
      let data = localStorage.getItem(ORDERS_KEY);
      if (!data) {
        // Check if there are orders in old key to migrate
        const oldData = localStorage.getItem(OLD_ORDERS_KEY);
        if (oldData) {
          try {
            const oldParsed = JSON.parse(oldData) as ProductionOrder[];
            const converted = oldParsed.map((o) => {
              const matchInitial = INITIAL_ORDERS.find((init) => init.id === o.id);
              if (matchInitial) {
                return {
                  ...o,
                  unitPrice: matchInitial.unitPrice,
                  totalPrice: matchInitial.totalPrice,
                  currency: '$'
                };
              }
              const uPrice = o.unitPrice !== undefined ? Math.round((o.unitPrice / 3.8) * 1000) / 1000 : 0.25;
              const tPrice = o.totalPrice !== undefined ? Math.round((o.totalPrice / 3.8) * 100) / 100 : Math.round(o.quantity * uPrice * 100) / 100;
              return {
                ...o,
                unitPrice: uPrice,
                totalPrice: tPrice,
                currency: '$'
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
        const stageMap = new Map(order.stages.map((s) => [s.id, s]));
        const hasAllStages = PRINTING_STAGES.every((def) => stageMap.has(def.id));
        if (hasAllStages && order.stages.length === PRINTING_STAGES.length && order.stages[0].id === 'printing') {
          return order;
        }
        needsSave = true;

        const newStages = PRINTING_STAGES.map((def) => {
          let existing = stageMap.get(def.id);
          if (!existing) {
            // Check legacy stage aliases
            if (def.id === 'uv_sectorizado') {
              existing = stageMap.get('serigraphy' as any);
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
            required: false
          };
        });

        let currentStageId = order.currentStageId;
        if (currentStageId === ('pre_press' as any) || currentStageId === ('ctp' as any)) {
          currentStageId = 'printing';
        } else if (currentStageId === ('finishing' as any)) {
          currentStageId = 'laminating';
        } else if (currentStageId === ('serigraphy' as any)) {
          currentStageId = 'uv_sectorizado';
        } else if (currentStageId === ('die_cut' as any)) {
          currentStageId = 'corte';
        }

        return {
          ...order,
          stages: newStages,
          currentStageId
        };
      });

      // Automatic priority, currency in USD and itemCode synchronization
      const withAutoPriorities = migrated.map((order) => {
        let updated = order;
        let itemCode = order.itemCode;
        const matchInitialForSync = INITIAL_ORDERS.find((init) => init.id === order.id);
        if (!itemCode && matchInitialForSync?.itemCode) {
          itemCode = matchInitialForSync.itemCode;
          updated = { ...updated, itemCode };
          needsSave = true;
        }
        if (!updated.purchaseOrder && matchInitialForSync?.purchaseOrder) {
          updated = { ...updated, purchaseOrder: matchInitialForSync.purchaseOrder };
          needsSave = true;
        }

        // Price, Currency and Millares synchronization
        const matchInitial = INITIAL_ORDERS.find((init) => init.id === order.id);
        if (matchInitial && order.quantity >= 1000 && matchInitial.quantity < 1000) {
          updated = {
            ...updated,
            quantity: matchInitial.quantity,
            sheetsInRun: matchInitial.sheetsInRun
          };
          needsSave = true;
        }

        if (matchInitial && (order.currency === 'S/' || order.currency === undefined)) {
          updated = {
            ...updated,
            unitPrice: matchInitial.unitPrice,
            totalPrice: matchInitial.totalPrice,
            currency: '$'
          };
          needsSave = true;
        } else if (order.currency === 'S/') {
          const unitPrice = order.unitPrice !== undefined ? Math.round((order.unitPrice / 3.8) * 1000) / 1000 : 0.25;
          const totalPrice = order.totalPrice !== undefined ? Math.round((order.totalPrice / 3.8) * 100) / 100 : Math.round(order.quantity * unitPrice * 100) / 100;
          updated = {
            ...updated,
            unitPrice,
            totalPrice,
            currency: '$'
          };
          needsSave = true;
        } else if (order.totalPrice === undefined || order.unitPrice === undefined || !order.currency) {
          if (matchInitial?.totalPrice !== undefined) {
            updated = {
              ...updated,
              unitPrice: matchInitial.unitPrice,
              totalPrice: matchInitial.totalPrice,
              currency: matchInitial.currency || '$'
            };
            needsSave = true;
          } else {
            const unitPrice = 0.25;
            const totalPrice = Math.round(order.quantity * unitPrice * 100) / 100;
            updated = {
              ...updated,
              unitPrice,
              totalPrice,
              currency: '$'
            };
            needsSave = true;
          }
        }

        const cleaned = this.sanitizeOrderDateStrings(updated);
        if (cleaned.changed) {
          needsSave = true;
          updated = cleaned.order;
        }

        const mode = updated.priorityMode || 'auto';
        if (mode === 'auto') {
          const autoP = calculateAutoPriority(updated.deliveryDate);
          if (autoP !== updated.priority) {
            needsSave = true;
            updated = { ...updated, priority: autoP, priorityMode: 'auto' as const };
          }
        }
        return updated;
      });

      if (needsSave) {
        this.saveOrdersToStorage(withAutoPriorities);
      }
      return withAutoPriorities;
    } catch {
      return INITIAL_ORDERS;
    }
  }

  private saveOrdersToStorage(orders: ProductionOrder[]) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    }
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
      history: [logEntry, ...(sanitized.history || [])]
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
      details: `Fecha de entrega: ${new Date(currentOrder.deliveryDate).toLocaleDateString()}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      priority: finalPriority,
      priorityMode: newMode,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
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
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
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

    const newOrders = orders.map((order) => {
      // Recalculate priority based on delivery date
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
        return {
          ...order,
          priority: calculated,
          priorityMode: 'auto' as const,
          updatedAt: now,
          history: [logEntry, ...(order.history || [])]
        };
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

    const updatedStage = {
      ...currentStage,
      status: updates.status,
      machine: updates.machine !== undefined ? updates.machine : currentStage.machine,
      notes: updates.notes !== undefined ? updates.notes : currentStage.notes,
      customFinishingDetail: updates.customFinishingDetail !== undefined ? updates.customFinishingDetail : currentStage.customFinishingDetail,
      scrapQuantity: updates.scrapQuantity !== undefined ? updates.scrapQuantity : currentStage.scrapQuantity,
      producedQuantity: updates.producedQuantity !== undefined ? updates.producedQuantity : currentStage.producedQuantity,
      operatorName: user.fullName,
      operatorId: user.id,
      startedAt: isStarting ? now : (currentStage.startedAt || now),
      completedAt: isFinishing ? now : currentStage.completedAt,
      timerStartedAt: (updates as any).timerStartedAt !== undefined ? (updates as any).timerStartedAt : currentStage.timerStartedAt,
      timerElapsedSeconds: (updates as any).timerElapsedSeconds !== undefined ? (updates as any).timerElapsedSeconds : currentStage.timerElapsedSeconds,
      timerIsRunning: (updates as any).timerIsRunning !== undefined ? (updates as any).timerIsRunning : currentStage.timerIsRunning
    };

    const updatedStages = [...order.stages];
    updatedStages[stageIndex] = updatedStage;

    // Recalculate total scrap (merma)
    const mermaTotal = updatedStages.reduce((acc, s) => acc + (s.scrapQuantity || 0), 0);

    // Calculate overall order status and active stage (skipping non-required finishing stages)
    let nextStageId = stageId;
    let overallStatus: OrderOverallStatus = order.status;

    if (isFinishing) {
      if (stageId === 'dispatch') {
        // Requirement: "Cuando se marque despacho colocarlo como oc completada"
        overallStatus = 'finalizada';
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
        overallStatus = 'en_proceso';
      } else {
        // Find the next finishing stage that is NOT completed and IS required for this job
        const nextPendingIndex = updatedStages.findIndex(
          (s, idx) => idx > stageIndex && s.status !== 'completed' && s.required !== false
        );
        if (nextPendingIndex !== -1) {
          nextStageId = updatedStages[nextPendingIndex].id;
        } else {
          // Check if any required stage is not completed
          const hasUnfinishedRequired = updatedStages.some(
            (s) => s.id !== 'printing' && s.status !== 'completed' && s.required !== false
          );
          if (!hasUnfinishedRequired) {
            overallStatus = 'finalizada';
          }
        }
      }
    } else if (updates.status === 'blocked') {
      overallStatus = 'pausada';
    } else if (updates.status !== 'completed' && order.status === 'finalizada') {
      // Si se desmarca despacho u otra etapa en una orden finalizada, vuelve a en_proceso
      overallStatus = 'en_proceso';
      nextStageId = stageId;
    }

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
      stages: updatedStages,
      currentStageId: nextStageId,
      status: overallStatus,
      mermaTotal,
      updatedAt: now,
      history: [logEntry, ...(order.history || [])]
    };

    orders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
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

      // Requirement: "Los procesos que aparezcan en cada op solo el acabados, y sea para marcar manualmente"
      // Requirement: "Cuando se marque despacho colocarlo como oc completada"
      // Para procesos de acabados en planta, se permite el marcado manual directo
      return { canCheck: true };
    }

    return { canCheck: true };
  }

  public toggleStageCheck(
    orderId: string,
    stageId: ProcessStageId,
    user: UserAccount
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
      // Must check preceding required stages
      const validation = this.validateStageCheckEligibility(order, stageId);
      if (!validation.canCheck) {
        return {
          success: false,
          message: validation.reason || 'No se puede marcar esta etapa aún según el orden de proceso.'
        };
      }

      // Preceding stages are completed -> mark as completed!
      const updatedOrder = this.updateStage(
        orderId,
        stageId,
        { status: 'completed' },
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
      // Unchecking stage -> mark back to in_progress or pending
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
      history: [logEntry, ...(order.history || [])]
    };

    const newOrders = [...orders];
    newOrders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(newOrders);
    this.broadcast(logEntry);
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
      history: [logEntry, ...(current.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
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
      existingIndexMap.set(o.id.trim().toLowerCase(), idx);
    });
    const processedNewKeys = new Set<string>();
    const now = new Date().toISOString();

    const addedOrders: ProductionOrder[] = [];
    let ocUpdatedCount = 0;
    let skippedCount = 0;

    newOrders.forEach((o) => {
      const normalizedId = o.id.trim().toLowerCase();
      if (!normalizedId) {
        skippedCount++;
        return;
      }

      if (existingIndexMap.has(normalizedId)) {
        const existingIdx = existingIndexMap.get(normalizedId)!;
        const existingOrder = updatedCurrentOrders[existingIdx];
        const existingOc = existingOrder.purchaseOrder?.trim() || '';
        const incomingOc = o.purchaseOrder?.trim() || '';

        if (!existingOc && incomingOc) {
          const ocLog: ActivityLogEntry = {
            id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            timestamp: now,
            userName: user.fullName,
            userRole: user.role,
            action: `Agregó OC ${incomingOc} a orden existente ${existingOrder.id} desde Excel`
          };
          updatedCurrentOrders[existingIdx] = {
            ...existingOrder,
            purchaseOrder: incomingOc,
            updatedAt: now,
            history: [ocLog, ...(existingOrder.history || [])]
          };
          ocUpdatedCount++;
        } else {
          skippedCount++;
        }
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
        history: [logEntry, ...(cleanedOrder.history || [])]
      };
      addedOrders.push(enriched);
    });

    if (addedOrders.length === 0 && ocUpdatedCount === 0) {
      return { addedCount: 0, ocUpdatedCount: 0, skippedCount };
    }

    const merged = [...addedOrders, ...updatedCurrentOrders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    this.saveOrdersToStorage(merged);

    const summaryParts: string[] = [];
    if (addedOrders.length > 0) {
      summaryParts.push(`Agregó ${addedOrders.length} nuevas órdenes`);
    }
    if (ocUpdatedCount > 0) {
      summaryParts.push(`completó OC en ${ocUpdatedCount} órdenes existentes`);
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
    return { addedCount: addedOrders.length, ocUpdatedCount, skippedCount };
  }

  public importPriceList(items: ParsedPriceItem[], user: UserAccount): { updatedCount: number; createdCount: number } {
    const orders = this.getOrders();
    const now = new Date().toISOString();
    let updatedCount = 0;
    let createdCount = 0;

    const ordersMap = new Map<string, ProductionOrder>(orders.map((o) => [o.id, o]));

    items.forEach((item) => {
      // Find match
      let matchedOrder: ProductionOrder | undefined;
      if (item.id && ordersMap.has(item.id)) {
        matchedOrder = ordersMap.get(item.id);
      } else if (item.matchedExistingOrderId && ordersMap.has(item.matchedExistingOrderId)) {
        matchedOrder = ordersMap.get(item.matchedExistingOrderId);
      } else {
        // Search by itemCode
        const found = Array.from(ordersMap.values()).find(
          (o) => o.itemCode && o.itemCode.toLowerCase() === item.itemCode.toLowerCase()
        );
        if (found) {
          matchedOrder = found;
        } else {
          // Search by product name
          const foundByName = Array.from(ordersMap.values()).find(
            (o) => o.jobName.toLowerCase() === item.product.toLowerCase()
          );
          if (foundByName) matchedOrder = foundByName;
        }
      }

      if (matchedOrder) {
        // Update price, status, delivery date
        const logEntry: ActivityLogEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          timestamp: now,
          userName: user.fullName,
          userRole: user.role,
          action: `Actualizó precio de ${matchedOrder.id} vía Excel`,
          details: `Precio: ${item.currency || '$'} ${item.totalPrice.toFixed(2)} | Estado: ${item.status} | Entrega: ${new Date(item.deliveryDate).toLocaleDateString()}`
        };

        const updated: ProductionOrder = {
          ...matchedOrder,
          totalPrice: item.totalPrice,
          unitPrice: item.unitPrice !== undefined ? item.unitPrice : matchedOrder.unitPrice,
          currency: item.currency || matchedOrder.currency || '$',
          status: item.status || matchedOrder.status,
          deliveryDate: item.deliveryDate || matchedOrder.deliveryDate,
          itemCode: item.itemCode || matchedOrder.itemCode,
          updatedAt: now,
          history: [logEntry, ...(matchedOrder.history || [])]
        };

        ordersMap.set(matchedOrder.id, updated);
        updatedCount++;
      } else {
        // Create new order
        const newId = item.id || `OP-${new Date().getFullYear()}-${String(orders.length + createdCount + 201).padStart(4, '0')}`;
        const logEntry: ActivityLogEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          timestamp: now,
          userName: user.fullName,
          userRole: user.role,
          action: `Creó orden ${newId} desde Excel de Precios`,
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
        createdCount++;
      }
    });

    const merged = Array.from(ordersMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    this.saveOrdersToStorage(merged);

    const summaryLog: ActivityLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: `Carga de Precios Excel: ${updatedCount} actualizadas, ${createdCount} creadas`
    };

    this.broadcast(summaryLog);
    return { updatedCount, createdCount };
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
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public updateOrderStatus(
    orderId: string,
    status: OrderOverallStatus,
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
      action: `Cambió estado general a [${status.toUpperCase()}] en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      status,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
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
      action: `Marcó la OP ${orderId} como ENTREGADA y la retiró de la lista`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      stages: updatedStages,
      currentStageId: 'dispatch',
      status: 'entregada',
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderReadyForAudit(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextReady = !currentOrder.readyForAudit;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextReady
        ? `Marcó la OP ${orderId} como LISTO PARA AUDITORÍA`
        : `Retiró la marca Listo para Auditoría en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      readyForAudit: nextReady,
      readyForAuditAt: nextReady ? now : undefined,
      readyForAuditBy: nextReady ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderReadyForDelivery(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextReady = !currentOrder.readyForDelivery;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextReady
        ? `Marcó la OP ${orderId} como LISTO POR ENTREGAR`
        : `Retiró la marca Listo por Entregar en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      readyForDelivery: nextReady,
      readyForDeliveryAt: nextReady ? now : undefined,
      readyForDeliveryBy: nextReady ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderInRevision(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder.inRevision;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como EN REVISIÓN`
        : `Retiró la marca En Revisión en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      inRevision: nextState,
      inRevisionAt: nextState ? now : undefined,
      inRevisionBy: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderInDieCut(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder.inDieCut;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como EN TROQUELADO`
        : `Retiró la marca En Troquelado en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      inDieCut: nextState,
      inDieCutAt: nextState ? now : undefined,
      inDieCutBy: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderInThreading(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder.inThreading;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como EN ENHEBRADO`
        : `Retiró la marca En Enhebrado en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      inThreading: nextState,
      inThreadingAt: nextState ? now : undefined,
      inThreadingBy: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderInMounting(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder.inMounting;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como EN CONTRAPLACADO`
        : `Retiró la marca En Contraplacado en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      inMounting: nextState,
      inMountingAt: nextState ? now : undefined,
      inMountingBy: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderInSpotUv(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder.inSpotUv;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como EN UV SECTORIZADO`
        : `Retiró la marca En UV Sectorizado en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      inSpotUv: nextState,
      inSpotUvAt: nextState ? now : undefined,
      inSpotUvBy: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderInLaminating(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder.inLaminating;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como EN PLASTIFICADO`
        : `Retiró la marca En Plastificado en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      inLaminating: nextState,
      inLaminatingAt: nextState ? now : undefined,
      inLaminatingBy: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public toggleOrderInFoils(
    orderId: string,
    user: UserAccount
  ): ProductionOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const currentOrder = orders[index];
    const now = new Date().toISOString();
    const nextState = !currentOrder.inFoils;

    const logEntry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: now,
      userName: user.fullName,
      userRole: user.role,
      action: nextState
        ? `Marcó la OP ${orderId} como EN FOILS`
        : `Retiró la marca En Foils en ${orderId}`
    };

    const updatedOrder: ProductionOrder = {
      ...currentOrder,
      inFoils: nextState,
      inFoilsAt: nextState ? now : undefined,
      inFoilsBy: nextState ? user.fullName : undefined,
      updatedAt: now,
      history: [logEntry, ...(currentOrder.history || [])]
    };

    orders[index] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
    return updatedOrder;
  }

  public resetToDefaults(): ProductionOrder[] {
    this.saveOrdersToStorage(INITIAL_ORDERS);
    this.broadcast();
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

    let overallStatus = order.status;
    let nextStageId = order.currentStageId;

    if (newStatus === 'completed') {
      const nextPendingIndex = updatedStages.findIndex((s, idx) => idx > stageIndex && s.status !== 'completed');
      if (nextPendingIndex !== -1) {
        nextStageId = updatedStages[nextPendingIndex].id;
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
      updatedAt: now,
      history: [logEntry, ...(order.history || [])]
    };

    orders[orderIndex] = updatedOrder;
    this.saveOrdersToStorage(orders);
    this.broadcast(logEntry);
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
      const hasHector = parsed.some((u) => u.username === 'hector');
      const hasSerapio = parsed.some((u) => u.username === 'serapio');
      if (hasObsolete || !hasHector || !hasSerapio) {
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
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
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
      { id: 'm-serigraphy-1', name: 'Serigrafia 1', stageId: 'serigraphy', status: 'active', defaultOperator: 'Eusebio' },
      { id: 'm-serigraphy-2', name: 'Serigrafia 2', stageId: 'serigraphy', status: 'active', defaultOperator: 'Joel' },
      { id: 'm-mounting-1', name: 'Mesa de Contraplacado', stageId: 'mounting', status: 'active' },
      { id: 'm-sheet_inspection-1', name: 'Mesa de Inspección', stageId: 'sheet_inspection', status: 'active' },
      { id: 'm-perforation-1', name: 'Perforadora Automática', stageId: 'perforation', status: 'active' },
      { id: 'm-die_cut-1', name: 'Guillotina', stageId: 'die_cut', status: 'active', defaultOperator: 'Hector' },
      { id: 'm-die_cut-2', name: 'Troqueladora 1', stageId: 'die_cut', status: 'active', defaultOperator: 'Miguel' },
      { id: 'm-die_cut-3', name: 'Troqueladora 2', stageId: 'die_cut', status: 'active', defaultOperator: 'Severino' },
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
      const hasGuillotina = parsed.some((m) => m.name === 'Guillotina');
      const hasKomori = parsed.some((m) => m.name === 'Komori offset');
      if (hasOldMachines || !hasGuillotina || !hasKomori) {
        const defaults = this.getDefaultMachines();
        this.saveMachinesToStorage(defaults);
        return defaults;
      }
      return parsed;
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
      localStorage.setItem(MACHINES_KEY, JSON.stringify(machines));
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
    localStorage.removeItem(LEGACY_SESSION_KEY);
    if (user) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }
}

export const storageService = new StorageService();
