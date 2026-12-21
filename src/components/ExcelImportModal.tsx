import React, { useState, useRef, useMemo } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Copy,
  X,
  Sparkles
} from 'lucide-react';
import { ProductionOrder, UserAccount } from '../types';
import {
  parseExcelFile,
  downloadExcelTemplate,
  ParsedRowResult,
  normalizeMatchText,
  isMeaningfulCode,
  clientsMatch
} from '../services/excelService';
import { formatQuantity } from '../utils/numberUtils';

export interface ExistingImportOrderSummary {
  id: string;
  purchaseOrder?: string;
  itemCode?: string;
  jobName?: string;
  client?: string;
  quantity?: number;
  deliveryDate?: string;
  status?: string;
  isModified?: boolean;
}

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: (orders: ProductionOrder[]) => void;
  currentUser?: UserAccount | null;
  existingOrderIds?: string[];
  existingOrders?: ExistingImportOrderSummary[];
}

type RowKind =
  | 'invalid'
  | 'new'
  | 'update_oc'
  | 'duplicate_op_existing'
  | 'duplicate_op_excel'
  | 'repeated_item_excel'
  | 'repeated_item_existing';

interface AnalyzedRowStatus {
  kind: RowKind;
  isValid: boolean;
  isBlockedDuplicate: boolean;
  isRepeatedItem: boolean;
  willUpdateOc: boolean;
  canToggle: boolean;
  defaultIncluded: boolean;
  isIncluded: boolean;
  matchSource?: 'excel' | 'existing';
  matchReasons: string[];
  matchSummary?: string;
  rowNumber: number;
}

