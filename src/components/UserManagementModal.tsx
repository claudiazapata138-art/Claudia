import React, { useState, useEffect } from 'react';
import {
  X,
  Users,
  UserPlus,
  Shield,
  Wrench,
  Key,
  Check,
  Edit2,
  Trash2,
  Printer,
  Plus,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Search,
  Sparkles,
  Layers,
  Power,
  Cloud,
  Laptop,
  UploadCloud,
  UserCheck,
  UserX,
  Copy,
  Link2
} from 'lucide-react';
import { UserAccount, UserRole, ProcessStageId, MachineConfig, UserPermissions } from '../types';
import { PRINTING_STAGES } from '../data/initialData';
import { storageService } from '../services/storageService';
import { CloudTeamMember, CloudJoinRequest } from '../services/cloudSyncService';
import { ConfirmModal } from './ConfirmModal';
import {
  getUserPermissions,
  getDefaultPermissionsForUser,
  PERMISSION_LABELS,
  DEFAULT_ROLE_PERMISSIONS
} from '../utils/permissions';

interface UserManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: UserAccount[];
  currentUser?: UserAccount | null;
  onSaveUser: (user: UserAccount) => void;
  onUpdateUser?: (user: UserAccount) => void;
  onDeleteUser?: (userId: string) => { success: boolean; message: string };
  onRefreshUsers?: () => void;
  cloudIsAdmin?: boolean;
  teamMembers?: CloudTeamMember[];
  joinRequests?: CloudJoinRequest[];
  onApproveJoinRequest?: (req: CloudJoinRequest, accessLevel: 'admin' | 'member') => Promise<void>;
  onRejectJoinRequest?: (uid: string) => Promise<void>;
  onUpdateTeamMember?: (
    member: CloudTeamMember,
    updates: Partial<Pick<CloudTeamMember, 'accessLevel' | 'active'>>
  ) => Promise<void>;
  onRemoveTeamMember?: (uid: string) => Promise<void>;
  onSyncLocalMissingToCloud?: () => Promise<{ ordersUploaded: number; machinesUploaded: number; usersUploaded: number }>;
  initialTab?: 'users' | 'machines' | 'cloud';
}

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  isOpen,
  onClose,
  users,
  currentUser,
  onSaveUser,
  onUpdateUser,
  onDeleteUser,
  onRefreshUsers,
  cloudIsAdmin = false,
  teamMembers = [],
  joinRequests = [],
  onApproveJoinRequest,
  onRejectJoinRequest,
  onUpdateTeamMember,
  onRemoveTeamMember,
  onSyncLocalMissingToCloud,
  initialTab = 'users'
}) => {
  // Tabs: 'users' | 'machines' | 'cloud'
  const [activeTab, setActiveTab] = useState<'users' | 'machines' | 'cloud'>(initialTab);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    variant?: 'danger' | 'warning' | 'info';
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  // --- Users State ---
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [userSearchTerm, setUserSearchTerm] = useState('');

  // User form fields
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [stationSpecialty, setStationSpecialty] = useState<ProcessStageId | 'all'>('printing');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [userFeedback, setUserFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // --- Differentiated Permissions Modal State ---
  const [editingPermsUser, setEditingPermsUser] = useState<UserAccount | null>(null);
  const [tempPerms, setTempPerms] = useState<UserPermissions>(() => getDefaultPermissionsForUser());
  const [formPerms, setFormPerms] = useState<UserPermissions>(() => getDefaultPermissionsForUser());

  // --- Machines State ---
  const [machines, setMachines] = useState<MachineConfig[]>([]);
  const [selectedStageFilter, setSelectedStageFilter] = useState<ProcessStageId>('printing');
  const [isAddingMachine, setIsAddingMachine] = useState(false);
  const [editingMachine, setEditingMachine] = useState<MachineConfig | null>(null);

  // Machine form fields
  const [machineName, setMachineName] = useState('');
  const [machineStageId, setMachineStageId] = useState<ProcessStageId>('printing');
  const [machineStatus, setMachineStatus] = useState<'active' | 'maintenance' | 'offline'>('active');
  const [machineOperator, setMachineOperator] = useState('');

  // Sync active tab when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab === 'cloud' && !cloudIsAdmin ? 'users' : initialTab);
      setCopiedLink(false);
    }
  }, [isOpen, initialTab, cloudIsAdmin]);

  // Load machines whenever modal opens or tab changes
  useEffect(() => {
    if (isOpen) {
      setMachines(storageService.getMachines());
      setUserFeedback(null);
    }
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const actingUser: UserAccount = currentUser || users.find((u) => u.role === 'admin') || users[0];

  const handleOpenPermissionsModal = (user: UserAccount) => {
    setEditingPermsUser(user);
    setTempPerms({ ...getUserPermissions(user) });
    setUserFeedback(null);
  };

  const handleApplyPresetToTempPerms = (presetKey: string) => {
    const preset = DEFAULT_ROLE_PERMISSIONS[presetKey];
    if (preset) {
      setTempPerms({ ...preset });
    }
  };

  const handleSavePermissionsModal = () => {
    if (!editingPermsUser) return;
    storageService.updateUserPermissions(editingPermsUser.id, tempPerms, actingUser);
    if (onRefreshUsers) onRefreshUsers();
    setUserFeedback({
      type: 'success',
      message: `Niveles de acceso de ${editingPermsUser.fullName} guardados exitosamente.`
    });
    setEditingPermsUser(null);
  };

  // Helper to open edit user
  const handleStartEditUser = (user: UserAccount) => {
    setEditingUser(user);
    setUsername(user.username);
    setFullName(user.fullName);
    setRoleTitle(user.roleTitle || '');
    setRole(user.role);
    setStationSpecialty(user.stationSpecialty || (user.role === 'admin' ? 'all' : 'printing'));
    setPassword(user.passwordHash);
    setPin(user.pin || '');
    setFormPerms({ ...getUserPermissions(user) });
    setIsAddingUser(false);
    setUserFeedback(null);
  };

  const handleStartCreateUser = () => {
    setEditingUser(null);
    setUsername('');
    setFullName('');
    setRoleTitle('');
    setRole('operator');
    setStationSpecialty('printing');
    setPassword('');
    setPin('');
    setFormPerms({ ...getDefaultPermissionsForUser() });
    setIsAddingUser(true);
    setUserFeedback(null);
  };

  const handleSaveUserForm = (e: React.FormEvent) => {
    e.preventDefault();
    setUserFeedback(null);

    const cleanUser = username.trim().toLowerCase();
    const cleanName = fullName.trim();
    const cleanPass = password.trim();

    if (!cleanUser || !cleanName || !cleanPass) {
      setUserFeedback({ type: 'error', message: 'Nombre, usuario y contraseña son obligatorios.' });
      return;
    }

    if (editingUser) {
      // Check username collision with others
      const conflict = users.find((u) => u.id !== editingUser.id && u.username.toLowerCase() === cleanUser);
      if (conflict) {
        setUserFeedback({ type: 'error', message: `El alias "${cleanUser}" ya está en uso por otro usuario.` });
        return;
      }

      const updatedUser: UserAccount = {
        ...editingUser,
        username: cleanUser,
        fullName: cleanName,
        roleTitle: roleTitle.trim() || undefined,
        role,
        stationSpecialty: role === 'admin' ? 'all' : stationSpecialty,
        permissions: formPerms,
        passwordHash: cleanPass,
        pin: pin.trim() || undefined,
        avatarBg: role === 'admin' ? 'bg-indigo-600' : 'bg-cyan-600'
      };

      if (onUpdateUser) {
        onUpdateUser(updatedUser);
      } else {
        storageService.updateUser(updatedUser, actingUser);
        if (onRefreshUsers) onRefreshUsers();
      }

      setUserFeedback({ type: 'success', message: `Usuario ${cleanName} actualizado correctamente.` });
      setEditingUser(null);
    } else {
      // Check username collision
      const conflict = users.find((u) => u.username.toLowerCase() === cleanUser);
      if (conflict) {
        setUserFeedback({ type: 'error', message: `El alias "${cleanUser}" ya existe. Elige otro.` });
        return;
      }

      const newUser: UserAccount = {
        id: `u-${Date.now()}`,
        username: cleanUser,
        fullName: cleanName,
        roleTitle: roleTitle.trim() || undefined,
        role,
        stationSpecialty: role === 'admin' ? 'all' : stationSpecialty,
        permissions: formPerms,
        passwordHash: cleanPass,
        pin: pin.trim() || undefined,
        avatarBg: role === 'admin' ? 'bg-indigo-600' : 'bg-cyan-600'
      };

      onSaveUser(newUser);
      setUserFeedback({ type: 'success', message: `Usuario ${cleanName} creado correctamente.` });
      setIsAddingUser(false);
    }

    setUsername('');
    setFullName('');
    setRoleTitle('');
    setPassword('');
    setPin('');
  };

  const handleDeleteUser = (user: UserAccount) => {
    setConfirmAction({
      title: 'Eliminar usuario',
      message: `¿Eliminar al usuario ${user.fullName} (@${user.username})? Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar Usuario',
      variant: 'danger',
      onConfirm: () => {
        if (onDeleteUser) {
          const res = onDeleteUser(user.id);
          setUserFeedback({
            type: res.success ? 'success' : 'error',
            message: res.message
          });
        } else {
          const res = storageService.deleteUser(user.id, actingUser);
          setUserFeedback({
            type: res.success ? 'success' : 'error',
            message: res.message
          });
          if (res.success && onRefreshUsers) onRefreshUsers();
        }
      }
    });
  };

  // --- Machine Handlers ---
  const handleSaveMachineForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!machineName.trim()) return;

    if (editingMachine) {
      const updated = storageService.updateMachine(
        editingMachine.id,
        {
          name: machineName.trim(),
          stageId: machineStageId,
          status: machineStatus,
          defaultOperator: machineOperator.trim() || undefined
        },
        actingUser
      );
      if (updated) {
        setMachines(storageService.getMachines());
        setEditingMachine(null);
      }
    } else {
      storageService.addMachine(
        {
          name: machineName.trim(),
          stageId: machineStageId,
          status: machineStatus,
          defaultOperator: machineOperator.trim() || undefined
        },
        actingUser
      );
      setMachines(storageService.getMachines());
      setIsAddingMachine(false);
    }

    setMachineName('');
    setMachineOperator('');
    setMachineStatus('active');
  };

  const handleStartEditMachine = (mach: MachineConfig) => {
    setEditingMachine(mach);
    setMachineName(mach.name);
    setMachineStageId(mach.stageId);
    setMachineOperator(mach.defaultOperator || '');
    setMachineStatus(mach.status || 'active');
    setIsAddingMachine(false);
  };

  const handleDeleteMachine = (mach: MachineConfig) => {
    setConfirmAction({
      title: 'Eliminar máquina',
      message: `¿Eliminar la máquina "${mach.name}" del catálogo de la estación?`,
      confirmLabel: 'Eliminar Máquina',
      variant: 'danger',
      onConfirm: () => {
        storageService.deleteMachine(mach.id, actingUser);
        setMachines(storageService.getMachines());
      }
    });
  };

  const handleResetMachines = () => {
    setConfirmAction({
      title: 'Restablecer catálogo de máquinas',
      message: '¿Restablecer el catálogo de máquinas a los valores de fábrica de la imprenta?',
      confirmLabel: 'Restablecer',
      variant: 'warning',
      onConfirm: () => {
        const defaults = storageService.resetMachinesToDefaults(actingUser);
        setMachines(defaults);
      }
    });
  };

  // Filtered users
  const filteredUsers = users.filter((u) => {
    if (!userSearchTerm) return true;
    const term = userSearchTerm.toLowerCase();
    return (
      u.fullName.toLowerCase().includes(term) ||
      u.username.toLowerCase().includes(term) ||
      u.role.toLowerCase().includes(term)
    );
  });

  // Filtered machines for selected stage
  const stageMachines = machines.filter((m) => m.stageId === selectedStageFilter);
  const selectedStageDef = PRINTING_STAGES.find((s) => s.id === selectedStageFilter);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header with Dual Tabs */}
        <div className="px-6 py-4 bg-slate-950/95 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center text-white shadow-md">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center space-x-2">
                <span>Configuración: Usuarios y Máquinas</span>
              </h3>
              <p className="text-xs text-slate-400">
                Administración de cuentas de acceso y catálogo de máquinas por estación
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Tab switchers */}
            <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('users');
                  setEditingUser(null);
                  setIsAddingUser(false);
                }}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === 'users'
                    ? 'bg-cyan-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Usuarios ({users.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('machines');
                  setEditingMachine(null);
                  setIsAddingMachine(false);
                }}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === 'machines'
                    ? 'bg-cyan-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Máquinas ({machines.length})</span>
              </button>

              {cloudIsAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('cloud');
                    setEditingUser(null);
                    setIsAddingUser(false);
                    setEditingMachine(null);
                    setIsAddingMachine(false);
                  }}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    activeTab === 'cloud'
                      ? 'bg-cyan-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Equipos ({teamMembers.length})</span>
                  {joinRequests.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                      {joinRequests.length}
                    </span>
                  )}
                </button>
              )}
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Global Feedback Alert */}
        {userFeedback && (
          <div
            className={`px-6 py-2.5 text-xs font-medium flex items-center space-x-2 ${
              userFeedback.type === 'success'
                ? 'bg-emerald-950/80 text-emerald-300 border-b border-emerald-800'
                : 'bg-rose-950/80 text-rose-300 border-b border-rose-800'
            }`}
          >
            {userFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{userFeedback.message}</span>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* ========================================================= */}
          {/* TAB 1: USUARIOS & OPERARIOS                              */}
          {/* ========================================================= */}
          {activeTab === 'users' && (
            <div>
              {!isAddingUser && !editingUser ? (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-500" />
                      <input
                        type="text"
                        value={userSearchTerm}
                        onChange={(e) => setUserSearchTerm(e.target.value)}
                        placeholder="Buscar por nombre, usuario o rol..."
                        className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                      />
                    </div>

                    <button
                      onClick={handleStartCreateUser}
                      className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors shadow-sm shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Nuevo Usuario</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {filteredUsers.map((u) => {
                      const isAdmin = u.role === 'admin';
                      const specialtyDef = PRINTING_STAGES.find((s) => s.id === u.stationSpecialty);
                      const uPerms = getUserPermissions(u);

                      return (
                        <div
                          key={u.id}
                          className="p-3.5 bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-start sm:items-center space-x-3 flex-1 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-white shadow shrink-0 mt-0.5 sm:mt-0 ${
                                isAdmin ? 'bg-indigo-600' : 'bg-cyan-600'
                              }`}
                            >
                              {isAdmin ? <Shield className="w-4 h-4" /> : <Wrench className="w-4 h-4" />}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-white text-sm flex items-center space-x-2 flex-wrap gap-y-1">
                                <span>{u.fullName}</span>
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                                    u.roleTitle === 'Adm. Producción'
                                      ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                      : u.roleTitle === 'Jefe de Planta'
                                      ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                      : u.roleTitle === 'Ventas'
                                      ? 'bg-cyan-950 text-cyan-300 border border-cyan-800'
                                      : u.roleTitle === 'Gerente'
                                      ? 'bg-indigo-950 text-indigo-300 border border-indigo-800'
                                      : isAdmin
                                      ? 'bg-indigo-950 text-indigo-300 border border-indigo-800'
                                      : 'bg-cyan-950 text-cyan-300 border border-cyan-800'
                                  }`}
                                >
                                  {u.roleTitle || (isAdmin ? 'ADMINISTRADOR' : 'OPERARIO')}
                                </span>
                              </div>

                              <div className="text-xs text-slate-400 font-mono flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                                <span>
                                  usuario: <strong className="text-slate-200">{u.username}</strong>
                                </span>
                                <span>
                                  clave: <strong className="text-slate-200">{u.passwordHash}</strong>
                                </span>
                                {u.pin && (
                                  <span>
                                    PIN: <strong className="text-cyan-400">{u.pin}</strong>
                                  </span>
                                )}
                                {!isAdmin && (
                                  <span className="text-slate-400">
                                    Estación:{' '}
                                    <strong className="text-amber-300">
                                      {specialtyDef?.name || 'Todas las estaciones'}
                                    </strong>
                                  </span>
                                )}
                              </div>

                              {/* Badges de Niveles de Acceso Diferenciados */}
                              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                                  Accesos:
                                </span>
                                {uPerms.canEditOrders && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950/70 border border-blue-800/80 text-blue-300 font-semibold" title="Puede editar datos de las OPs">
                                    Editar OP
                                  </span>
                                )}
                                {uPerms.canCreateOrders && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/80 text-emerald-300 font-semibold" title="Puede crear OPs o cargar Excel">
                                    Crear/Excel
                                  </span>
                                )}
                                {uPerms.canDeleteOrders && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950/70 border border-rose-800/80 text-rose-300 font-semibold" title="Puede eliminar órdenes">
                                    Eliminar
                                  </span>
                                )}
                                {uPerms.canChangePriority && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-800/80 text-amber-300 font-semibold" title="Puede cambiar prioridades">
                                    Prioridad
                                  </span>
                                )}
                                {uPerms.canUpdateStages && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-800/80 text-cyan-300 font-semibold" title="Puede registrar avance y mermas en planta">
                                    {uPerms.allowedStages === 'all' || !uPerms.allowedStages
                                      ? 'Planta (Todas)'
                                      : `Planta (${Array.isArray(uPerms.allowedStages) ? uPerms.allowedStages.length : 1} est.)`}
                                  </span>
                                )}
                                {uPerms.canManageMachines && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 font-medium">
                                    Máquinas
                                  </span>
                                )}
                                {uPerms.canViewPrices && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-600/80 text-emerald-300 font-semibold" title="Visualización de Precios y Montos Comerciales">
                                    💰 Precios
                                  </span>
                                )}
                                {uPerms.canManageUsers && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-950/70 border border-indigo-800/80 text-indigo-300 font-medium">
                                    Admin Usuarios
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1.5 self-end lg:self-center shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenPermissionsModal(u)}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/70 text-indigo-300 text-xs font-semibold flex items-center space-x-1 transition-colors shadow-sm"
                              title="Editar niveles de acceso y permisos de este usuario"
                            >
                              <Key className="w-3.5 h-3.5 text-indigo-400" />
                              <span>Niveles de Acceso</span>
                            </button>
                            <button
                              onClick={() => handleStartEditUser(u)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center space-x-1 transition-colors"
                              title="Editar nombre, clave o rol de este usuario"
                            >
                              <Edit2 className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Editar</span>
                            </button>
                            <button
                              onClick={() => handleDeleteUser(u)}
                              className="p-1.5 rounded-lg bg-slate-800/60 hover:bg-rose-950 text-slate-400 hover:text-rose-400 border border-transparent hover:border-rose-800 transition-colors"
                              title="Eliminar usuario del sistema"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* FORM ADD / EDIT USER */
                <form onSubmit={handleSaveUserForm} className="space-y-4 bg-slate-950/80 p-5 rounded-2xl border border-slate-800">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <h4 className="text-sm font-bold uppercase tracking-wider text-white flex items-center space-x-2">
                      <Sparkles className="w-4 h-4 text-cyan-400" />
                      <span>{editingUser ? `Editar Usuario: ${editingUser.fullName}` : 'Crear Nuevo Usuario'}</span>
                    </h4>
                    <span className="text-xs text-slate-400">
                      {editingUser ? 'Modifica credenciales y accesos' : 'Ingresa los datos del nuevo operador'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Nombre Completo y Cargo *
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ej. Juan Pérez (Operador de Guillotina)"
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Usuario / Alias de Inicio *
                      </label>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Ej. jperez, operario_offset"
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Cargo / Título de Rol *
                      </label>
                      <input
                        type="text"
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        placeholder="Ej. Adm. Producción, Jefe de Planta, Ventas, Gerente"
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Nivel de Acceso en Sistema *
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      >
                        <option value="admin">Administrador / Gerencia / Jefatura (Control Total)</option>
                        <option value="operator">Operario de Planta (Acabados / Impresión)</option>
                      </select>
                    </div>

                    {role === 'operator' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                          Estación de Especialidad
                        </label>
                        <select
                          value={stationSpecialty}
                          onChange={(e) => setStationSpecialty(e.target.value as any)}
                          className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        >
                          <option value="all">Todas las estaciones</option>
                          {PRINTING_STAGES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Contraseña de Acceso *
                      </label>
                      <input
                        type="text"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Contraseña"
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        PIN Numérico Rápido (Opcional)
                      </label>
                      <input
                        type="text"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder="Ej. 1234 (para inicio rápido)"
                        maxLength={6}
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500 font-mono"
                      />
                    </div>
                  </div>

                  {/* Configuración de Niveles de Acceso Diferenciados en el Formulario */}
                  <div className="pt-3 border-t border-slate-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
                          <Key className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Niveles de Acceso y Permisos de Edición</span>
                        </span>
                        <span className="text-[11px] text-slate-400 block">
                          Selecciona una plantilla por rol o personaliza los permisos casilla por casilla:
                        </span>
                      </div>
                      {/* Presets */}
                      <div className="flex flex-wrap gap-1.5">
                        {Object.keys(DEFAULT_ROLE_PERMISSIONS).map((presetName) => (
                          <button
                            key={presetName}
                            type="button"
                            onClick={() => {
                              const p = DEFAULT_ROLE_PERMISSIONS[presetName];
                              if (p) setFormPerms({ ...p });
                            }}
                            className="px-2 py-1 bg-slate-900 border border-slate-700/80 hover:border-cyan-500 hover:text-cyan-300 text-[10px] text-slate-300 font-medium rounded-lg transition-colors"
                          >
                            {presetName}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
                      {PERMISSION_LABELS.map((item) => {
                        const isChecked = Boolean(formPerms[item.key]);
                        return (
                          <label
                            key={item.key}
                            className={`p-2 rounded-lg border flex items-start space-x-2.5 cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-slate-950/90 border-cyan-500/60'
                                : 'bg-slate-950/30 border-slate-800/80 opacity-70'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) =>
                                setFormPerms((prev) => ({
                                  ...prev,
                                  [item.key]: e.target.checked
                                }))
                              }
                              className="mt-0.5 rounded border-slate-700 text-cyan-500 focus:ring-cyan-500 bg-slate-900 w-3.5 h-3.5 cursor-pointer"
                            />
                            <div className="min-w-0 flex-1">
                              <span className={`text-[11px] font-bold block ${isChecked ? 'text-white' : 'text-slate-400'}`}>
                                {item.label}
                              </span>
                              <span className="text-[10px] text-slate-500 leading-tight block">
                                {item.description}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingUser(false);
                        setEditingUser(null);
                      }}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium transition-colors"
                    >
                      Cancelar
                    </button>

                    <button
                      type="submit"
                      className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-md shadow-cyan-900/40"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{editingUser ? 'Guardar Cambios' : 'Crear Usuario'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB 2: MÁQUINAS POR ESTACIÓN DE TRABAJO                   */}
          {/* ========================================================= */}
          {activeTab === 'machines' && (
            <div className="space-y-5">
              {/* Station selector pills */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Selecciona la Estación para Ver y Modificar sus Máquinas
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRINTING_STAGES.map((st) => {
                    const isSelected = selectedStageFilter === st.id;
                    const count = machines.filter((m) => m.stageId === st.id).length;

                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setSelectedStageFilter(st.id);
                          setEditingMachine(null);
                          setIsAddingMachine(false);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                          isSelected
                            ? 'bg-cyan-950/70 border-cyan-500 shadow-sm'
                            : 'bg-slate-950/60 border-slate-800 hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full mb-1">
                          <span className={`text-xs font-bold ${isSelected ? 'text-cyan-300' : 'text-slate-200'}`}>
                            {st.name}
                          </span>
                          <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">
                            {count}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 truncate w-full">
                          {st.shortName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Machine Form (Add or Edit) */}
              {(isAddingMachine || editingMachine) && (
                <form onSubmit={handleSaveMachineForm} className="bg-slate-950/80 p-5 rounded-2xl border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <h4 className="text-sm font-bold uppercase tracking-wider text-white flex items-center space-x-2">
                      <Wrench className="w-4 h-4 text-cyan-400" />
                      <span>
                        {editingMachine ? `Editar Máquina: ${editingMachine.name}` : `Nueva Máquina para ${selectedStageDef?.name}`}
                      </span>
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Nombre / Modelo de la Máquina *
                      </label>
                      <input
                        type="text"
                        required
                        value={machineName}
                        onChange={(e) => setMachineName(e.target.value)}
                        placeholder="Ej. Heidelberg SM 52, Guillotina Polar 115"
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                        Estación de Trabajo Asignada *
                      </label>
                      <select
                        value={machineStageId}
                        onChange={(e) => setMachineStageId(e.target.value as ProcessStageId)}
                        className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      >
                        {PRINTING_STAGES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                      Operario Asignado / Responsable de Máquina
                    </label>
                    <input
                      type="text"
                      value={machineOperator}
                      onChange={(e) => setMachineOperator(e.target.value)}
                      placeholder="Ej. Hector, Serapio, Marcelo, etc."
                      className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                      Estado Operativo de la Máquina
                    </label>
                    <div className="flex items-center space-x-4">
                      <label className="flex items-center space-x-1.5 cursor-pointer text-xs">
                        <input
                          type="radio"
                          name="m_status"
                          value="active"
                          checked={machineStatus === 'active'}
                          onChange={() => setMachineStatus('active')}
                          className="text-emerald-500"
                        />
                        <span className="text-emerald-300 font-semibold">Operativa / Activa</span>
                      </label>
                      <label className="flex items-center space-x-1.5 cursor-pointer text-xs">
                        <input
                          type="radio"
                          name="m_status"
                          value="maintenance"
                          checked={machineStatus === 'maintenance'}
                          onChange={() => setMachineStatus('maintenance')}
                          className="text-amber-500"
                        />
                        <span className="text-amber-300 font-semibold">En Mantenimiento</span>
                      </label>
                      <label className="flex items-center space-x-1.5 cursor-pointer text-xs">
                        <input
                          type="radio"
                          name="m_status"
                          value="offline"
                          checked={machineStatus === 'offline'}
                          onChange={() => setMachineStatus('offline')}
                          className="text-rose-500"
                        />
                        <span className="text-rose-300 font-semibold">Fuera de Servicio</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingMachine(false);
                        setEditingMachine(null);
                      }}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium transition-colors"
                    >
                      Cancelar
                    </button>

                    <button
                      type="submit"
                      className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-md shadow-cyan-900/40"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{editingMachine ? 'Guardar Cambios' : 'Registrar Máquina'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Machine list toolbar */}
              <div className="flex items-center justify-between pt-1">
                <div className="text-xs text-slate-400">
                  Máquinas de <strong>{selectedStageDef?.name}</strong> ({stageMachines.length})
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => {
                      setEditingMachine(null);
                      setMachineName('');
                      setMachineOperator('');
                      setMachineStageId(selectedStageFilter);
                      setMachineStatus('active');
                      setIsAddingMachine(true);
                    }}
                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar Máquina</span>
                  </button>

                  <button
                    onClick={handleResetMachines}
                    className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium flex items-center space-x-1 transition-colors"
                    title="Restablecer catálogo inicial de fábrica"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                    <span className="hidden sm:inline">Restablecer</span>
                  </button>
                </div>
              </div>

              {/* Machine Cards */}
              <div className="space-y-2">
                {stageMachines.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800 text-xs">
                    No hay máquinas configuradas para esta estación. Agrega una con el botón superior.
                  </div>
                ) : (
                  stageMachines.map((mach, idx) => {
                    const isMaint = mach.status === 'maintenance';
                    const isOff = mach.status === 'offline';

                    return (
                      <div
                        key={mach.id}
                        className="p-3.5 bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl flex items-center justify-between gap-3 text-xs transition-colors"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 rounded-lg bg-cyan-950/80 border border-cyan-800/80 flex items-center justify-center text-cyan-400 font-mono font-bold shrink-0">
                            #{idx + 1}
                          </div>
                          <div>
                            <div className="font-bold text-white text-sm flex items-center space-x-2">
                              <span>{mach.name}</span>
                              {mach.defaultOperator && (
                                <span className="text-[10px] font-semibold text-cyan-300 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800">
                                  Operario: {mach.defaultOperator}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                              <span
                                className={`inline-flex items-center px-2 py-0.2 rounded-full text-[10px] font-semibold ${
                                  isMaint
                                    ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                    : isOff
                                    ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                    : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                }`}
                              >
                                {isMaint ? 'En Mantenimiento' : isOff ? 'Fuera de Servicio' : 'Operativa'}
                              </span>
                              <span>·</span>
                              <span>Estación: {selectedStageDef?.name}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center space-x-1.5 shrink-0">
                          <button
                            onClick={() => handleStartEditMachine(mach)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center space-x-1 transition-colors"
                            title="Modificar nombre o estado de la máquina"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Editar</span>
                          </button>
                          <button
                            onClick={() => handleDeleteMachine(mach)}
                            className="p-1.5 rounded-lg bg-slate-800/60 hover:bg-rose-950 text-slate-400 hover:text-rose-400 border border-transparent hover:border-rose-800 transition-colors"
                            title="Eliminar máquina del catálogo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB 3: EQUIPOS COMPARTIDOS EN LA NUBE                     */}
          {/* ========================================================= */}
          {activeTab === 'cloud' && cloudIsAdmin && (
            <div className="space-y-5">
              {/* Step-by-step guide to link devices & users in real time */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-cyan-950/50 to-slate-950 border border-cyan-800/60 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <Link2 className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="text-xs font-bold text-white">
                      Cómo vincular otros usuarios y PCs en tiempo real
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';
                      if (!shareUrl) return;
                      try {
                        await navigator.clipboard.writeText(shareUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2500);
                      } catch {
                        setUserFeedback({
                          type: 'success',
                          message: `Enlace del taller: ${shareUrl}`
                        });
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center space-x-1.5 self-start sm:self-auto transition-colors"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? '¡Enlace copiado!' : 'Copiar Enlace del Taller'}</span>
                  </button>
                </div>

                <ol className="text-[11px] text-slate-300 space-y-1.5 list-decimal pl-4 leading-relaxed">
                  <li>
                    Abre el enlace compartido de la aplicación en la otra computadora o teléfono del operario/jefe.
                  </li>
                  <li>
                    El usuario presiona <strong className="text-white">“Conectar con Google”</strong> con su cuenta Gmail y luego pulsa <strong className="text-white">“Solicitar Acceso para este Equipo”</strong>.
                  </li>
                  <li>
                    Su solicitud aparecerá abajo al instante: presiona <strong className="text-emerald-300">“Aprobar Operativo”</strong> (planta/acabados) o <strong className="text-indigo-300">“Aprobar Admin”</strong>. Desde ese momento verá y enviará cambios en tiempo real.
                  </li>
                </ol>
              </div>

              {/* Local-to-cloud sync utility */}
              {onSyncLocalMissingToCloud && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white flex items-center space-x-1.5">
                      <UploadCloud className="w-4 h-4 text-cyan-400" />
                      <span>Sincronización Manual de Respaldo Local</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Si este equipo tenía órdenes guardadas antes de conectarse a Google, puedes subir las faltantes sin sobrescribir las existentes.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={async () => {
                      setCloudBusy(true);
                      try {
                        const res = await onSyncLocalMissingToCloud();
                        setUserFeedback({
                          type: 'success',
                          message:
                            res.ordersUploaded + res.machinesUploaded + res.usersUploaded > 0
                              ? `Subidos a la nube: ${res.ordersUploaded} órdenes, ${res.machinesUploaded} máquinas, ${res.usersUploaded} usuarios.`
                              : 'Todos los datos locales ya estaban sincronizados en la nube.'
                        });
                      } catch (err) {
                        setUserFeedback({
                          type: 'error',
                          message: err instanceof Error ? err.message : 'Error al sincronizar datos locales.'
                        });
                      } finally {
                        setCloudBusy(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center space-x-1.5 shrink-0 transition-colors"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{cloudBusy ? 'Subiendo...' : 'Subir Faltantes'}</span>
                  </button>
                </div>
              )}

              {/* Pending Join Requests */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center space-x-2">
                    <Laptop className="w-4 h-4" />
                    <span>Solicitudes Pendientes de Nuevos Equipos ({joinRequests.length})</span>
                  </h4>
                </div>

                {joinRequests.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800">
                    No hay solicitudes pendientes. Cuando otro equipo inicie sesión con su propia cuenta Google y solicite acceso, aparecerá aquí.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {joinRequests.map((req) => (
                      <div
                        key={req.uid}
                        className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {req.displayName || req.email}
                          </div>
                          <div className="text-[11px] font-mono text-cyan-300 truncate">
                            {req.email}
                          </div>
                          {req.note && (
                            <div className="text-[11px] text-amber-200 mt-1">
                              Estación / Nota: <strong>{req.note}</strong>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={cloudBusy}
                            onClick={async () => {
                              if (!onApproveJoinRequest) return;
                              setCloudBusy(true);
                              try {
                                await onApproveJoinRequest(req, 'member');
                                setUserFeedback({
                                  type: 'success',
                                  message: `Equipo ${req.email} autorizado como Operativo.`
                                });
                              } finally {
                                setCloudBusy(false);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center space-x-1 transition-colors"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Aprobar Operativo</span>
                          </button>

                          <button
                            type="button"
                            disabled={cloudBusy}
                            onClick={async () => {
                              if (!onApproveJoinRequest) return;
                              setCloudBusy(true);
                              try {
                                await onApproveJoinRequest(req, 'admin');
                                setUserFeedback({
                                  type: 'success',
                                  message: `Equipo ${req.email} autorizado como Administrador.`
                                });
                              } finally {
                                setCloudBusy(false);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center space-x-1 transition-colors"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            <span>Aprobar Admin</span>
                          </button>

                          <button
                            type="button"
                            disabled={cloudBusy}
                            onClick={async () => {
                              if (!onRejectJoinRequest) return;
                              setCloudBusy(true);
                              try {
                                await onRejectJoinRequest(req.uid);
                                setUserFeedback({
                                  type: 'success',
                                  message: `Solicitud de ${req.email} rechazada.`
                                });
                              } finally {
                                setCloudBusy(false);
                              }
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 transition-colors"
                            title="Rechazar solicitud"
                          >
                            <UserX className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Approved Team Members */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center space-x-2">
                  <Users className="w-4 h-4" />
                  <span>Cuentas Google Autorizadas ({teamMembers.length})</span>
                </h4>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] text-slate-300 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-white">ClaudiaZapata138@gmail.com</span>
                    <span className="text-slate-400 ml-2">(Administradora Principal Permanente)</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-indigo-950 border border-indigo-800 text-indigo-300 text-[10px] font-bold uppercase">
                    Admin Principal
                  </span>
                </div>

                {teamMembers.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800">
                    Aún no hay cuentas adicionales agregadas. También pueden conectar otros equipos iniciando sesión directamente con ClaudiaZapata138@gmail.com.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {teamMembers.map((member) => (
                      <div
                        key={member.uid}
                        className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs font-bold text-white truncate">
                              {member.displayName || member.email}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                member.active
                                  ? member.accessLevel === 'admin'
                                    ? 'bg-indigo-950 text-indigo-300 border border-indigo-800'
                                    : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                  : 'bg-slate-800 text-slate-400 border border-slate-700'
                              }`}
                            >
                              {!member.active
                                ? 'Suspendido'
                                : member.accessLevel === 'admin'
                                ? 'Admin'
                                : 'Operativo'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                            {member.email}
                          </div>
                        </div>

                        <div className="flex items-center space-x-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={cloudBusy}
                            onClick={async () => {
                              if (!onUpdateTeamMember) return;
                              setCloudBusy(true);
                              try {
                                await onUpdateTeamMember(member, {
                                  accessLevel: member.accessLevel === 'admin' ? 'member' : 'admin'
                                });
                              } finally {
                                setCloudBusy(false);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
                          >
                            {member.accessLevel === 'admin' ? 'Hacer Operativo' : 'Hacer Admin'}
                          </button>

                          <button
                            type="button"
                            disabled={cloudBusy}
                            onClick={async () => {
                              if (!onUpdateTeamMember) return;
                              setCloudBusy(true);
                              try {
                                await onUpdateTeamMember(member, { active: !member.active });
                              } finally {
                                setCloudBusy(false);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
                          >
                            {member.active ? 'Pausar' : 'Activar'}
                          </button>

                          <button
                            type="button"
                            disabled={cloudBusy}
                            onClick={() => {
                              if (!onRemoveTeamMember) return;
                              setConfirmAction({
                                title: 'Revocar acceso en la nube',
                                message: `¿Revocar el acceso en tiempo real para ${member.email}? Ese equipo dejará de recibir actualizaciones del taller.`,
                                confirmLabel: 'Revocar Acceso',
                                variant: 'danger',
                                onConfirm: async () => {
                                  setCloudBusy(true);
                                  try {
                                    await onRemoveTeamMember(member.uid);
                                  } finally {
                                    setCloudBusy(false);
                                  }
                                }
                              });
                            }}
                            className="p-1.5 rounded-lg bg-slate-800/60 hover:bg-rose-950 text-slate-400 hover:text-rose-400 transition-colors"
                            title="Revocar acceso"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL OVERLAY: EDITAR NIVELES DE ACCESO DIFERENCIADOS     */}
      {/* ========================================================= */}
      {editingPermsUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="px-6 py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600/30 border border-indigo-500/50 flex items-center justify-center text-indigo-400 shrink-0">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white flex items-center space-x-2">
                    <span>Niveles de Acceso Diferenciados</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800 font-mono">
                      @{editingPermsUser.username}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Configurar permisos de edición y control para <strong>{editingPermsUser.fullName}</strong> ({editingPermsUser.roleTitle || editingPermsUser.role})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingPermsUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5">
              {/* Presets */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Cargar Plantilla Rápida por Rol:
                </label>
                <div className="flex flex-wrap gap-2">
                  {Object.keys(DEFAULT_ROLE_PERMISSIONS).map((presetName) => (
                    <button
                      key={presetName}
                      type="button"
                      onClick={() => handleApplyPresetToTempPerms(presetName)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500 hover:text-cyan-300 text-xs text-slate-300 font-semibold transition-colors flex items-center space-x-1"
                    >
                      <Sparkles className="w-3 h-3 text-cyan-400" />
                      <span>{presetName}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Grouped Permission Toggles */}
              <div className="space-y-4">
                {(['Producción', 'Planta', 'Sistema'] as const).map((category) => {
                  const permsInCategory = PERMISSION_LABELS.filter((p) => p.category === category);
                  return (
                    <div key={category} className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center space-x-1.5">
                        <span className="w-2 h-2 rounded-full bg-cyan-400" />
                        <span>Módulo de {category}</span>
                      </h4>
                      <div className="grid grid-cols-1 gap-2">
                        {permsInCategory.map((item) => {
                          const isChecked = Boolean(tempPerms[item.key]);
                          return (
                            <label
                              key={item.key}
                              className={`p-3 rounded-xl border flex items-start space-x-3 cursor-pointer transition-all ${
                                isChecked
                                  ? 'bg-slate-950 border-cyan-500/60 shadow-sm'
                                  : 'bg-slate-950/40 border-slate-800/80 hover:border-slate-700 opacity-75'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) =>
                                  setTempPerms((prev) => ({
                                    ...prev,
                                    [item.key]: e.target.checked
                                  }))
                                }
                                className="mt-0.5 rounded border-slate-700 text-cyan-500 focus:ring-cyan-500 bg-slate-900 w-4 h-4 cursor-pointer"
                              />
                              <div className="flex-1">
                                <span className={`text-xs font-bold block ${isChecked ? 'text-white' : 'text-slate-400'}`}>
                                  {item.label}
                                </span>
                                <span className="text-[11px] text-slate-500 leading-tight block mt-0.5">
                                  {item.description}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* Scope of allowed stages */}
                {tempPerms.canUpdateStages && (
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
                    <label className="block text-xs font-bold uppercase tracking-wider text-amber-300">
                      Alcance de Estaciones para este Usuario:
                    </label>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
                      <label className="flex items-center space-x-2 cursor-pointer text-slate-200">
                        <input
                          type="radio"
                          name="stationScope"
                          checked={tempPerms.allowedStages === 'all'}
                          onChange={() => setTempPerms((prev) => ({ ...prev, allowedStages: 'all' }))}
                          className="text-cyan-500 focus:ring-cyan-500 bg-slate-900"
                        />
                        <span className="font-semibold">Todas las estaciones del taller (Supervisor / Jefatura)</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer text-slate-200">
                        <input
                          type="radio"
                          name="stationScope"
                          checked={tempPerms.allowedStages !== 'all'}
                          onChange={() =>
                            setTempPerms((prev) => ({
                              ...prev,
                              allowedStages: Array.isArray(prev.allowedStages) && prev.allowedStages.length > 0 ? prev.allowedStages : ['printing']
                            }))
                          }
                          className="text-cyan-500 focus:ring-cyan-500 bg-slate-900"
                        />
                        <span className="font-semibold">Estaciones específicas asignadas (Operario)</span>
                      </label>
                    </div>

                    {tempPerms.allowedStages !== 'all' && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                        {PRINTING_STAGES.map((st) => {
                          const currentAllowed = Array.isArray(tempPerms.allowedStages) ? tempPerms.allowedStages : [];
                          const isAllowed = currentAllowed.includes(st.id);
                          return (
                            <label
                              key={st.id}
                              className={`p-2 rounded-lg border text-xs flex items-center space-x-2 cursor-pointer transition-colors ${
                                isAllowed
                                  ? 'bg-amber-950/40 border-amber-600/80 text-amber-200'
                                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isAllowed}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setTempPerms((prev) => ({
                                      ...prev,
                                      allowedStages: [...currentAllowed, st.id]
                                    }));
                                  } else {
                                    setTempPerms((prev) => ({
                                      ...prev,
                                      allowedStages: currentAllowed.filter((sid) => sid !== st.id)
                                    }));
                                  }
                                }}
                                className="rounded border-slate-700 text-amber-500 focus:ring-amber-500 bg-slate-950"
                              />
                              <span className="font-medium text-[11px] truncate">{st.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Los cambios se aplican de forma inmediata al guardar
              </span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setEditingPermsUser(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSavePermissionsModal}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all shadow-md shadow-indigo-950"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Guardar Niveles de Acceso</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Confirmar'}
        variant={confirmAction?.variant || 'danger'}
        onConfirm={() => {
          const fn = confirmAction?.onConfirm;
          setConfirmAction(null);
          if (fn) void fn();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
