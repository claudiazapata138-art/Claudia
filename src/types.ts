export type UserRole = 'admin' | 'operator';

export type ProcessStageId =
  | 'printing'
  | 'laminating'
  | 'uv_sectorizado'
  | 'repujado'
  | 'mounting'
  | 'sheet_inspection'
  | 'corte'
  | 'troquelado'
  | 'quality'
  | 'dispatch'
  // Legacy backwards-compatibility identifiers
  | 'serigraphy'
  | 'perforation'
  | 'die_cut'
  | 'pre_press'
  | 'ctp'
  | 'finishing'
  | 'binding';

export type StageStatus = 'pending' | 'in_progress' | 'completed' | 'blocked';

export type OrderPriority = 'urgente' | 'alta' | 'normal' | 'baja';

export type OrderOverallStatus =
  | 'en_espera'
  | 'en_proceso'
  | 'pausada'
  | 'finalizada'
  | 'entregada';

export interface StageDefinition {
  id: ProcessStageId;
  name: string;
  shortName: string;
  icon: string;
  description: string;
  defaultMachines: string[];
}

export interface MachineConfig {
  id: string;
  name: string;
  stageId: ProcessStageId;
  brandModel?: string;
  status?: 'active' | 'maintenance' | 'offline';
  defaultOperator?: string;
}

export interface FinishingSpecItem {
  required: boolean;
  type?: string;
  instructions?: string;
  machine?: string;
}

export interface OrderStage {
  id: ProcessStageId;
  name: string;
  status: StageStatus;
  startedAt?: string;
  completedAt?: string;
  operatorId?: string;
  operatorName?: string;
  machine?: string;
  notes?: string;
  scrapQuantity?: number; // Merma
  producedQuantity?: number; // Unidades buenas
  timerStartedAt?: string;
  timerElapsedSeconds?: number;
  timerIsRunning?: boolean;
  required?: boolean; // Si este acabado aplica al trabajo
  customFinishingDetail?: string; // Detalle personalizado específico de este acabado
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  userName: string;
  userRole: UserRole;
  action: string;
  details?: string;
  stageId?: ProcessStageId;
}

export interface ProductionOrder {
  id: string; // e.g., "OP-2026-104"
  purchaseOrder?: string; // Orden de Compra (OC)
  itemCode?: string; // Código del Ítem / SKU (ej. "ITM-0492", "CAJ-500")
  client: string;
  jobName: string;
  productType: string;
  quantity: number;
  sheetsInRun?: number; // Pliegos en tiraje
  paper: string;
  inkColors?: string; // Deprecado / Opcional (eliminado de formularios y tablas)
  priority: OrderPriority;
  priorityMode?: 'auto' | 'manual';
  entryDate: string; // ISO string
  deliveryDate: string; // ISO string
  stages: OrderStage[];
  currentStageId: ProcessStageId;
  status: OrderOverallStatus;
  specialInstructions?: string;
  finishingDetails?: string; // Resumen personalizado de acabados para el trabajo
  finishingSpecs?: Record<string, FinishingSpecItem>; // Detalles personalizados por estación de acabado
  mermaTotal: number;
  unitPrice?: number; // Precio unitario (ej. 0.85)
  totalPrice?: number; // Precio total facturación (ej. 21250)
  currency?: string; // Moneda: 'S/' o 'USD' (por defecto 'S/')
  history: ActivityLogEntry[];
  assignedOperator?: string;
  readyForAudit?: boolean; // Indicador de orden lista para auditoría desde Acabados
  readyForAuditAt?: string;
  readyForAuditBy?: string;
  readyForDelivery?: boolean; // Indicador de orden lista por entregar desde Acabados
  readyForDeliveryAt?: string;
  readyForDeliveryBy?: string;
  inRevision?: boolean; // Indicador de orden en revisión desde Acabados
  inRevisionAt?: string;
  inRevisionBy?: string;
  inDieCut?: boolean; // Indicador de orden en troquelado desde Acabados
  inDieCutAt?: string;
  inDieCutBy?: string;
  inThreading?: boolean; // Indicador de orden en enhebrado desde Acabados
  inThreadingAt?: string;
  inThreadingBy?: string;
  inMounting?: boolean; // Indicador de orden en contraplacado desde Acabados
  inMountingAt?: string;
  inMountingBy?: string;
  inSpotUv?: boolean; // Indicador de orden en UV sectorizado desde Acabados
  inSpotUvAt?: string;
  inSpotUvBy?: string;
  inLaminating?: boolean; // Indicador de orden en plastificado desde Acabados
  inLaminatingAt?: string;
  inLaminatingBy?: string;
  inFoils?: boolean; // Indicador de orden en foils desde Acabados
  inFoilsAt?: string;
  inFoilsBy?: string;
  inPerforation?: boolean; // Indicador de orden en perforación desde Acabados
  inPerforationAt?: string;
  inPerforationBy?: string;
  inCutting?: boolean; // Indicador de orden en corte desde Acabados
  inCuttingAt?: string;
  inCuttingBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserPermissions {
  canEditOrders: boolean; // Editar OP (datos técnicos, cliente, tiraje, pliegos, fechas)
  canCreateOrders: boolean; // Crear nuevas OPs / Importar Excel
  canDeleteOrders: boolean; // Eliminar OPs
  canUpdateStages: boolean; // Actualizar procesos, mermas y máquinas en planta
  canChangePriority: boolean; // Modificar prioridades de entrega
  canManageUsers: boolean; // Administrar usuarios y editar niveles de acceso
  canManageMachines: boolean; // Administrar catálogo de máquinas
  canViewMetrics: boolean; // Ver tablero de métricas y rendimiento
  canViewPrices?: boolean; // Visualización de lista y precios (Gerencia)
  allowedStages?: ProcessStageId[] | 'all'; // Estaciones autorizadas para edición
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  roleTitle?: string; // e.g., "Adm. Producción", "Jefe de Planta", "Ventas", "Gerente"
  stationSpecialty?: ProcessStageId | 'all';
  permissions?: UserPermissions; // Niveles de acceso diferenciados por usuario
  passwordHash: string; // For mock/local auth
  pin?: string;
  avatarBg?: string;
}
