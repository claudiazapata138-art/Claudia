import { UserAccount, UserPermissions, ProcessStageId, UserRole } from '../types';

export const DEFAULT_ROLE_PERMISSIONS: Record<string, UserPermissions> = {
  'Adm. Producción': {
    canEditOrders: true,
    canCreateOrders: true,
    canDeleteOrders: true,
    canUpdateStages: true,
    canChangePriority: true,
    canManageUsers: true,
    canManageMachines: true,
    canViewMetrics: true,
    canViewPrices: false,
    allowedStages: 'all'
  },
  'Jefe de Planta': {
    canEditOrders: true,
    canCreateOrders: false,
    canDeleteOrders: false,
    canUpdateStages: true,
    canChangePriority: true,
    canManageUsers: false,
    canManageMachines: true,
    canViewMetrics: false,
    canViewPrices: false,
    allowedStages: 'all'
  },
  'Ventas': {
    canEditOrders: false,
    canCreateOrders: false,
    canDeleteOrders: false,
    canUpdateStages: false,
    canChangePriority: false,
    canManageUsers: false,
    canManageMachines: false,
    canViewMetrics: false,
    canViewPrices: false,
    allowedStages: []
  },
  'Gerente': {
    canEditOrders: true,
    canCreateOrders: true,
    canDeleteOrders: true,
    canUpdateStages: true,
    canChangePriority: true,
    canManageUsers: true,
    canManageMachines: true,
    canViewMetrics: true,
    canViewPrices: true,
    allowedStages: 'all'
  },
  'Operario': {
    canEditOrders: false,
    canCreateOrders: false,
    canDeleteOrders: false,
    canUpdateStages: true,
    canChangePriority: false,
    canManageUsers: false,
    canManageMachines: false,
    canViewMetrics: false,
    canViewPrices: false,
    allowedStages: []
  }
};

export const getDefaultPermissionsForUser = (
  roleTitle?: string,
  role?: UserRole,
  specialty?: ProcessStageId | 'all'
): UserPermissions => {
  const title = (roleTitle || '').trim();

  if (title === 'Adm. Producción' || title.toLowerCase().includes('adm')) {
    return { ...DEFAULT_ROLE_PERMISSIONS['Adm. Producción'] };
  }
  if (title === 'Jefe de Planta' || title.toLowerCase().includes('planta')) {
    return { ...DEFAULT_ROLE_PERMISSIONS['Jefe de Planta'] };
  }
  if (title === 'Ventas' || title.toLowerCase().includes('ventas')) {
    return { ...DEFAULT_ROLE_PERMISSIONS['Ventas'] };
  }
  if (title === 'Gerente' || title.toLowerCase().includes('gerente')) {
    return { ...DEFAULT_ROLE_PERMISSIONS['Gerente'] };
  }

  // Operator default with specific machine/station specialty
  const allowed = specialty && specialty !== 'all' ? [specialty] : specialty === 'all' ? 'all' : [];
  return {
    ...DEFAULT_ROLE_PERMISSIONS['Operario'],
    allowedStages: allowed
  };
};

export const isSalesRole = (user?: UserAccount | null): boolean => {
  if (!user) return false;
  return (user.roleTitle || '').trim().toLowerCase().includes('ventas');
};

export const isPlantManagerRole = (user?: UserAccount | null): boolean => {
  if (!user) return false;
  return (user.roleTitle || '').trim().toLowerCase().includes('planta');
};

export const isProductionAdminRole = (user?: UserAccount | null): boolean => {
  if (!user) return false;
  const title = (user.roleTitle || '').trim().toLowerCase();
  return title === 'adm. producción' || title === 'adm. produccion' || title.includes('adm');
};

