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
  Building2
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
  onOpenLoginModal: () => void;
  onLogout: () => void;
  lastSyncTime: Date;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  currentTab,
  onSelectTab,
  onOpenImportModal,
  onOpenNewOrderModal,
  onOpenUserModal,
  onOpenLoginModal,
  onLogout,
  lastSyncTime
}) => {
  const isAdmin = currentUser?.role === 'admin';
  const perms = getUserPermissions(currentUser);

  return (
    <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 text-slate-100 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand */}
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-900/30">
              <Printer className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-cyan-400 via-indigo-300 to-white bg-clip-text text-transparent">
                  RF IMPRESIONES
                </span>
                <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/60">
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
                  <span>Lista de Precios</span>
                </button>
              )}
            </nav>
          )}

          {/* Right Actions */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Live Indicator */}
            <div
              className="hidden lg:flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-slate-950 border border-slate-800 text-[11px] text-slate-400"
              title={`Sincronización en vivo activa. Último evento: ${lastSyncTime.toLocaleTimeString()}`}
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="font-mono text-emerald-400">EN VIVO</span>
            </div>

            {/* Excel Import Button (Permissions check) */}
            {perms.canCreateOrders && (
              <button
                onClick={onOpenImportModal}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/60 hover:bg-emerald-900/60 hover:border-emerald-600 transition-colors shadow-sm"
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
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors shadow-sm shadow-indigo-900/40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva OP</span>
              </button>
            )}

            {/* User Profile / Switcher */}
            {currentUser ? (
              <div className="flex items-center space-x-2 pl-1 border-l border-slate-800">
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

                {(perms.canManageUsers || perms.canManageMachines) && (
                  <button
                    onClick={onOpenUserModal}
                    className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                    title="Administrar usuarios, operarios y catálogo de máquinas por estación"
                  >
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="hidden lg:inline">Usuarios & Máquinas</span>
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
          <div className="flex md:hidden items-center justify-around py-2 border-t border-slate-800 text-xs">
            {canAccessOrderList(currentUser) && (
              <button
                onClick={() => onSelectTab('list')}
                className={`flex flex-col items-center py-1 px-2 rounded ${
                  currentTab === 'list' ? 'text-cyan-400 font-bold' : 'text-slate-400'
                }`}
              >
                <ListOrdered className="w-4 h-4 mb-0.5" />
                <span>Lista</span>
              </button>
            )}
            {canAccessClientOrders(currentUser) && (
              <button
                onClick={() => onSelectTab('clients')}
                className={`flex flex-col items-center py-1 px-2 rounded ${
                  currentTab === 'clients' ? 'text-cyan-400 font-bold' : 'text-slate-400'
                }`}
              >
                <Building2 className="w-4 h-4 mb-0.5" />
                <span>Clientes</span>
              </button>
            )}
            {perms.canUpdateStages && (
              <button
                onClick={() => onSelectTab('kanban')}
                className={`flex flex-col items-center py-1 px-2 rounded ${
                  currentTab === 'kanban' ? 'text-cyan-400 font-bold' : 'text-slate-400'
                }`}
              >
                <Kanban className="w-4 h-4 mb-0.5" />
                <span>Planta</span>
              </button>
            )}
            {perms.canUpdateStages && (
              <button
                onClick={() => onSelectTab('operator')}
                className={`flex flex-col items-center py-1 px-2 rounded ${
                  currentTab === 'operator' ? 'text-cyan-400 font-bold' : 'text-slate-400'
                }`}
              >
                <Wrench className="w-4 h-4 mb-0.5" />
                <span>Acabados</span>
              </button>
            )}
            {canAccessPriceList(currentUser) && (
              <button
                onClick={() => onSelectTab('prices')}
                className={`flex flex-col items-center py-1 px-2 rounded ${
                  currentTab === 'prices' ? 'text-cyan-400 font-bold' : 'text-slate-400'
                }`}
              >
                <DollarSign className="w-4 h-4 mb-0.5 text-emerald-400" />
                <span>Precios</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
