import React, { useState } from 'react';
import {
  Lock,
  User,
  ShieldCheck,
  Wrench,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  X,
  Sparkles
} from 'lucide-react';
import { UserAccount } from '../types';
import { isProductionAdminRole } from '../utils/permissions';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: (user: UserAccount) => void;
  users: UserAccount[];
  currentUser: UserAccount | null;
  mandatory?: boolean;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onLogin,
  users,
  currentUser,
  mandatory = false
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const canSeeQuickUserSwitcher = isProductionAdminRole(currentUser);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim().toLowerCase();
    const cleanPassword = password.trim();
    const found = users.find((u) => u.username.toLowerCase() === cleanUser);

    if (!found) {
      setError(
        canSeeQuickUserSwitcher
          ? 'Usuario no encontrado. Selecciona una cuenta abajo o revisa tu usuario.'
          : 'Usuario no encontrado. Revisa tu nombre de usuario.'
      );
      return;
    }

    if (found.passwordHash !== cleanPassword && found.pin !== cleanPassword) {
      setError('Contraseña o PIN incorrecto.');
      return;
    }

    onLogin(found);
    setUsername('');
    setPassword('');
    onClose();
  };

  const handleQuickLogin = (user: UserAccount) => {
    setError(null);
    onLogin(user);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 sm:p-8 text-slate-100">
        {!mandatory && (
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="text-center mb-6">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-900/40 mb-3">
            <Lock className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            {mandatory ? 'Solicitar Acceso · RF IMPRESIONES' : 'Ingreso al Sistema de Imprenta'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {mandatory
              ? 'Inicia sesión con tu usuario para acceder a las órdenes y procesos de planta'
              : 'Autenticación con roles diferenciados para Operarios y Administradores'}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-950/80 border border-rose-800 text-rose-300 text-xs flex items-center space-x-2">
            <KeyRound className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Manual Form */}
        <form onSubmit={handleSubmit} className={canSeeQuickUserSwitcher ? 'space-y-4 mb-6' : 'space-y-4'}>
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Usuario o Alias
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ingresa tu usuario"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Contraseña o PIN
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Contraseña o PIN numérico"
                className="w-full pl-10 pr-10 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent font-mono"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-sm font-semibold transition-all shadow-md shadow-cyan-900/30 flex items-center justify-center space-x-2"
          >
            <span>Iniciar Sesión</span>
          </button>
        </form>

        {/* Quick Demo Login Buttons (Solo visible para Adm. Producción) */}
        {canSeeQuickUserSwitcher && (
          <>
            <div className="border-t border-slate-800 pt-5">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Usuarios del Sistema (1 clic para cambiar)
                </span>
                <span className="text-[10px] text-cyan-400 flex items-center space-x-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Acceso directo</span>
                </span>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {users.map((u) => {
                  const isAdmin = u.role === 'admin';
                  const isSelected = currentUser?.id === u.id;

                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleQuickLogin(u)}
                      className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all ${
                        isSelected
                          ? 'bg-slate-800 border-cyan-500 shadow-sm'
                          : 'bg-slate-950/60 border-slate-800 hover:bg-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold text-white shadow shrink-0 ${
                            u.avatarBg || (isAdmin ? 'bg-indigo-600' : 'bg-cyan-600')
                          }`}
                        >
                          {u.username.substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-white flex items-center space-x-2">
                            <span>{u.fullName}</span>
                            {u.roleTitle && (
                              <span className="text-[11px] text-cyan-400 font-medium">
                                • {u.roleTitle}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            usuario: <span className="text-slate-300 font-semibold">{u.username}</span> | clave: <span className="text-slate-300 font-semibold">{u.passwordHash}</span>
                            {u.pin && (
                              <span className="ml-1.5 text-slate-500">
                                (PIN: <span className="text-cyan-400">{u.pin}</span>)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <span
                          className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded ${
                            u.roleTitle === 'Adm. Producción'
                              ? 'bg-rose-950 text-rose-300 border border-rose-800'
                              : u.roleTitle === 'Jefe de Planta'
                              ? 'bg-amber-950 text-amber-300 border border-amber-800'
                              : u.roleTitle === 'Ventas'
                              ? 'bg-cyan-950 text-cyan-300 border border-cyan-800'
                              : u.roleTitle === 'Gerente'
                              ? 'bg-indigo-950 text-indigo-300 border border-indigo-800'
                              : 'bg-slate-800 text-slate-200 border border-slate-700'
                          }`}
                        >
                          {u.roleTitle || (isAdmin ? 'ADMIN' : 'OPERARIO')}
                        </span>
                        {isSelected && <Check className="w-4 h-4 text-cyan-400" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Roles description info */}
            <div className="mt-5 p-3 rounded-xl bg-slate-950 border border-slate-800/80 text-[11px] text-slate-400 space-y-1.5">
              <div className="flex items-start space-x-1.5">
                <strong className="text-rose-400 w-28 shrink-0">Claudia:</strong>
                <span>Adm. Producción - Planificación, control de OPs y programación de tirajes</span>
              </div>
              <div className="flex items-start space-x-1.5">
                <strong className="text-amber-400 w-28 shrink-0">Maximo:</strong>
                <span>Jefe de Planta - Supervisión de piso de taller, máquinas, operadores y avance</span>
              </div>
              <div className="flex items-start space-x-1.5">
                <strong className="text-cyan-400 w-28 shrink-0">Christian:</strong>
                <span>Ventas - Ingreso de pedidos de clientes, tirajes y seguimiento de entrega</span>
              </div>
              <div className="flex items-start space-x-1.5">
                <strong className="text-indigo-400 w-28 shrink-0">Fernando:</strong>
                <span>Gerente - Dirección general y administración</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