export const getUserPermissions = (user?: UserAccount | null): UserPermissions => {
  if (!user) {
    return {
      canEditOrders: false,
      canCreateOrders: false,
      canDeleteOrders: false,
      canUpdateStages: false,
      canChangePriority: false,
      canManageUsers: false,
      canManageMachines: false,
      canViewMetrics: false,
      canViewPrices: false,
      allowedStages: []
    };
  }

  const basePerms = user.permissions
    ? {
        canViewPrices: false,
        ...user.permissions
      }
    : getDefaultPermissionsForUser(user.roleTitle, user.role, user.stationSpecialty);

  if (isSalesRole(user)) {
    return {
      ...DEFAULT_ROLE_PERMISSIONS['Ventas'],
      canViewPrices: false
    };
  }

  if (isPlantManagerRole(user)) {
    return {
      ...basePerms,
      canViewMetrics: false,
      canViewPrices: false
    };
  }

  return basePerms;
};

export const canAccessPriceList = (user?: UserAccount | null): boolean => {
  if (!user || isSalesRole(user) || isPlantManagerRole(user)) return false;
  const perms = getUserPermissions(user);
  return Boolean(perms.canViewPrices || user.role === 'admin');
};

export const canAccessClientOrders = (user?: UserAccount | null): boolean => {
  return isSalesRole(user);
};

export const canAccessOrderList = (user?: UserAccount | null): boolean => {
  return !isSalesRole(user);
};

export const getDefaultTabForUser = (user?: UserAccount | null): 'list' | 'clients' => {
  return isSalesRole(user) ? 'clients' : 'list';
};

export const canUserEditStage = (
  user: UserAccount | null | undefined,
  stageId: ProcessStageId
): boolean => {
  if (!user) return false;
  const perms = getUserPermissions(user);
  if (!perms.canUpdateStages) return false;
  if (perms.allowedStages === 'all' || user.role === 'admin') return true;
  if (Array.isArray(perms.allowedStages)) {
    return perms.allowedStages.includes(stageId);
  }
  if (user.stationSpecialty === 'all') return true;
  return user.stationSpecialty === stageId;
};

export const PERMISSION_LABELS: {
  key: keyof Omit<UserPermissions, 'allowedStages'>;
  label: string;
  description: string;
  category: 'Producción' | 'Planta' | 'Sistema';
}[] = [
  {
    key: 'canEditOrders',
    label: 'Editar Órdenes de Producción (OP)',
    description: 'Modificar datos del cliente, ítem, saldo, pliegos, fechas y acabados',
    category: 'Producción'
  },
  {
    key: 'canCreateOrders',
    label: 'Crear OPs / Importar Excel',
    description: 'Registrar nuevos trabajos manualmente o cargar archivos de Excel',
    category: 'Producción'
  },
  {
    key: 'canDeleteOrders',
    label: 'Eliminar Órdenes de Producción',
    description: 'Borrar permanentemente órdenes y sus registros históricos',
    category: 'Producción'
  },
  {
    key: 'canChangePriority',
    label: 'Modificar Prioridades de Entrega',
    description: 'Cambiar prioridad entre automática y manual (Urgente / Alta / Normal / Baja)',
    category: 'Producción'
  },
  {
    key: 'canUpdateStages',
    label: 'Actualizar Procesos en Planta',
    description: 'Registrar avance de estación, mermas, pliegos producidos y cronómetros',
    category: 'Planta'
  },
  {
    key: 'canManageMachines',
    label: 'Configurar Máquinas y Operarios',
    description: 'Editar catálogo de máquinas, estados de mantenimiento y operarios asignados',
    category: 'Planta'
  },
  {
    key: 'canViewPrices',
    label: 'Visualizar Precios y Montos Comerciales',
    description: 'Permitir acceso a precios unitarios, valores totales de facturación y métricas financieras (Gerencia)',
    category: 'Sistema'
  },
  {
    key: 'canManageUsers',
    label: 'Gestionar Usuarios y Niveles de Acceso',
    description: 'Crear usuarios, restablecer contraseñas y editar permisos diferenciados',
    category: 'Sistema'
  }
];
