import React, { useState } from 'react';
import { Trash2, Lock, AlertTriangle, X, Check, KeyRound } from 'lucide-react';
import { UserAccount } from '../types';

interface ClearDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmClear: (password: string) => { success: boolean; message: string };
  ordersCount: number;
  currentUser?: UserAccount | null;
}

export const ClearDataModal: React.FC<ClearDataModalProps> = ({
  isOpen,
  onClose,
  onConfirmClear,
  ordersCount,
  currentUser
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const result = onConfirmClear(password);
    if (!result.success) {
      setError(result.message);
      return;
    }

    setPassword('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-slate-900 border-2 border-rose-800/80 rounded-2xl shadow-2xl p-6 sm:p-7 text-slate-100">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center mb-5">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-950 border border-rose-700/80 flex items-center justify-center text-rose-400 mb-3 shadow-lg shadow-rose-950/50">
            <Trash2 className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-white">
            Eliminar Datos Cargados
          </h3>
          <p className="text-xs text-rose-300 mt-1">
            Esta acción eliminará las <strong className="text-white font-mono">{ordersCount}</strong> órdenes de producción del taller.
          </p>
        </div>

        <div className="p-3 bg-rose-950/40 border border-rose-900 rounded-xl text-xs text-rose-200 mb-4 flex items-start space-x-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
          <span>
            Por seguridad de planta, se requiere ingresar la contraseña de Administrador para confirmar la eliminación total.
          </span>
        </div>

        {error && (
          <div className="p-3 bg-rose-950 border border-rose-800 rounded-xl text-rose-300 text-xs mb-4 flex items-center space-x-2">
            <KeyRound className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Contraseña o PIN de Administrador *
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ingresa clave (ej. claudia123, maximo123, 1234, 2222)"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-rose-500 font-mono"
              />
            </div>
            <span className="text-[10px] text-slate-500 mt-1 block">
              Claves de usuarios: <strong className="text-slate-400 font-mono">claudia123</strong> (PIN 1234), <strong className="text-slate-400 font-mono">maximo123</strong> (PIN 2222), etc.
            </span>
          </div>

          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-lg shadow-rose-950"
            >
              <Trash2 className="w-4 h-4" />
              <span>Confirmar y Eliminar Todo</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
