import React, { useState, useRef } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertCircle,
  X,
  FileText,
  HelpCircle,
  ArrowRight,
  Sparkles
} from 'lucide-react';
import { ProductionOrder, UserAccount } from '../types';
import { parseExcelFile, downloadExcelTemplate, ParsedRowResult } from '../services/excelService';
import { formatQuantity } from '../utils/numberUtils';

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (orders: ProductionOrder[]) => void;
  currentUser?: UserAccount | null;
  existingOrderIds?: string[];
  existingOrders?: { id: string; purchaseOrder?: string }[];
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  onImportSuccess,
  currentUser,
  existingOrderIds = [],
  existingOrders = []
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedRowResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    if (!file.name.match(/\.(xlsx|xls|csv)$/i)) {
      setErrorMsg('Por favor selecciona un archivo Excel (.xlsx, .xls) o CSV válido.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setFileName(file.name);

    try {
      const results = await parseExcelFile(file);
      if (results.length === 0) {
        setErrorMsg('El archivo no contiene filas o datos legibles.');
      }
      setParsedRows(results);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al procesar el archivo Excel.');
      setParsedRows([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const existingOrderMap = new Map<string, { purchaseOrder?: string }>();
  existingOrderIds.forEach((id) => {
    const key = id.trim().toLowerCase();
    if (key) existingOrderMap.set(key, {});
  });
  existingOrders.forEach((o) => {
    const key = o.id.trim().toLowerCase();
    if (key) existingOrderMap.set(key, { purchaseOrder: o.purchaseOrder });
  });

  const seenInBatch = new Set<string>();

  const rowStatuses = parsedRows.map((r) => {
    if (!r.valid || !r.order) return { isValid: false, isDuplicate: false, willUpdateOc: false };
    const normId = r.order.id.trim().toLowerCase();
    if (!normId || seenInBatch.has(normId)) {
      return { isValid: true, isDuplicate: true, willUpdateOc: false };
    }
    seenInBatch.add(normId);

    if (existingOrderMap.has(normId)) {
      const existingOc = existingOrderMap.get(normId)?.purchaseOrder?.trim() || '';
      const incomingOc = r.order.purchaseOrder?.trim() || '';
      const willUpdateOc = !existingOc && Boolean(incomingOc);
      return { isValid: true, isDuplicate: true, willUpdateOc };
    }

    return { isValid: true, isDuplicate: false, willUpdateOc: false };
  });

  const ordersToImport = parsedRows
    .filter((_, idx) => rowStatuses[idx].isValid && (!rowStatuses[idx].isDuplicate || rowStatuses[idx].willUpdateOc))
    .map((r) => r.order!);

  const handleConfirmImport = () => {
    if (ordersToImport.length === 0) return;

    onImportSuccess(ordersToImport);
    handleReset();
    onClose();
  };

  const handleReset = () => {
    setFileName(null);
    setParsedRows([]);
    setErrorMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const validCount = rowStatuses.filter((s) => s.isValid && !s.isDuplicate).length;
  const ocUpdateCount = rowStatuses.filter((s) => s.isValid && s.willUpdateOc).length;
  const skippedExistingCount = rowStatuses.filter((s) => s.isValid && s.isDuplicate && !s.willUpdateOc).length;
  const invalidCount = parsedRows.filter((r) => !r.valid).length;
  const actionableCount = validCount + ocUpdateCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Carga Masiva de Órdenes desde Excel
              </h3>
              <p className="text-xs text-slate-400">
                Importa planillas de producción de imprenta (.xlsx, .xls o .csv)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Template Download Card */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-emerald-950/30 border border-emerald-800/60 rounded-xl gap-3">
            <div>
              <h4 className="text-xs font-bold text-emerald-300 flex items-center space-x-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span>Plantilla oficial para carga de órdenes</span>
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                Descarga la plantilla con las columnas de producción: <strong className="text-white">CÓDIGO ÍTEM, OC, OP, CLIENTE, ÍTEM, SALDO, MATERIAL, PROCESOS, ACABADOS, FECHA DE ENTREGA</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadExcelTemplate}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-2 transition-colors shrink-0 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>Descargar Plantilla (.XLSX)</span>
            </button>
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="p-3 bg-rose-950/80 border border-rose-800 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Upload Area */}
          {!fileName ? (
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-emerald-500 bg-emerald-950/20'
                  : 'border-slate-800 hover:border-slate-700 bg-slate-950/40 hover:bg-slate-950/80'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleFile(e.target.files[0]);
                  }
                }}
                className="hidden"
              />
              <div className="w-14 h-14 rounded-2xl bg-slate-800/80 text-emerald-400 flex items-center justify-center mx-auto mb-3 shadow">
                <Upload className="w-7 h-7" />
              </div>
              <p className="text-sm font-bold text-white mb-1">
                Arrastra y suelta tu archivo Excel aquí, o haz clic para examinar
              </p>
              <p className="text-xs text-slate-400">
                Formatos soportados: Microsoft Excel (.xlsx, .xls) y CSV delimitado por comas
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                <div className="flex items-center space-x-3">
                  <FileSpreadsheet className="w-6 h-6 text-emerald-400" />
                  <div>
                    <div className="text-xs font-bold text-white">{fileName}</div>
                    <div className="text-[11px] text-slate-400">
                      <span className="text-emerald-400 font-bold">{validCount} nuevas para agregar</span>
                      {ocUpdateCount > 0 && (
                        <span className="text-indigo-300 font-bold"> · {ocUpdateCount} completarán OC</span>
                      )}
                      {skippedExistingCount > 0 && (
                        <span className="text-amber-300"> · {skippedExistingCount} ya cargadas (no se modificarán)</span>
                      )}
                      {invalidCount > 0 && ` · ${invalidCount} con observaciones`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs text-slate-400 hover:text-rose-400 px-2 py-1"
                >
                  Cambiar archivo
                </button>
              </div>

              {/* Preview Table */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Vista Previa de Datos a Importar ({parsedRows.length} filas detectadas)
                </h4>
                <div className="border border-slate-800 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-950 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="py-2.5 px-3">Estado</th>
                        <th className="py-2.5 px-3">Cód. Ítem</th>
                        <th className="py-2.5 px-3">OC</th>
                        <th className="py-2.5 px-3">OP</th>
                        <th className="py-2.5 px-3">Cliente</th>
                        <th className="py-2.5 px-3">Ítem</th>
                        <th className="py-2.5 px-3">Saldo</th>
                        <th className="py-2.5 px-3">Material</th>
                        <th className="py-2.5 px-3">Acabados (Excel)</th>
                        <th className="py-2.5 px-3">Fecha Entrega</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {parsedRows.map((row, idx) => {
                        const status = rowStatuses[idx];
                        const isDuplicate = status?.isDuplicate;
                        const willUpdateOc = status?.willUpdateOc;
                        return (
                        <tr
                          key={idx}
                          className={
                            !row.valid
                              ? 'bg-rose-950/20 text-rose-300'
                              : willUpdateOc
                              ? 'bg-indigo-950/25'
                              : isDuplicate
                              ? 'bg-slate-900/20 text-slate-400 opacity-75'
                              : 'bg-slate-900/40'
                          }
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            {!row.valid ? (
                              <span className="inline-flex items-center space-x-1 text-rose-400 text-[10px] font-bold" title={row.errors.join(', ')}>
                                <AlertCircle className="w-3 h-3" />
                                <span>Error</span>
                              </span>
                            ) : willUpdateOc ? (
                              <span
                                className="inline-flex items-center space-x-1 text-indigo-300 bg-indigo-950/60 border border-indigo-800/70 px-1.5 py-0.5 rounded text-[10px] font-bold"
                                title="Esta OP ya existe sin OC; se agregará la OC sin alterar su avance"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Actualiza OC</span>
                              </span>
                            ) : isDuplicate ? (
                              <span className="inline-flex items-center space-x-1 text-amber-300 text-[10px] font-bold" title="Esta OP ya existe y no será modificada">
                                <span>Ya cargada (se omite)</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center space-x-1 text-emerald-400 text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Nueva</span>
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono text-amber-300 font-semibold whitespace-nowrap">
                            {row.order?.itemCode || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-indigo-300 font-semibold whitespace-nowrap">
                            {row.order?.purchaseOrder || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-cyan-400 font-bold whitespace-nowrap">
                            {row.order?.id || '—'}
                          </td>
                          <td className="py-2 px-3 font-medium text-white truncate max-w-[140px]">
                            {row.order?.client || '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-200 font-medium truncate max-w-[160px]">
                            {row.order?.jobName || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-cyan-300 font-bold whitespace-nowrap">
                            {row.order?.quantity !== undefined ? formatQuantity(row.order.quantity) : '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-300 text-[11px] truncate max-w-[140px]">
                            {row.order?.paper}
                          </td>
                          <td className="py-2 px-3 text-cyan-200 text-[11px] truncate max-w-[160px]">
                            {row.order?.finishingDetails || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap font-bold">
                            {row.order?.deliveryDate ? new Date(row.order.deliveryDate).toLocaleDateString() : '—'}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between">
          <div className="text-xs text-slate-400">
            {parsedRows.length > 0 && (
              <span>
                {actionableCount > 0
                  ? 'Las órdenes ya registradas conservarán todo su avance actual.'
                  : 'Todas las órdenes válidas del archivo ya existen con sus datos completos y no se modificarán.'}
              </span>
            )}
          </div>
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={actionableCount === 0 || isLoading}
              onClick={handleConfirmImport}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:pointer-events-none text-white rounded-xl text-xs font-semibold flex items-center space-x-2 transition-all shadow-md shadow-emerald-950"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {validCount > 0 && ocUpdateCount > 0
                  ? `Agregar ${validCount} y Actualizar ${ocUpdateCount} OC`
                  : ocUpdateCount > 0
                  ? `Actualizar OC en ${ocUpdateCount} ${ocUpdateCount === 1 ? 'Orden' : 'Órdenes'}`
                  : `Agregar ${validCount} ${validCount === 1 ? 'Nueva Orden' : 'Nuevas Órdenes'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
