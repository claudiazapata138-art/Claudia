import React from 'react';
import {
  Printer,
  ListOrdered,
  Kanban,
  Wrench,
  FileSpreadsheet,
  Plus,
  LogOut,
  Radio,
  UserCheck,
  ShieldAlert,
  Users,
  DollarSign,
  Building2,
  Cloud,
  Link2
} from 'lucide-react';
import { UserAccount } from '../types';
import { getUserPermissions, canAccessPriceList, canAccessClientOrders, canAccessOrderList } from '../utils/permissions';

interface NavbarProps {
  currentUser: UserAccount | null;
  currentTab: 'list' | 'clients' | 'kanban' | 'operator' | 'prices';
  onSelectTab: (tab: 'list' | 'clients' | 'kanban' | 'operator' | 'prices') => void;
  onOpenImportModal: () => void;
  onOpenNewOrderModal: () => void;
  onOpenUserModal: () => void;
  onOpenCloudTeamModal?: () => void;
  onOpenLoginModal: () => void;
  onLogout: () => void;
  lastSyncTime: Date;
  cloudEmail?: string | null;
  cloudIsAdmin?: boolean;
  pendingJoinRequestsCount?: number;
  onSignOutGoogle?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  currentTab,
  onSelectTab,
  onOpenImportModal,
  onOpenNewOrderModal,
  onOpenUserModal,
  onOpenCloudTeamModal,
  onOpenLoginModal,
  onLogout,
  lastSyncTime,
  cloudEmail,
  cloudIsAdmin = false,
  pendingJoinRequestsCount = 0,
  onSignOutGoogle
}) => {
  const isAdmin = currentUser?.role === 'admin';
  const perms = getUserPermissions(currentUser);

  return (
    <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 text-slate-100 shadow-md">
      <div className="max-w-[1920px] mx-auto px-2.5 sm:px-5 lg:px-6">
        <div className="flex items-center justify-between gap-2 h-14 sm:h-16">
          {/* Brand */}
          <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-900/30 shrink-0">
              <Printer className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5 sm:space-x-2">
                <span className="font-extrabold text-sm sm:text-lg tracking-tight bg-gradient-to-r from-cyan-400 via-indigo-300 to-white bg-clip-text text-transparent truncate">
                  RF IMPRESIONES
                </span>
                <span className="hidden sm:inline-block text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/60 shrink-0">
                  Planta
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Control de producción
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          {currentUser && (
            <nav className="hidden md:flex items-center space-x-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800/80">
              {canAccessOrderList(currentUser) && (
                <button
                  onClick={() => onSelectTab('list')}
                  className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    currentTab === 'list'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                  }`}
                >
                  <ListOrdered className="w-4 h-4" />
                  <span>Lista de Órdenes</span>
                </button>
              )}

              {canAccessClientOrders(currentUser) && (
                <button
                  onClick={() => onSelectTab('clients')}
                  className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    currentTab === 'clients'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                  }`}
                >
                  <Building2 className="w-4 h-4" />
                  <span>Órdenes por Cliente</span>
                </button>
              )}

              {perms.canUpdateStages && (
                <button
                  onClick={() => onSelectTab('kanban')}
                  className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    currentTab === 'kanban'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                  }`}
                >
                  <Kanban className="w-4 h-4" />
                  <span>Tablero Planta</span>
                </button>
              )}

              {perms.canUpdateStages && (
                <button
                  onClick={() => onSelectTab('operator')}
                  className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    currentTab === 'operator'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                  }`}
                >
                  <Wrench className="w-4 h-4" />
                  <span>Acabados</span>
                </button>
              )}

              {canAccessPriceList(currentUser) && (
                <button
                  onClick={() => onSelectTab('prices')}
                  className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    currentTab === 'prices'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                  }`}
                >
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                  <span>Total</span>
                </button>
              )}
            </nav>
          )}

          {/* Right Actions */}
          <div className="flex items-center space-x-1.5 sm:space-x-2.5 shrink-0">
            {/* Cloud account indicator & quick link button */}
            {cloudIsAdmin && onOpenCloudTeamModal && (
              <button
                type="button"
                onClick={onOpenCloudTeamModal}
                className="flex items-center space-x-1.5 px-2 py-1.5 sm:px-2.5 rounded-lg text-xs font-semibold bg-cyan-950/70 hover:bg-cyan-900/70 text-cyan-200 border border-cyan-700/70 transition-colors shrink-0"
                title="Vincular otros equipos o usuarios en tiempo real"
              >
                <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Vincular</span>
                {pendingJoinRequestsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold leading-none">
                    {pendingJoinRequestsCount}
                  </span>
                )}
              </button>
            )}
            {cloudEmail && (
              <div
                className="hidden lg:flex items-center space-x-2 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300"
                title={`Sincronizado en tiempo real con ${cloudEmail} (última actualización: ${lastSyncTime.toLocaleTimeString()})`}
              >
                <Cloud className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="max-w-[140px] truncate">{cloudEmail}</span>
                {onSignOutGoogle && (
                  <button
                    type="button"
                    onClick={onSignOutGoogle}
                    className="text-[10px] text-slate-400 hover:text-rose-400 border-l border-slate-800 pl-2 transition-colors"
                    title="Desconectar cuenta Google de este equipo"
                  >
                    Salir Google
                  </button>
                )}
              </div>
            )}

            {/* Excel Import Button (Permissions check) */}
            {perms.canCreateOrders && (
              <button
                onClick={onOpenImportModal}
                className="flex items-center space-x-1.5 px-2 py-1.5 sm:px-3 rounded-lg text-xs font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/60 hover:bg-emerald-900/60 hover:border-emerald-600 transition-colors shadow-sm shrink-0"
                title="Cargar órdenes masivamente desde archivo Excel (.xlsx / .csv)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Cargar Excel</span>
              </button>
            )}

            {/* New Order Button (Permissions check) */}
            {perms.canCreateOrders && (
              <button
                onClick={onOpenNewOrderModal}
                className="flex items-center space-x-1.5 px-2 py-1.5 sm:px-3 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors shadow-sm shadow-indigo-900/40 shrink-0"
                title="Crear Nueva Orden de Producción"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nueva OP</span>
              </button>
            )}

            {/* User Profile / Switcher */}
            {currentUser ? (
              <div className="flex items-center space-x-1 sm:space-x-2 pl-1 border-l border-slate-800">
                <div
                  onClick={onOpenLoginModal}
                  className="flex items-center space-x-2 cursor-pointer p-1 rounded-lg hover:bg-slate-800/60 transition-colors"
                  title="Cambiar usuario o perfil"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shadow ${
                      currentUser.avatarBg || (isAdmin ? 'bg-indigo-600' : 'bg-cyan-600')
                    }`}
                  >
                    {currentUser.username.substring(0, 2).toUpperCase()}
                  </div>
                  <div className="hidden sm:block text-left">
                    <div className="text-xs font-semibold text-slate-100 leading-tight">
                      {currentUser.fullName}
                    </div>
                    <div className="text-[10px] leading-tight mt-0.5">
                      {currentUser.roleTitle ? (
                        <span className="text-cyan-400 font-semibold tracking-wide">
                          {currentUser.roleTitle}
                        </span>
                      ) : isAdmin ? (
                        <span className="text-indigo-400 font-semibold">ADMIN</span>
                      ) : (
                        <span className="text-cyan-400 font-semibold">OPERARIO</span>
                      )}
                    </div>
                  </div>
                </div>

                {(perms.canManageUsers || perms.canManageMachines || cloudIsAdmin) && (
                  <button
                    onClick={onOpenUserModal}
                    className="relative flex items-center space-x-1.5 px-2 py-1.5 sm:px-2.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors shrink-0"
                    title="Administrar usuarios, máquinas y equipos compartidos"
                  >
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="hidden lg:inline">Usuarios & Máquinas</span>
                    {pendingJoinRequestsCount > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold leading-none">
                        {pendingJoinRequestsCount}
                      </span>
                    )}
                  </button>
                )}

                <button
                  onClick={onLogout}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/60 transition-colors"
                  title="Cerrar sesión"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={onOpenLoginModal}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 text-white hover:bg-cyan-500 transition-colors"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Ingresar</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Navigation bar */}
        {currentUser && (
          <div className="flex md:hidden items-center justify-between gap-1 py-1.5 border-t border-slate-800 text-[11px] overflow-x-auto">
            {canAccessOrderList(currentUser) && (
              <button
                onClick={() => onSelectTab('list')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-lg transition-colors ${
                  currentTab === 'list' ? 'text-cyan-400 font-bold bg-cyan-950/40' : 'text-slate-400'
                }`}
              >
                <ListOrdered className="w-4 h-4 mb-0.5 shrink-0" />
                <span className="truncate max-w-full">Lista</span>
              </button>
            )}
            {canAccessClientOrders(currentUser) && (
              <button
                onClick={() => onSelectTab('clients')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-lg transition-colors ${
                  currentTab === 'clients' ? 'text-cyan-400 font-bold bg-cyan-950/40' : 'text-slate-400'
                }`}
              >
                <Building2 className="w-4 h-4 mb-0.5 shrink-0" />
                <span className="truncate max-w-full">Clientes</span>
              </button>
            )}
            {perms.canUpdateStages && (
              <button
                onClick={() => onSelectTab('kanban')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-lg transition-colors ${
                  currentTab === 'kanban' ? 'text-cyan-400 font-bold bg-cyan-950/40' : 'text-slate-400'
                }`}
              >
                <Kanban className="w-4 h-4 mb-0.5 shrink-0" />
                <span className="truncate max-w-full">Planta</span>
              </button>
            )}
            {perms.canUpdateStages && (
              <button
                onClick={() => onSelectTab('operator')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-lg transition-colors ${
                  currentTab === 'operator' ? 'text-cyan-400 font-bold bg-cyan-950/40' : 'text-slate-400'
                }`}
              >
                <Wrench className="w-4 h-4 mb-0.5 shrink-0" />
                <span className="truncate max-w-full">Acabados</span>
              </button>
            )}
            {canAccessPriceList(currentUser) && (
              <button
                onClick={() => onSelectTab('prices')}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 rounded-lg transition-colors ${
                  currentTab === 'prices' ? 'text-cyan-400 font-bold bg-cyan-950/40' : 'text-slate-400'
                }`}
              >
                <DollarSign className="w-4 h-4 mb-0.5 text-emerald-400 shrink-0" />
                <span className="truncate max-w-full">Total</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
