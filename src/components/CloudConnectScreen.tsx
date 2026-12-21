import React, { useState } from 'react';
import {
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  Send,
  CheckCircle2,
  ShieldCheck,
  Printer,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import type { User } from 'firebase/auth';

interface CloudConnectScreenProps {
  status: 'loading' | 'unauthenticated' | 'unauthorized';
  authUser: User | null;
  hasPendingRequest: boolean;
  isBusy: boolean;
  errorMessage: string | null;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onSubmitJoinRequest: (note: string) => Promise<void>;
  onRefreshStatus: () => Promise<void>;
}

export const CloudConnectScreen: React.FC<CloudConnectScreenProps> = ({
  status,
  authUser,
  hasPendingRequest,
  isBusy,
  errorMessage,
  onSignInGoogle,
  onSignOutGoogle,
  onSubmitJoinRequest,
  onRefreshStatus
}) => {
  const [stationNote, setStationNote] = useState('');

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-[#0c0e14] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center shadow-2xl space-y-4">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-900/40">
            <Loader2 className="w-7 h-7 text-white animate-spin" />
          </div>
          <h1 className="text-lg font-bold text-white">Conectando a RF IMPRESIONES...</h1>
          <p className="text-xs text-slate-400">
            Verificando sincronización en tiempo real con la nube compartida del taller.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0c0e14] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-900/40">
            <Printer className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">
            RF IMPRESIONES · Nube Compartida
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            {status === 'unauthenticated'
              ? 'Conecta este equipo con Google para guardar órdenes, cambios de acabados, OCs y avances de planta en tiempo real entre todas las computadoras.'
              : 'Tu cuenta Google aún no está autorizada en el taller. Solicita acceso para sincronizar este equipo.'}
          </p>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-800 text-rose-200 text-xs flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {status === 'unauthenticated' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 text-xs text-slate-300">
              <div className="flex items-center space-x-2 text-cyan-400 font-semibold">
                <Cloud className="w-4 h-4" />
                <span>Sincronización Automática Multi-Equipo</span>
              </div>
              <ul className="space-y-1.5 text-[11px] text-slate-400 list-disc pl-4">
                <li>Los cambios en Acabados, Tablero y Lista de Órdenes se ven al instante en otros equipos.</li>
                <li>La cuenta administradora (<span className="text-slate-200">ClaudiaZapata138@gmail.com</span>) ingresa con acceso completo y puede autorizar otras PCs del taller.</li>
              </ul>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={onSignInGoogle}
              className="w-full py-3 px-4 bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 rounded-xl text-sm font-bold transition-all shadow-lg flex items-center justify-center space-x-2.5 cursor-pointer"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-cyan-600" />
              )}
              <span>{isBusy ? 'Conectando...' : 'Conectar con Google'}</span>
            </button>
          </div>
        )}

        {status === 'unauthorized' && authUser && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">Cuenta Google conectada:</div>
                <div className="text-xs font-bold text-white truncate">
                  {authUser.displayName || authUser.email}
                </div>
                <div className="text-[11px] text-cyan-400 truncate font-mono">
                  {authUser.email}
                </div>
              </div>
              <CloudOff className="w-5 h-5 text-amber-400 shrink-0" />
            </div>

            {hasPendingRequest ? (
              <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-700/70 space-y-2.5 text-center">
                <CheckCircle2 className="w-6 h-6 text-amber-400 mx-auto" />
                <div className="text-xs font-bold text-amber-200">
                  Solicitud enviada y en espera de aprobación
                </div>
                <p className="text-[11px] text-amber-300/80 leading-relaxed">
                  Pide a Claudia (Administración) que apruebe este equipo en{' '}
                  <strong>Usuarios & Máquinas → Equipos Compartidos</strong>. Esta pantalla se desbloqueará automáticamente en cuanto sea aprobado.
                </p>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onRefreshStatus()}
                  className="mt-1 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-900/60 hover:bg-amber-800/70 border border-amber-700 text-amber-100 text-xs font-semibold transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>Verificar Aprobación</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onSubmitJoinRequest(stationNote);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                    Nombre o Estación de este Equipo (Opcional)
                  </label>
                  <input
                    type="text"
                    value={stationNote}
                    onChange={(e) => setStationNote(e.target.value)}
                    placeholder="Ej. PC Acabados, PC Jefe de Planta, PC Ventas"
                    maxLength={120}
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-2.5 px-4 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center space-x-2"
                >
                  {isBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>Solicitar Acceso para este Equipo</span>
                </button>
              </form>
            )}

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onSignInGoogle}
                disabled={isBusy}
                className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold transition-colors"
              >
                Cambiar cuenta Google
              </button>
              <button
                type="button"
                onClick={onSignOutGoogle}
                disabled={isBusy}
                className="inline-flex items-center space-x-1 text-xs text-slate-400 hover:text-rose-400 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Desconectar</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