const formatStatusLabel = (status?: string): string => {
  switch (status) {
    case 'en_proceso':
      return 'En Proceso';
    case 'en_espera':
      return 'En Espera';
    case 'pausada':
      return 'Pausada';
    case 'finalizada':
      return 'Finalizada';
    case 'entregada':
      return 'Entregada';
    default:
      return status || '';
  }
};

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  onImportSuccess,
  existingOrderIds = [],
  existingOrders = []
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedRowResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'repeated' | 'actionable' | 'errors'>('all');
  const [rowIncludeOverrides, setRowIncludeOverrides] = useState<Record<number, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const existingLookups = useMemo(() => {
    const byOp = new Map<string, ExistingImportOrderSummary>();
    const byCode = new Map<string, ExistingImportOrderSummary[]>();
    const byJobName = new Map<string, ExistingImportOrderSummary[]>();

    existingOrderIds.forEach((id) => {
      const key = normalizeMatchText(id);
      if (key) byOp.set(key, { id });
    });

    existingOrders.forEach((o) => {
      const opKey = normalizeMatchText(o.id);
      if (opKey) byOp.set(opKey, o);

      if (isMeaningfulCode(o.itemCode)) {
        const codeKey = normalizeMatchText(o.itemCode);
        const list = byCode.get(codeKey) || [];
        list.push(o);
        byCode.set(codeKey, list);
      }

      const jobKey = normalizeMatchText(o.jobName);
      if (jobKey) {
        const list = byJobName.get(jobKey) || [];
        list.push(o);
        byJobName.set(jobKey, list);
      }
    });

    return { byOp, byCode, byJobName };
  }, [existingOrderIds, existingOrders]);

  const rowStatuses: AnalyzedRowStatus[] = useMemo(() => {
    const seenOpInBatch = new Map<
      string,
      Array<{ rowNumber: number; id: string; itemCode: string; jobName: string; client: string }>
    >();
    const seenCodeInBatch = new Map<string, { rowNumber: number; id: string; itemCode: string }>();
    const seenJobInBatch = new Map<string, Array<{ rowNumber: number; id: string; client: string }>>();

    const opOccurrenceMap = new Map<string, number>();

    return parsedRows.map((r, idx) => {
      const rowNumber = r.rowNumber ?? idx + 2;

      if (!r.valid || !r.order) {
        return {
          kind: 'invalid',
          isValid: false,
          isBlockedDuplicate: false,
          isRepeatedItem: false,
          willUpdateOc: false,
          canToggle: false,
          defaultIncluded: false,
          isIncluded: false,
          matchReasons: [],
          rowNumber
        };
      }

      const order = r.order;
      const rawTrimmedId = order.id.trim();
      const normOp = normalizeMatchText(rawTrimmedId);
      const normCode = isMeaningfulCode(order.itemCode) ? normalizeMatchText(order.itemCode) : '';
      const normJob = normalizeMatchText(order.jobName);

      // Helper to record item signatures in intra-file maps
      const recordItemInBatch = () => {
        if (normOp) {
          const opList = seenOpInBatch.get(normOp) || [];
          opList.push({
            rowNumber,
            id: order.id,
            itemCode: order.itemCode || '',
            jobName: order.jobName,
            client: order.client
          });
          seenOpInBatch.set(normOp, opList);
        }
        if (normCode && !seenCodeInBatch.has(normCode)) {
          seenCodeInBatch.set(normCode, { rowNumber, id: order.id, itemCode: order.itemCode || '' });
        }
        if (normJob) {
          const list = seenJobInBatch.get(normJob) || [];
          list.push({ rowNumber, id: order.id, client: order.client });
          seenJobInBatch.set(normJob, list);
        }
      };

      // 1. Empty OP cannot be imported reliably
      if (!normOp) {
        return {
          kind: 'duplicate_op_excel',
          isValid: true,
          isBlockedDuplicate: true,
          isRepeatedItem: true,
          willUpdateOc: false,
          canToggle: false,
          defaultIncluded: false,
          isIncluded: false,
          matchSource: 'excel',
          matchReasons: ['OP vacía'],
          matchSummary: 'OP vacía en el archivo',
          rowNumber
        };
      }

      // Calcular ocurrencia en este Excel (1a -> OP, 2a -> OP-2, 3a -> OP-3...)
      const occ = (opOccurrenceMap.get(normOp) || 0) + 1;
      opOccurrenceMap.set(normOp, occ);
      const expectedBaseId = occ === 1 ? rawTrimmedId : `${rawTrimmedId}-${occ}`;
      const expectedNormId = normalizeMatchText(expectedBaseId);
      const prevSameOpList = seenOpInBatch.get(normOp) || [];

      // 2. Si esta ocurrencia (ej. OP o su copia OP-2) YA existe en el sistema: conservar sin modificar
      if (existingLookups.byOp.has(expectedNormId)) {
        const existing = existingLookups.byOp.get(expectedNormId)!;
        recordItemInBatch();

        const defaultIncluded = false;
        const isIncluded = rowIncludeOverrides[idx] ?? defaultIncluded;
        const statusDesc = existing.status ? ` (${formatStatusLabel(existing.status)})` : '';
        return {
          kind: 'duplicate_op_existing',
          isValid: true,
          isBlockedDuplicate: false,
          isRepeatedItem: true,
          willUpdateOc: false,
          canToggle: true,
          defaultIncluded,
          isIncluded,
          matchSource: 'existing',
          matchReasons: [existing.isModified ? 'Orden ya modificada' : 'OP ya registrada'],
          matchSummary: existing.isModified
            ? `Orden ${existing.id} ya modificada en el sistema${statusDesc}; se conserva sin cambios`
            : `OP ${existing.id} ya está registrada en el sistema${statusDesc}; se conserva sin cambios`,
          rowNumber
        };
      }

      // 3. Ocurrencia repetida dentro de este mismo Excel que aún no existe en el sistema -> mantenerla
      if (occ >= 2) {
        const sameItemPrev = prevSameOpList.find((prevItem) => {
          const sameCode = normCode && prevItem.itemCode && normalizeMatchText(prevItem.itemCode) === normCode;
          const sameJobClient =
            normJob &&
            normalizeMatchText(prevItem.jobName) === normJob &&
            clientsMatch(prevItem.client, order.client);
          return Boolean(sameCode || sameJobClient);
        });
        const defaultIncluded = true;
        const isIncluded = rowIncludeOverrides[idx] ?? defaultIncluded;
        recordItemInBatch();

        return {
          kind: 'duplicate_op_excel',
          isValid: true,
          isBlockedDuplicate: false,
          isRepeatedItem: true,
          willUpdateOc: false,
          canToggle: true,
          defaultIncluded,
          isIncluded,
          matchSource: 'excel',
          matchReasons: sameItemPrev
            ? ['OP e Ítem repetidos en Excel']
            : ['OP compartida en Excel'],
          matchSummary: `Se repite con Fila #${prevSameOpList[0]?.rowNumber || rowNumber} en este Excel; se mantiene como ${expectedBaseId}`,
          rowNumber
        };
      }

      // 3. Repeated item within this same Excel file (by itemCode or jobName + client)
      const excelReasons: string[] = [];
      let excelMatchRef: { rowNumber: number; id: string } | undefined;

      if (normCode && seenCodeInBatch.has(normCode)) {
        const prevCode = seenCodeInBatch.get(normCode)!;
        excelReasons.push(`Código ${order.itemCode}`);
        excelMatchRef = { rowNumber: prevCode.rowNumber, id: prevCode.id };
      }

      if (normJob && seenJobInBatch.has(normJob)) {
        const prevJob = seenJobInBatch.get(normJob)!.find((item) => clientsMatch(item.client, order.client));
        if (prevJob) {
          excelReasons.push('Ítem y Cliente');
          if (!excelMatchRef) {
            excelMatchRef = { rowNumber: prevJob.rowNumber, id: prevJob.id };
          }
        }
      }

      // 4. Repeated item against active orders in the system (by itemCode or jobName + client)
      const existingReasons: string[] = [];
      let matchedExistingOrder: ExistingImportOrderSummary | undefined;

      if (normCode && existingLookups.byCode.has(normCode)) {
        const candidates = existingLookups.byCode.get(normCode)!;
        const preferred = candidates.find((c) => clientsMatch(c.client, order.client)) || candidates[0];
        existingReasons.push(`Código ${order.itemCode}`);
        matchedExistingOrder = preferred;
      }

      if (normJob && existingLookups.byJobName.has(normJob)) {
        const candidates = existingLookups.byJobName.get(normJob)!;
        const matched = candidates.find((c) => clientsMatch(c.client, order.client));
        if (matched) {
          existingReasons.push('Ítem y Cliente');
          if (!matchedExistingOrder) {
            matchedExistingOrder = matched;
          }
        }
      }

      // Record current row in intra-file maps for subsequent rows
      recordItemInBatch();

      if (excelMatchRef) {
        const defaultIncluded = true;
        const isIncluded = rowIncludeOverrides[idx] ?? defaultIncluded;
        return {
          kind: 'repeated_item_excel',
          isValid: true,
          isBlockedDuplicate: false,
          isRepeatedItem: true,
          willUpdateOc: false,
          canToggle: true,
          defaultIncluded,
          isIncluded,
          matchSource: 'excel',
          matchReasons: excelReasons,
          matchSummary: `Repite ${excelReasons.join(' + ')} de Fila #${excelMatchRef.rowNumber} (${excelMatchRef.id}) en este Excel`,
          rowNumber
        };
      }

      if (matchedExistingOrder) {
        const defaultIncluded = true;
        const isIncluded = rowIncludeOverrides[idx] ?? defaultIncluded;
        const statusTxt = matchedExistingOrder.status ? ` · ${formatStatusLabel(matchedExistingOrder.status)}` : '';
        return {
          kind: 'repeated_item_existing',
          isValid: true,
          isBlockedDuplicate: false,
          isRepeatedItem: true,
          willUpdateOc: false,
          canToggle: true,
          defaultIncluded,
          isIncluded,
          matchSource: 'existing',
          matchReasons: existingReasons,
          matchSummary: `Repite ${existingReasons.join(' + ')} de orden activa ${matchedExistingOrder.id}${statusTxt}`,
          rowNumber
        };
      }

      return {
        kind: 'new',
        isValid: true,
        isBlockedDuplicate: false,
        isRepeatedItem: false,
        willUpdateOc: false,
        canToggle: false,
        defaultIncluded: true,
        isIncluded: true,
        matchReasons: [],
        rowNumber
      };
    });
  }, [parsedRows, existingLookups, rowIncludeOverrides]);

  const resolvedIds: (string | undefined)[] = useMemo(() => {
    const usedLowerIds = new Set<string>();
    const usedNormIds = new Set<string>();

    existingOrderIds.forEach((id) => {
      const trimmed = id.trim().toLowerCase();
      const norm = normalizeMatchText(id);
      if (trimmed) usedLowerIds.add(trimmed);
      if (norm) usedNormIds.add(norm);
    });
    existingOrders.forEach((o) => {
      const trimmed = o.id.trim().toLowerCase();
      const norm = normalizeMatchText(o.id);
      if (trimmed) usedLowerIds.add(trimmed);
      if (norm) usedNormIds.add(norm);
    });

    return parsedRows.map((r, idx) => {
      const status = rowStatuses[idx];
      if (!r.valid || !r.order || !status?.isIncluded) return undefined;

      const baseId = r.order.id.trim();
      if (status.willUpdateOc) {
        return baseId;
      }

      const baseLower = baseId.toLowerCase();
      const baseNorm = normalizeMatchText(baseId);

      if (!usedLowerIds.has(baseLower) && !usedNormIds.has(baseNorm)) {
        usedLowerIds.add(baseLower);
        usedNormIds.add(baseNorm);
        return baseId;
      }

      let suffix = 2;
      while (suffix < 10000) {
        const suffixStr = `-${suffix}`;
        const trimmedBase = baseId.slice(0, Math.max(1, 128 - suffixStr.length));
        const candidate = `${trimmedBase}${suffixStr}`;
        const candLower = candidate.toLowerCase();
        const candNorm = normalizeMatchText(candidate);
        if (!usedLowerIds.has(candLower) && !usedNormIds.has(candNorm)) {
          usedLowerIds.add(candLower);
          usedNormIds.add(candNorm);
          return candidate;
        }
        suffix++;
      }

      return baseId;
    });
  }, [parsedRows, rowStatuses, existingOrderIds, existingOrders]);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    if (!file.name.match(/\.(xlsx|xls|csv)$/i)) {
      setErrorMsg('Por favor selecciona un archivo Excel (.xlsx, .xls) o CSV válido.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setFileName(file.name);
    setRowIncludeOverrides({});
    setPreviewFilter('all');

    try {
      const allKnownIds = Array.from(
        new Set([...existingOrderIds, ...existingOrders.map((o) => o.id)].filter(Boolean))
      );
      const results = await parseExcelFile(file, allKnownIds);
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

  const ordersToImport = parsedRows
    .map((r, idx) => {
      const status = rowStatuses[idx];
      if (!status?.isIncluded || !r.order) return null;
      const resolvedId = resolvedIds[idx] || r.order.id;
      if (resolvedId === r.order.id) return r.order;

      const nextHistory = r.order.history.map((entry, hIdx) =>
        hIdx === 0
          ? {
              ...entry,
              details: entry.details
                ? `${entry.details} (OP original en Excel: ${r.order!.id} → asignada como ${resolvedId})`
                : `Importada desde Excel con OP ${resolvedId} (OP original: ${r.order!.id})`
            }
          : entry
      );

      return {
        ...r.order,
        id: resolvedId,
        history: nextHistory
      };
    })
    .filter((o): o is ProductionOrder => Boolean(o));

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
    setRowIncludeOverrides({});
    setPreviewFilter('all');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const toggleRowIncluded = (idx: number) => {
    const status = rowStatuses[idx];
    if (!status || !status.canToggle) return;
    setRowIncludeOverrides((prev) => ({
      ...prev,
      [idx]: !status.isIncluded
    }));
  };

  const setAllRepeatedIncluded = (include: boolean) => {
    const next: Record<number, boolean> = { ...rowIncludeOverrides };
    rowStatuses.forEach((s, idx) => {
      if (s.canToggle) {
        next[idx] = include;
      }
    });
    setRowIncludeOverrides(next);
  };

  const newOrdersCount = rowStatuses.filter((s) => s.isValid && s.isIncluded && !s.willUpdateOc).length;
  const ocUpdateCount = rowStatuses.filter((s) => s.isValid && s.willUpdateOc).length;
  const repeatedItemsTotal = rowStatuses.filter((s) => s.isValid && s.isRepeatedItem).length;
  const repeatedInExcelCount = rowStatuses.filter(
    (s) => s.kind === 'duplicate_op_excel' || s.kind === 'repeated_item_excel'
  ).length;
  const repeatedInExistingCount = rowStatuses.filter(
    (s) => s.kind === 'duplicate_op_existing' || s.kind === 'repeated_item_existing'
  ).length;
  const toggleableRepeatedCount = rowStatuses.filter((s) => s.canToggle).length;
  const includedRepeatedCount = rowStatuses.filter((s) => s.canToggle && s.isIncluded).length;
  const skippedCount = rowStatuses.filter((s) => s.isValid && !s.isIncluded).length;
  const invalidCount = rowStatuses.filter((s) => !s.isValid).length;
  const actionableCount = newOrdersCount + ocUpdateCount;

  const visibleEntries = parsedRows
    .map((row, idx) => ({ row, idx, status: rowStatuses[idx] }))
    .filter(({ status }) => {
      if (!status) return false;
      if (previewFilter === 'repeated') return status.isRepeatedItem;
      if (previewFilter === 'actionable') return status.isIncluded;
      if (previewFilter === 'errors') return !status.isValid;
      return true;
    });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                Carga Masiva de Órdenes desde Excel
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Importa planillas y detecta automáticamente OP e ítems repetidos
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5">
          {/* Template Download Card */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 sm:p-4 bg-emerald-950/30 border border-emerald-800/60 rounded-xl gap-3">
            <div>
              <h4 className="text-xs font-bold text-emerald-300 flex items-center space-x-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span>Plantilla oficial para carga de órdenes</span>
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                Columnas: <strong className="text-white">CÓDIGO ÍTEM, OC, OP, CLIENTE, ÍTEM, SALDO, MATERIAL, PROCESOS, ACABADOS, FECHA DE ENTREGA</strong>.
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
              className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition-all ${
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
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-slate-800/80 text-emerald-400 flex items-center justify-center mx-auto mb-3 shadow">
                <Upload className="w-6 h-6 sm:w-7 sm:h-7" />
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
              {/* File Summary Card */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                <div className="flex items-center space-x-3 min-w-0">
                  <FileSpreadsheet className="w-6 h-6 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{fileName}</div>
                    <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
                      <span className="text-emerald-400 font-bold">{newOrdersCount} nuevas para agregar</span>
                      {ocUpdateCount > 0 && (
                        <span className="text-indigo-300 font-bold">· {ocUpdateCount} completarán OC</span>
                      )}
                      {repeatedItemsTotal > 0 && (
                        <span className="text-amber-300 font-bold">
                          · {repeatedItemsTotal} {repeatedItemsTotal === 1 ? 'ítem/OP repetido' : 'ítems/OPs repetidos'}
                        </span>
                      )}
                      {skippedCount > 0 && (
                        <span className="text-slate-400">({skippedCount} se omiten)</span>
                      )}
                      {invalidCount > 0 && <span className="text-rose-400">· {invalidCount} con error</span>}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1 rounded-lg hover:bg-slate-900 self-end sm:self-center shrink-0"
                >
                  Cambiar archivo
                </button>
              </div>

              {/* Repeated Items Detection Alert Banner */}
              {repeatedItemsTotal > 0 && (
                <div className="p-3.5 bg-amber-950/35 border border-amber-700/60 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start space-x-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-0.5">
                      <div className="font-bold text-amber-200">
                        Se {repeatedItemsTotal === 1 ? 'detectó 1 ítem repetido' : `detectaron ${repeatedItemsTotal} ítems repetidos`} (por OP, Código de Ítem o Ítem + Cliente)
                      </div>
                      <p className="text-[11px] text-amber-200/80">
                        {repeatedInExcelCount > 0 && `${repeatedInExcelCount} repetido(s) dentro del mismo Excel (se mantienen con sufijo único)`}
                        {repeatedInExcelCount > 0 && repeatedInExistingCount > 0 && ' · '}
                        {repeatedInExistingCount > 0 && `${repeatedInExistingCount} ya registrado(s) o modificado(s) (se conservan sin cambios)`}
                        {'. '}
                        Al volver a subir el archivo solo se agregan las órdenes nuevas; las existentes y modificadas no se alteran.
                      </p>
                    </div>
                  </div>
                  {toggleableRepeatedCount > 0 && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAllRepeatedIncluded(false)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                          includedRepeatedCount === 0
                            ? 'bg-amber-600/30 border-amber-500 text-amber-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        Omitir repetidos
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllRepeatedIncluded(true)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                          includedRepeatedCount === toggleableRepeatedCount
                            ? 'bg-emerald-600/30 border-emerald-500 text-emerald-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        Incluir todos ({toggleableRepeatedCount})
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Filter Tabs + Table Header */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Vista Previa ({visibleEntries.length} de {parsedRows.length} filas)
                  </h4>
                  <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPreviewFilter('all')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                        previewFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Todas ({parsedRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewFilter('actionable')}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                        previewFilter === 'actionable'
                          ? 'bg-emerald-700/80 text-white'
                          : 'text-slate-400 hover:text-emerald-300'
                      }`}
                    >
                      A cargar ({actionableCount})
                    </button>
                    {repeatedItemsTotal > 0 && (
                      <button
                        type="button"
                        onClick={() => setPreviewFilter('repeated')}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          previewFilter === 'repeated'
                            ? 'bg-amber-600/80 text-white'
                            : 'text-amber-300/80 hover:text-amber-200'
                        }`}
                      >
                        Repetidos ({repeatedItemsTotal})
                      </button>
                    )}
                    {invalidCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setPreviewFilter('errors')}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          previewFilter === 'errors'
                            ? 'bg-rose-700/80 text-white'
                            : 'text-rose-300/80 hover:text-rose-200'
                        }`}
                      >
                        Errores ({invalidCount})
                      </button>
                    )}
                  </div>
                </div>

                <div className="border border-slate-800 rounded-xl overflow-x-auto max-h-[38vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[860px]">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-slate-950 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="py-2.5 px-3">Fila</th>
                        <th className="py-2.5 px-3">Estado / Detección</th>
                        <th className="py-2.5 px-3">Cód. Ítem</th>
                        <th className="py-2.5 px-3">OC</th>
                        <th className="py-2.5 px-3">OP</th>
                        <th className="py-2.5 px-3">Cliente</th>
                        <th className="py-2.5 px-3">Ítem</th>
                        <th className="py-2.5 px-3">Saldo</th>
                        <th className="py-2.5 px-3">Material</th>
                        <th className="py-2.5 px-3">Fecha Entrega</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {visibleEntries.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-8 text-center text-slate-400 text-xs">
                            No hay filas en esta categoría.
                          </td>
                        </tr>
                      ) : (
                        visibleEntries.map(({ row, idx, status }) => {
                          const isRepeatVisual = status.isRepeatedItem;
                          return (
                            <tr
                              key={idx}
                              className={
                                !row.valid
                                  ? 'bg-rose-950/20 text-rose-300'
                                  : status.willUpdateOc
                                  ? 'bg-indigo-950/25'
                                  : isRepeatVisual && !status.isIncluded
                                  ? 'bg-amber-950/15 text-slate-300'
                                  : isRepeatVisual && status.isIncluded
                                  ? 'bg-emerald-950/20'
                                  : 'bg-slate-900/40'
                              }
                            >
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                #{status.rowNumber}
                              </td>
                              <td className="py-2 px-3 min-w-[210px]">
                                {!row.valid ? (
                                  <div>
                                    <span
                                      className="inline-flex items-center space-x-1 text-rose-400 text-[10px] font-bold"
                                      title={row.errors.join(', ')}
                                    >
                                      <AlertCircle className="w-3 h-3" />
                                      <span>Error: {row.errors[0] || 'Inválida'}</span>
                                    </span>
                                  </div>
                                ) : status.willUpdateOc ? (
                                  <div>
                                    <span
                                      className="inline-flex items-center space-x-1 text-indigo-300 bg-indigo-950/60 border border-indigo-800/70 px-1.5 py-0.5 rounded text-[10px] font-bold"
                                      title={status.matchSummary}
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Actualiza OC</span>
                                    </span>
                                    {status.matchSummary && (
                                      <div className="text-[10px] text-indigo-300/80 mt-0.5 leading-tight">
                                        {status.matchSummary}
                                      </div>
                                    )}
                                  </div>
                                ) : status.kind === 'duplicate_op_excel' || status.kind === 'duplicate_op_existing' ? (
                                  <div className="space-y-1">
                                    {status.canToggle ? (
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                          <input
                                            type="checkbox"
                                            checked={status.isIncluded}
                                            onChange={() => toggleRowIncluded(idx)}
                                            className="rounded border-amber-600 bg-slate-950 text-emerald-500 focus:ring-emerald-500/40"
                                            title="Marcar para incluir esta orden con sufijo único"
                                          />
                                          <span
                                            className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                              status.isIncluded
                                                ? 'text-emerald-100 bg-emerald-950/70 border-emerald-600/80'
                                                : 'text-amber-200 bg-amber-950/50 border-amber-800/60'
                                            }`}
                                          >
                                            <Copy className="w-3 h-3 shrink-0" />
                                            <span>
                                              {status.kind === 'duplicate_op_excel'
                                                ? status.isIncluded
                                                  ? 'OP repetida en Excel · Se mantiene'
                                                  : 'OP repetida en Excel (omitida)'
                                                : status.isIncluded
                                                ? 'OP existente · Se cargará copia'
                                                : 'Ya registrada / modificada (se conserva)'}
                                            </span>
                                          </span>
                                        </label>
                                      </div>
                                    ) : (
                                      <span
                                        className="inline-flex items-center space-x-1 text-amber-300 bg-amber-950/50 border border-amber-800/60 px-1.5 py-0.5 rounded text-[10px] font-bold"
                                        title={status.matchSummary}
                                      >
                                        <Copy className="w-3 h-3" />
                                        <span>OP vacía (se omite)</span>
                                      </span>
                                    )}
                                    {status.matchSummary && (
                                      <div className="text-[10px] text-amber-300/80 leading-tight">
                                        {status.matchSummary}
                                      </div>
                                    )}
                                  </div>
                                ) : status.kind === 'repeated_item_excel' || status.kind === 'repeated_item_existing' ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          checked={status.isIncluded}
                                          onChange={() => toggleRowIncluded(idx)}
                                          className="rounded border-amber-600 bg-slate-950 text-emerald-500 focus:ring-emerald-500/40"
                                          title="Marcar para importar de todos modos con esta OP"
                                        />
                                        <span
                                          className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                            status.isIncluded
                                              ? 'text-amber-100 bg-amber-950/75 border-amber-600/80'
                                              : 'text-slate-300 bg-slate-900 border-slate-700'
                                          }`}
                                        >
                                          <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                                          <span>
                                            {status.kind === 'repeated_item_excel'
                                              ? status.isIncluded
                                                ? 'Ítem repetido en Excel · Se cargará'
                                                : 'Ítem repetido en Excel (se omite)'
                                              : status.isIncluded
                                              ? 'Ítem ya registrado · Se cargará'
                                              : 'Ítem ya registrado (se omite)'}
                                          </span>
                                        </span>
                                      </label>
                                    </div>
                                    {status.matchSummary && (
                                      <div className="text-[10px] text-amber-300/85 leading-tight">
                                        {status.matchSummary}
                                      </div>
                                    )}
                                  </div>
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
                                <div>{row.order?.id || '—'}</div>
                                {status.isIncluded &&
                                  resolvedIds[idx] &&
                                  row.order?.id &&
                                  resolvedIds[idx] !== row.order.id && (
                                    <div className="text-[10px] text-emerald-400 font-semibold">
                                      → {resolvedIds[idx]}
                                    </div>
                                  )}
                              </td>
                              <td className="py-2 px-3 font-medium text-white truncate max-w-[140px]">
                                {row.order?.client || '—'}
                              </td>
                              <td className="py-2 px-3 text-slate-200 font-medium truncate max-w-[180px]" title={row.order?.jobName}>
                                {row.order?.jobName || '—'}
                              </td>
                              <td className="py-2 px-3 font-mono text-cyan-300 font-bold whitespace-nowrap">
                                {row.order?.quantity !== undefined ? formatQuantity(row.order.quantity) : '—'}
                              </td>
                              <td className="py-2 px-3 text-slate-300 text-[11px] truncate max-w-[140px]">
                                {row.order?.paper || '—'}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap font-bold">
                                {row.order?.deliveryDate ? new Date(row.order.deliveryDate).toLocaleDateString() : '—'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-950/90 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {parsedRows.length > 0 && (
              <span>
                {actionableCount > 0
                  ? 'Se respetarán todas las órdenes existentes o ya modificadas sin alterarlas, y se mantendrán las repetidas del Excel.'
                  : 'No hay órdenes nuevas para agregar (las órdenes ya existentes y modificadas se conservan sin cambios).'}
              </span>
            )}
          </div>
          <div className="flex items-center justify-end space-x-3 shrink-0">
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
                {newOrdersCount > 0 && ocUpdateCount > 0
                  ? `Agregar ${newOrdersCount} y Actualizar ${ocUpdateCount} OC`
                  : ocUpdateCount > 0
                  ? `Actualizar OC en ${ocUpdateCount} ${ocUpdateCount === 1 ? 'Orden' : 'Órdenes'}`
                  : `Agregar ${newOrdersCount} ${newOrdersCount === 1 ? 'Nueva Orden' : 'Nuevas Órdenes'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
