import React from 'react';
import { X, Printer, FileText, MessageSquare } from 'lucide-react';
import { ProductionOrder } from '../types';
import { PRINTING_STAGES } from '../data/initialData';
import { formatQuantity } from '../utils/numberUtils';

interface OrderTravelerModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: ProductionOrder | null;
}

export const OrderTravelerModal: React.FC<OrderTravelerModalProps> = ({
  isOpen,
  onClose,
  order
}) => {
  if (!isOpen || !order) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[92vh]">
        {/* Modal Toolbar (hidden on print) */}
        <div className="no-print px-6 py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <FileText className="w-5 h-5 text-cyan-400" />
            <span className="font-bold text-white text-sm">
              Hoja de Ruta de Producción (Job Ticket)
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 shadow transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Ticket</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-6 sm:p-8 overflow-y-auto bg-white text-slate-900 font-sans print:p-0">
          {/* Header Ticket */}
          <div className="border-b-2 border-slate-900 pb-4 mb-4 flex items-start justify-between">
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xl font-black tracking-tight text-slate-900 uppercase">
                  RF IMPRESIONES
                </span>
                <span className="text-xs bg-slate-900 text-white font-bold px-2 py-0.5 rounded">
                  PLANTA
                </span>
              </div>
              <p className="text-xs text-slate-600">
                ORDEN DE TRABAJO Y SEGUIMIENTO EN PLANTA
              </p>
            </div>

            <div className="text-right">
              <div className="text-2xl font-black font-mono text-slate-900">
                {order.id}
              </div>
              {order.itemCode && (
                <div className="text-xs font-mono font-bold text-slate-700">
                  ÍTEM: {order.itemCode}
                </div>
              )}
              <div className="text-xs uppercase font-bold text-red-600 tracking-wider">
                PRIORIDAD: {order.priority.toUpperCase()}
              </div>
            </div>
          </div>

          {/* Key specs grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-100 p-3.5 rounded-lg border border-slate-300 text-xs mb-4">
            <div>
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Cliente:</span>
              <span className="font-bold text-slate-900 text-sm">{order.client}</span>
            </div>
            <div>
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Saldo:</span>
              <span className="font-black text-slate-900 text-base font-mono">
                {formatQuantity(order.quantity)}
              </span>
              {order.sheetsInRun ? (
                <span className="text-[10px] text-cyan-700 font-mono font-bold block">
                  {formatQuantity(order.sheetsInRun)} pliegos
                </span>
              ) : null}
            </div>
            <div>
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Fecha Entrega:</span>
              <span className="font-bold text-red-700 text-sm font-mono">
                {new Date(order.deliveryDate).toLocaleDateString()}
              </span>
            </div>
            <div>
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Fecha Ingreso:</span>
              <span className="font-medium text-slate-800 text-xs font-mono">
                {new Date(order.entryDate).toLocaleDateString()}
              </span>
            </div>

            <div className="col-span-2">
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Descripción del Trabajo:</span>
              <span className="font-bold text-slate-900">{order.jobName}</span>
            </div>
            <div className="col-span-2">
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Tipo:</span>
              <span className="font-medium text-slate-800">{order.productType}</span>
            </div>

            <div>
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Código del Ítem / SKU:</span>
              <span className="font-bold text-slate-900 font-mono">{order.itemCode || 'No especificado'}</span>
            </div>
            <div className="col-span-3">
              <span className="font-bold text-slate-500 text-[10px] uppercase block">Material (Excel):</span>
              <span className="font-bold text-slate-900">{order.paper}</span>
            </div>
          </div>

          {/* Special Instructions */}
          {order.specialInstructions && (
            <div className="mb-4 p-3 bg-amber-50 border-l-4 border-amber-500 text-xs text-amber-950">
              <strong className="block text-[11px] font-bold uppercase tracking-wider text-amber-800 mb-0.5">
                INSTRUCCIONES TÉCNICAS OBLIGATORIAS:
              </strong>
              {order.specialInstructions}
            </div>
          )}

          {/* Comentario — Procesos de Acabados (Excel) */}
          {order.finishingDetails && (
            <div className="mb-4 p-3 bg-cyan-50/60 border border-cyan-300 rounded-lg text-xs text-slate-800">
              <div className="flex items-center space-x-1.5 mb-1">
                <MessageSquare className="w-3.5 h-3.5 text-cyan-700" />
                <span className="font-black text-cyan-950 uppercase tracking-wide text-[11px]">
                  COMENTARIO — PROCESOS DE ACABADOS (EXCEL):
                </span>
              </div>
              <p className="text-slate-900 font-medium whitespace-pre-line">
                {order.finishingDetails}
              </p>
            </div>
          )}

          {/* Plant Stages Traveler Table */}
          <div className="mb-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 mb-2">
              CONTROL DE PROCESOS POR ESTACIÓN (HOJA DE RUTA)
            </h4>
            <table className="w-full text-left border-collapse border border-slate-300 text-[11px]">
              <thead>
                <tr className="bg-slate-200 border-b border-slate-300 font-bold uppercase text-[10px]">
                  <th className="p-2 border-r border-slate-300"># Estación & Acabado Solicitado</th>
                  <th className="p-2 border-r border-slate-300">Máquina / Equipo</th>
                  <th className="p-2 border-r border-slate-300">Estado</th>
                  <th className="p-2 border-r border-slate-300">Operario Responsable</th>
                  <th className="p-2 border-r border-slate-300 text-center">Merma</th>
                  <th className="p-2 text-center">Firma / VoBo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {order.stages.map((stage, idx) => {
                  const stageDef = PRINTING_STAGES.find((s) => s.id === stage.id);
                  const isDone = stage.status === 'completed';
                  const isNotRequired = stage.required === false;

                  return (
                    <tr
                      key={stage.id}
                      className={
                        isDone
                          ? 'bg-emerald-50/40'
                          : isNotRequired
                          ? 'bg-slate-100/70 opacity-70'
                          : ''
                      }
                    >
                      <td className="p-2 border-r border-slate-300">
                        <div className="font-bold text-slate-900">
                          {idx + 1}. {stageDef?.name}
                        </div>
                        {isNotRequired ? (
                          <span className="text-[10px] text-slate-500 italic block">
                            (No requerido para este trabajo)
                          </span>
                        ) : (
                          <>
                            {stage.customFinishingDetail && (
                              <div className="text-[10px] text-cyan-900 font-bold mt-0.5 bg-cyan-100/70 border border-cyan-300 px-1 rounded">
                                ✨ {stage.customFinishingDetail}
                              </div>
                            )}
                            {stage.notes && stage.notes !== stage.customFinishingDetail && (
                              <div className="text-[10px] text-slate-600 italic mt-0.5">
                                Nota: {stage.notes}
                              </div>
                            )}
                          </>
                        )}
                      </td>
                      <td className="p-2 border-r border-slate-300 text-slate-700">
                        {stage.machine || '—'}
                      </td>
                      <td className="p-2 border-r border-slate-300 font-semibold uppercase text-[10px]">
                        {stage.status === 'completed' ? (
                          <span className="text-emerald-700">COMPLETADO</span>
                        ) : stage.status === 'in_progress' ? (
                          <span className="text-amber-700 font-bold">EN CURSO</span>
                        ) : stage.status === 'blocked' ? (
                          <span className="text-red-700 font-bold">DETENIDO</span>
                        ) : (
                          <span className="text-slate-400">PENDIENTE</span>
                        )}
                      </td>
                      <td className="p-2 border-r border-slate-300">
                        {stage.operatorName || '—'}
                      </td>
                      <td className="p-2 border-r border-slate-300 text-center font-mono">
                        {stage.scrapQuantity ? `${stage.scrapQuantity} pl.` : '—'}
                      </td>
                      <td className="p-2 text-center">
                        <div className="h-6 w-24 border-b border-slate-400 mx-auto"></div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Ticket Footer */}
          <div className="border-t border-slate-300 pt-3 flex items-center justify-between text-[10px] text-slate-500">
            <span>Sistema RF IMPRESIONES Producción · Generado {new Date().toLocaleString()}</span>
            <span>Este documento físico debe acompañar el pallet/carro del trabajo hasta despacho</span>
          </div>
        </div>
      </div>
    </div>
  );
};
