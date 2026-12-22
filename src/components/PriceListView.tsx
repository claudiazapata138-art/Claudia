import React, { useState, useMemo, useRef } from 'react';
import {
  DollarSign,
  FileSpreadsheet,
  Download,
  Upload,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calendar,
  Layers,
  ArrowUpDown,
  Tag,
  Edit2,
  Check,
  X,
  Plus,
  RefreshCw,
  Sparkles,
  ChevronDown,
  Eye,
  Scissors,
  Link2,
  Sun,
  Shield,
  CircleDot,
  Slice,
  ClipboardCheck,
  Truck
} from 'lucide-react';
import { ProductionOrder, OrderOverallStatus, UserAccount } from '../types';
import {
  downloadPriceListTemplate,
  exportPriceListToExcel,
  parsePriceListExcel,
  ParsedPriceItem
} from '../services/excelService';
import { getUserPermissions } from '../utils/permissions';
import { formatQuantity } from '../utils/numberUtils';

interface PriceListViewProps {
  orders: ProductionOrder[];
  currentUser?: UserAccount | null;
  onImportPrices: (items: ParsedPriceItem[]) => void;
  onUpdatePrice: (orderId: string, totalPrice: number, unitPrice?: number, currency?: string) => void;
  onUpdateStatus?: (orderId: string, status: OrderOverallStatus) => void;
  onOpenOrderModal?: (order: ProductionOrder) => void;
}

export const PriceListView: React.FC<PriceListViewProps> = ({
  orders,
  currentUser,
  onImportPrices,
  onUpdatePrice,
  onUpdateStatus,
  onOpenOrderModal
}) => {
  const perms = getUserPermissions(currentUser);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'price_desc' | 'price_asc' | 'delivery' | 'item'>('delivery');

  // Excel upload preview modal state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState<{
    fileName: string;
    items: ParsedPriceItem[];
    invalidCount: number;
  } | null>(null);
  const [skipDuplicateInFile, setSkipDuplicateInFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Inline editing state
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState<string>('');
  const [editUnitPrice, setEditUnitPrice] = useState<string>('');
  const [editCurrency, setEditCurrency] = useState<string>('$');

  // Status dropdown state
  const [openStatusMenuId, setOpenStatusMenuId] = useState<string | null>(null);

  // Active orders (una vez marcado como entregado se retira de Lista de Órdenes y Total)
  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'entregada'),
    [orders]
  );

  // Financial statistics
  const metrics = useMemo(() => {
    let totalPortfolio = 0;
    let itemsWithPriceCount = 0;

    activeOrders.forEach((o) => {
      const p = o.totalPrice || 0;
      if (o.totalPrice !== undefined && o.totalPrice > 0) {
        itemsWithPriceCount++;
      }
      totalPortfolio += p;
    });

    return {
      totalPortfolio,
      itemsWithPriceCount,
      totalOrders: activeOrders.length
    };
  }, [activeOrders]);

  // Filtered and sorted orders
  const filteredOrders = useMemo(() => {
    return activeOrders
      .filter((o) => {
        // Search term
        if (searchTerm.trim()) {
          const term = searchTerm.toLowerCase();
          const matchCode = o.itemCode && o.itemCode.toLowerCase().includes(term);
          const matchProduct = o.jobName.toLowerCase().includes(term) || o.productType.toLowerCase().includes(term);
          const matchClient = o.client.toLowerCase().includes(term);
          const matchId = o.id.toLowerCase().includes(term);
          if (!matchCode && !matchProduct && !matchClient && !matchId) return false;
        }

        // Status filter
        if (statusFilter !== 'all') {
          if (statusFilter === 'completadas') {
            if (o.status !== 'finalizada') return false;
          } else if (o.status !== statusFilter) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price_desc') {
          return (b.totalPrice || 0) - (a.totalPrice || 0);
        }
        if (sortBy === 'price_asc') {
          return (a.totalPrice || 0) - (b.totalPrice || 0);
        }
        if (sortBy === 'item') {
          const itemA = a.itemCode || a.jobName;
          const itemB = b.itemCode || b.jobName;
          return itemA.localeCompare(itemB);
        }
        // default: delivery date
        return new Date(a.deliveryDate).getTime() - new Date(b.deliveryDate).getTime();
      });
  }, [activeOrders, searchTerm, statusFilter, sortBy]);

  // Handle Excel upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.match(/\.(xlsx|xls|csv)$/i)) {
      setUploadError('Por favor selecciona un archivo Excel (.xlsx, .xls) o CSV válido.');
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    try {
      const result = await parsePriceListExcel(file, orders);
      if (result.validRows.length === 0) {
        setUploadError('No se encontraron filas con datos de precios válidos en el archivo.');
      } else {
        setSkipDuplicateInFile(false);
        setUploadedPreview({
          fileName: file.name,
          items: result.validRows,
          invalidCount: result.invalidRowsCount
        });
      }
    } catch (err: any) {
      setUploadError(err.message || 'Error al procesar el archivo Excel.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const duplicateInFileCount = useMemo(
    () => uploadedPreview?.items.filter((it) => it.duplicateInFile && !it.skipExisting).length || 0,
    [uploadedPreview]
  );

  const skippedExistingCount = useMemo(
    () => uploadedPreview?.items.filter((it) => it.skipExisting).length || 0,
    [uploadedPreview]
  );

  const itemsToApply = useMemo(() => {
    if (!uploadedPreview) return [];
    return uploadedPreview.items.filter((it) => {
      if (it.skipExisting) return false;
      if (skipDuplicateInFile && it.duplicateInFile) return false;
      return true;
    });
  }, [uploadedPreview, skipDuplicateInFile]);

  // Confirm Excel import
  const handleConfirmImport = () => {
    if (!uploadedPreview || itemsToApply.length === 0) return;
    onImportPrices(itemsToApply);
    setUploadedPreview(null);
  };

  // Inline price edit triggers
  const startEditingPrice = (order: ProductionOrder) => {
    setEditingOrderId(order.id);
    setEditPrice(order.totalPrice !== undefined ? String(order.totalPrice) : '');
    setEditUnitPrice('');
    setEditCurrency(order.currency === 'S/' ? '$' : (order.currency || '$'));
  };

  const saveEditingPrice = (orderId: string, order: ProductionOrder) => {
    const parsedTotal = parseFloat(editPrice);
    if (isNaN(parsedTotal) || parsedTotal < 0) {
      setEditingOrderId(null);
      return;
    }
    onUpdatePrice(orderId, parsedTotal, undefined, editCurrency);
    setEditingOrderId(null);
  };

  // Format currency helper (standardized in USD $)
  const formatMoney = (val?: number, currency: string = '$') => {
    const curr = currency === 'S/' ? '$' : (currency || '$');
    if (val === undefined || val === null) return `${curr} 0.00`;
    return `${curr} ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Status badge styling helper
  const renderStatusBadge = (status: OrderOverallStatus) => {
    switch (status) {
      case 'en_proceso':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-cyan-950/80 text-cyan-300 border border-cyan-800/80">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            En Proceso
          </span>
        );
      case 'en_espera':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-950/80 text-amber-300 border border-amber-800/80">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            En Espera
          </span>
        );
      case 'finalizada':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-950/80 text-emerald-300 border border-emerald-800/80">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Finalizada
          </span>
        );
      case 'entregada':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-indigo-950/80 text-indigo-300 border border-indigo-800/80">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
            Entregada
          </span>
        );
      case 'pausada':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-950/80 text-rose-300 border border-rose-800/80">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            Pausada
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-slate-800 text-slate-300">
            {status}
          </span>
        );
    }
  };

  // Render active finishing action button status badges (from Acabados)
  const renderActionBadges = (order: ProductionOrder) => {
    const badges: React.ReactNode[] = [];

    if (order.inRevision) {
      badges.push(
        <span
          key="inRevision"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-amber-200 bg-amber-950/90 border border-amber-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inRevisionAt
              ? `Marcado por ${order.inRevisionBy || 'Acabados'} el ${new Date(order.inRevisionAt).toLocaleString()}`
              : 'En Revisión'
          }
        >
          <Eye className="w-2.5 h-2.5 text-amber-300 shrink-0" />
          <span>En Revisión</span>
        </span>
      );
    }
    if (order.inDieCut) {
      badges.push(
        <span
          key="inDieCut"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-indigo-200 bg-indigo-950/90 border border-indigo-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inDieCutAt
              ? `Marcado por ${order.inDieCutBy || 'Acabados'} el ${new Date(order.inDieCutAt).toLocaleString()}`
              : 'En Troquelado'
          }
        >
          <Scissors className="w-2.5 h-2.5 text-indigo-300 shrink-0" />
          <span>En Troquelado</span>
        </span>
      );
    }
    if (order.inThreading) {
      badges.push(
        <span
          key="inThreading"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-fuchsia-200 bg-fuchsia-950/90 border border-fuchsia-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inThreadingAt
              ? `Marcado por ${order.inThreadingBy || 'Acabados'} el ${new Date(order.inThreadingAt).toLocaleString()}`
              : 'En Enhebrado'
          }
        >
          <Link2 className="w-2.5 h-2.5 text-fuchsia-300 shrink-0" />
          <span>En Enhebrado</span>
        </span>
      );
    }
    if (order.inMounting) {
      badges.push(
        <span
          key="inMounting"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-teal-200 bg-teal-950/90 border border-teal-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inMountingAt
              ? `Marcado por ${order.inMountingBy || 'Acabados'} el ${new Date(order.inMountingAt).toLocaleString()}`
              : 'En Contraplacado'
          }
        >
          <Layers className="w-2.5 h-2.5 text-teal-300 shrink-0" />
          <span>En Contraplacado</span>
        </span>
      );
    }
    if (order.inSpotUv) {
      badges.push(
        <span
          key="inSpotUv"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-lime-200 bg-lime-950/90 border border-lime-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inSpotUvAt
              ? `Marcado por ${order.inSpotUvBy || 'Acabados'} el ${new Date(order.inSpotUvAt).toLocaleString()}`
              : 'En UV Sectorizado'
          }
        >
          <Sun className="w-2.5 h-2.5 text-lime-300 shrink-0" />
          <span>En UV Sectorizado</span>
        </span>
      );
    }
    if (order.inLaminating) {
      badges.push(
        <span
          key="inLaminating"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-orange-200 bg-orange-950/90 border border-orange-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inLaminatingAt
              ? `Marcado por ${order.inLaminatingBy || 'Acabados'} el ${new Date(order.inLaminatingAt).toLocaleString()}`
              : 'En Plastificado'
          }
        >
          <Shield className="w-2.5 h-2.5 text-orange-300 shrink-0" />
          <span>En Plastificado</span>
        </span>
      );
    }
    if (order.inFoils) {
      badges.push(
        <span
          key="inFoils"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-yellow-200 bg-yellow-950/90 border border-yellow-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inFoilsAt
              ? `Marcado por ${order.inFoilsBy || 'Acabados'} el ${new Date(order.inFoilsAt).toLocaleString()}`
              : 'En Foils'
          }
        >
          <Sparkles className="w-2.5 h-2.5 text-yellow-300 shrink-0" />
          <span>En Foils</span>
        </span>
      );
    }
    if (order.inPerforation) {
      badges.push(
        <span
          key="inPerforation"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-rose-200 bg-rose-950/90 border border-rose-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inPerforationAt
              ? `Marcado por ${order.inPerforationBy || 'Acabados'} el ${new Date(order.inPerforationAt).toLocaleString()}`
              : 'En Perforación'
          }
        >
          <CircleDot className="w-2.5 h-2.5 text-rose-300 shrink-0" />
          <span>En Perforación</span>
        </span>
      );
    }
    if (order.inCutting) {
      badges.push(
        <span
          key="inCutting"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-emerald-200 bg-emerald-950/90 border border-emerald-500/80 px-1.5 py-0.5 rounded"
          title={
            order.inCuttingAt
              ? `Marcado por ${order.inCuttingBy || 'Acabados'} el ${new Date(order.inCuttingAt).toLocaleString()}`
              : 'En Corte'
          }
        >
          <Slice className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
          <span>En Corte</span>
        </span>
      );
    }
    if (order.readyForAudit) {
      badges.push(
        <span
          key="readyForAudit"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-violet-200 bg-violet-950/90 border border-violet-600/80 px-1.5 py-0.5 rounded"
          title={
            order.readyForAuditAt
              ? `Marcado por ${order.readyForAuditBy || 'Acabados'} el ${new Date(order.readyForAuditAt).toLocaleString()}`
              : 'Listo para Auditoría'
          }
        >
          <ClipboardCheck className="w-2.5 h-2.5 text-violet-300 shrink-0" />
          <span>Listo Auditoría</span>
        </span>
      );
    }
    if (order.readyForDelivery) {
      badges.push(
        <span
          key="readyForDelivery"
          className="inline-flex items-center space-x-1 text-[9px] font-bold uppercase tracking-wider text-sky-200 bg-sky-950/90 border border-sky-500/80 px-1.5 py-0.5 rounded"
          title={
            order.readyForDeliveryAt
              ? `Marcado por ${order.readyForDeliveryBy || 'Acabados'} el ${new Date(order.readyForDeliveryAt).toLocaleString()}`
              : 'Listo por Entregar'
          }
        >
          <Truck className="w-2.5 h-2.5 text-sky-300 shrink-0" />
          <span>Listo por Entregar</span>
        </span>
      );
    }

    return badges;
  };

  // Delivery date helper
  const getDeliveryInfo = (deliveryDateStr: string) => {
    const delivery = new Date(deliveryDateStr);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const deliveryDay = new Date(delivery.getFullYear(), delivery.getMonth(), delivery.getDate());

    const diffMs = deliveryDay.getTime() - today.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    const formattedDate = delivery.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });

    let urgencyTag: React.ReactNode = null;
    if (diffDays < 0) {
      urgencyTag = (
        <span className="text-[10px] font-bold text-rose-400 flex items-center gap-0.5">
          <AlertTriangle className="w-3 h-3 text-rose-400" />
          Atrasada ({Math.abs(diffDays)}d)
        </span>
      );
    } else if (diffDays === 0) {
      urgencyTag = (
        <span className="text-[10px] font-bold text-amber-400 flex items-center gap-0.5">
          <Clock className="w-3 h-3 text-amber-400" />
          Vence Hoy
        </span>
      );
    } else if (diffDays === 1) {
      urgencyTag = <span className="text-[10px] font-medium text-amber-300">Mañana</span>;
    } else if (diffDays <= 3) {
      urgencyTag = <span className="text-[10px] font-medium text-slate-400">En {diffDays} días</span>;
    }

    return { formattedDate, urgencyTag };
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Action Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-cyan-600 flex items-center justify-center shadow-lg shadow-emerald-950/40">
                <DollarSign className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  <span>Total</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                    Cargada por Excel
                  </span>
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Visualización y control comercial: Estado, Fecha de Entrega, Ítem y Total.
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Hidden Excel File Input */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".xlsx,.xls,.csv"
              className="hidden"
            />

            {/* Cargar Excel Button */}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50 transition-all cursor-pointer disabled:opacity-50"
              title="Cargar o actualizar totales desde archivo Excel (.xlsx, .csv)"
            >
              {isUploading ? (
                <RefreshCw className="w-4 h-4 animate-spin text-white" />
              ) : (
                <Upload className="w-4 h-4 text-white" />
              )}
              <span>Cargar Excel de Total</span>
            </button>

            {/* Descargar Plantilla Button */}
            <button
              onClick={downloadPriceListTemplate}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              title="Descargar plantilla de Excel oficial para importar o actualizar totales"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Plantilla Excel</span>
            </button>

            {/* Exportar Button */}
            <button
              onClick={() => exportPriceListToExcel(filteredOrders)}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              title="Exportar esta lista de Total con sus estados y fechas a Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Exportar (.xlsx)</span>
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="mt-4 p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-300 text-xs flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{uploadError}</span>
            </div>
            <button
              onClick={() => setUploadError(null)}
              className="text-rose-400 hover:text-rose-200 text-xs ml-2"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      {/* Financial KPI Summary Card: Total Cartera Facturación */}
      <div className="bg-slate-900 border border-slate-800/80 rounded-xl p-4 shadow-sm hover:border-slate-700 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-950/80 border border-emerald-800/80 flex items-center justify-center text-emerald-400 shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
              Total Cartera Facturación
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-400 tracking-tight font-mono">
              {formatMoney(metrics.totalPortfolio)}
            </div>
          </div>
        </div>
        <div className="text-xs text-slate-400 sm:text-right bg-slate-950/60 px-3.5 py-2 rounded-lg border border-slate-800">
          <span className="font-bold text-white">{metrics.itemsWithPriceCount}</span> de{' '}
          <span className="font-bold text-white">{metrics.totalOrders}</span> órdenes cotizadas
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-slate-900/60 border border-slate-800/80 p-3 rounded-xl">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por Código Ítem (SKU), Ítem, Cliente o N° OP..."
            className="w-full pl-9 pr-8 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Segmented Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status selector */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'en_proceso', label: 'En Proceso' },
              { id: 'en_espera', label: 'En Espera' },
              { id: 'completadas', label: 'Finalizadas' }
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all ${
                  statusFilter === f.id
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Sort Selector */}
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-slate-950 border border-slate-800 text-slate-200 py-1.5 px-2 rounded-lg text-xs focus:outline-none focus:border-cyan-500"
            >
              <option value="delivery">Fecha de Entrega (Próxima)</option>
              <option value="price_desc">Mayor Total</option>
              <option value="price_asc">Menor Total</option>
              <option value="item">Código / Nombre Ítem</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Table: ESTADO, FECHA DE ENTREGA, ITEM, PRECIO TOTAL */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        {/* Mobile Card View (< md) */}
        <div className="md:hidden divide-y divide-slate-800/70">
          {filteredOrders.length === 0 ? (
            <div className="py-10 px-4 text-center text-slate-400">
              <DollarSign className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              <p className="font-semibold text-slate-300 text-sm">No se encontraron órdenes ni ítems</p>
              <p className="text-xs text-slate-500 mt-1">
                Carga un archivo Excel de precios o ajusta los filtros de búsqueda.
              </p>
            </div>
          ) : (
            filteredOrders.map((order) => {
              const deliveryInfo = getDeliveryInfo(order.deliveryDate);
              const isEditingThis = editingOrderId === order.id;
              const actionBadges = renderActionBadges(order);

              return (
                <div key={order.id} className="p-3 space-y-2.5 text-xs">
                  {/* Top Row: Status + Delivery Date */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="relative inline-block">
                      {perms.canEditOrders && onUpdateStatus ? (
                        <button
                          onClick={() =>
                            setOpenStatusMenuId(openStatusMenuId === order.id ? null : order.id)
                          }
                          className="inline-flex items-center gap-1 cursor-pointer"
                        >
                          {renderStatusBadge(order.status)}
                          <ChevronDown className="w-3 h-3 text-slate-400" />
                        </button>
                      ) : (
                        renderStatusBadge(order.status)
                      )}

                      {openStatusMenuId === order.id && onUpdateStatus && (
                        <div className="absolute left-0 mt-1.5 w-44 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl py-1 z-30">
                          {(
                            [
                              { id: 'en_espera', label: 'En Espera' },
                              { id: 'en_proceso', label: 'En Proceso' },
                              { id: 'pausada', label: 'Pausada' },
                              { id: 'finalizada', label: 'Finalizada' },
                              { id: 'entregada', label: 'Entregada (retirar)' }
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              onClick={() => {
                                onUpdateStatus(order.id, st.id);
                                setOpenStatusMenuId(null);
                              }}
                              title={
                                st.id === 'entregada'
                                  ? 'Marcar como Entregada y quitar de Lista de Órdenes y Total'
                                  : undefined
                              }
                              className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 flex items-center justify-between ${
                                order.status === st.id
                                  ? 'text-cyan-400 font-bold bg-slate-800/60'
                                  : st.id === 'entregada'
                                  ? 'text-indigo-300 hover:text-indigo-200'
                                  : 'text-slate-300'
                              }`}
                            >
                              <span>{st.label}</span>
                              {order.status === st.id && <Check className="w-3 h-3 text-cyan-400" />}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="text-right tabular-nums">
                      <div className="flex items-center justify-end space-x-1 font-semibold text-slate-200">
                        <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{deliveryInfo.formattedDate}</span>
                      </div>
                      {deliveryInfo.urgencyTag && <div className="mt-0.5 flex justify-end">{deliveryInfo.urgencyTag}</div>}
                    </div>
                  </div>

                  {/* Active finishing action status badges */}
                  {actionBadges.length > 0 && (
                    <div className="flex flex-wrap gap-1">{actionBadges}</div>
                  )}

                  {/* Item Info */}
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {order.itemCode ? (
                        <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                          {order.itemCode}
                        </span>
                      ) : (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-800/60 text-slate-400 border border-slate-800">
                          S/C
                        </span>
                      )}
                      <span className="font-bold text-slate-100 text-sm">
                        {order.jobName || order.productType}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap mt-1">
                      <span className="text-slate-300 font-medium">{order.client}</span>
                      <span>·</span>
                      <span className="font-mono">{order.id}</span>
                      <span>·</span>
                      <span className="tabular-nums">Saldo: {formatQuantity(order.quantity)}</span>
                    </div>
                  </div>

                  {/* Price & Action */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                    {isEditingThis ? (
                      <div className="flex items-center space-x-1 flex-1">
                        <select
                          value={editCurrency}
                          onChange={(e) => setEditCurrency(e.target.value)}
                          className="bg-slate-950 border border-slate-700 text-slate-200 text-xs py-1 px-1 rounded"
                        >
                          <option value="$">$</option>
                          <option value="S/">S/</option>
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          placeholder="Total"
                          className="w-24 bg-slate-950 border border-cyan-500 text-right px-2 py-1 rounded text-xs text-white focus:outline-none"
                          autoFocus
                        />
                        <button
                          onClick={() => saveEditingPrice(order.id, order)}
                          className="p-1.5 rounded bg-emerald-600 text-white"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setEditingOrderId(null)}
                          className="p-1.5 rounded bg-slate-800 text-slate-300"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="font-extrabold text-base text-emerald-400 tracking-tight font-mono tabular-nums">
                        {formatMoney(order.totalPrice, order.currency)}
                      </div>
                    )}

                    <div className="flex items-center space-x-1.5">
                      {perms.canEditOrders && !isEditingThis && (
                        <button
                          onClick={() => startEditingPrice(order)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 bg-slate-800/80"
                          title="Editar precio rápido"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onOpenOrderModal && (
                        <button
                          onClick={() => onOpenOrderModal(order)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700"
                        >
                          Ver OP
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 uppercase tracking-wider text-[11px] font-bold">
                {/* 1. ESTADO */}
                <th className="py-3.5 px-4 w-48">Estado</th>

                {/* 2. FECHA DE ENTREGA */}
                <th className="py-3.5 px-4 w-48">Fecha de Entrega</th>

                {/* 3. ITEM */}
                <th className="py-3.5 px-4">Ítem</th>

                {/* 4. TOTAL */}
                <th className="py-3.5 px-4 text-right w-56">Total</th>

                {/* ACCIONES */}
                <th className="py-3.5 px-4 text-center w-24">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <DollarSign className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                    <p className="font-semibold text-slate-300">No se encontraron órdenes ni ítems</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Carga un archivo Excel de precios o ajusta los filtros de búsqueda.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const deliveryInfo = getDeliveryInfo(order.deliveryDate);
                  const isEditingThis = editingOrderId === order.id;
                  const actionBadges = renderActionBadges(order);

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-800/40 transition-colors group"
                    >
                      {/* 1. ESTADO */}
                      <td className="py-3.5 px-4 align-middle">
                        <div className="relative inline-block">
                          {perms.canEditOrders && onUpdateStatus ? (
                            <button
                              onClick={() =>
                                setOpenStatusMenuId(openStatusMenuId === order.id ? null : order.id)
                              }
                              className="inline-flex items-center gap-1 group/btn cursor-pointer"
                              title="Haz clic para cambiar de estado"
                            >
                              {renderStatusBadge(order.status)}
                              <ChevronDown className="w-3 h-3 text-slate-400 group-hover/btn:text-slate-200 transition-colors" />
                            </button>
                          ) : (
                            renderStatusBadge(order.status)
                          )}

                          {/* Quick Status Dropdown Menu */}
                          {openStatusMenuId === order.id && onUpdateStatus && (
                            <div className="absolute left-0 mt-1.5 w-44 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl py-1 z-30 animate-in fade-in-50 zoom-in-95">
                              {(
                                [
                                  { id: 'en_espera', label: 'En Espera' },
                                  { id: 'en_proceso', label: 'En Proceso' },
                                  { id: 'pausada', label: 'Pausada' },
                                  { id: 'finalizada', label: 'Finalizada' },
                                  { id: 'entregada', label: 'Entregada (retirar)' }
                                ] as const
                              ).map((st) => (
                                <button
                                  key={st.id}
                                  onClick={() => {
                                    onUpdateStatus(order.id, st.id);
                                    setOpenStatusMenuId(null);
                                  }}
                                  title={
                                    st.id === 'entregada'
                                      ? 'Marcar como Entregada y quitar de Lista de Órdenes y Total'
                                      : undefined
                                  }
                                  className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 flex items-center justify-between ${
                                    order.status === st.id
                                      ? 'text-cyan-400 font-bold bg-slate-800/60'
                                      : st.id === 'entregada'
                                      ? 'text-indigo-300 hover:text-indigo-200'
                                      : 'text-slate-300'
                                  }`}
                                >
                                  <span>{st.label}</span>
                                  {order.status === st.id && <Check className="w-3 h-3 text-cyan-400" />}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        {actionBadges.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">{actionBadges}</div>
                        )}
                      </td>

                      {/* 2. FECHA DE ENTREGA */}
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex flex-col">
                          <div className="flex items-center space-x-1.5 font-semibold text-slate-200">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{deliveryInfo.formattedDate}</span>
                          </div>
                          {deliveryInfo.urgencyTag && (
                            <div className="mt-0.5">{deliveryInfo.urgencyTag}</div>
                          )}
                        </div>
                      </td>

                      {/* 3. ITEM */}
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex flex-col gap-1">
                          {/* Item Code & Title */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {order.itemCode ? (
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                                {order.itemCode}
                              </span>
                            ) : (
                              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800/60 text-slate-400 border border-slate-800">
                                S/C
                              </span>
                            )}
                            <span className="font-bold text-slate-100 text-sm">
                              {order.jobName || order.productType}
                            </span>
                          </div>

                          {/* Client, OP and Print run */}
                          <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                            <span className="text-slate-300 font-medium">{order.client}</span>
                            <span>·</span>
                            <span className="text-slate-400 font-mono">{order.id}</span>
                            <span>·</span>
                            <span className="text-slate-400">
                              Saldo: {formatQuantity(order.quantity)}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* 4. PRECIO TOTAL */}
                      <td className="py-3.5 px-4 align-middle text-right">
                        {isEditingThis ? (
                          <div className="flex items-center justify-end space-x-1">
                            <select
                              value={editCurrency}
                              onChange={(e) => setEditCurrency(e.target.value)}
                              className="bg-slate-950 border border-slate-700 text-slate-200 text-xs py-1 px-1 rounded"
                            >
                              <option value="$">$ (USD)</option>
                              <option value="S/">S/</option>
                            </select>
                            <input
                              type="number"
                              step="0.01"
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              placeholder="Total"
                              className="w-24 bg-slate-950 border border-cyan-500 text-right px-2 py-1 rounded text-xs text-white focus:outline-none"
                              autoFocus
                            />
                            <button
                              onClick={() => saveEditingPrice(order.id, order)}
                              className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white"
                              title="Guardar precio total"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setEditingOrderId(null)}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                              title="Cancelar"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end">
                            <span className="font-extrabold text-base text-emerald-400 tracking-tight font-mono">
                              {formatMoney(order.totalPrice, order.currency)}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* ACCIÓN (Edición rápida) */}
                      <td className="py-3.5 px-4 align-middle text-center">
                        <div className="flex items-center justify-center space-x-1">
                          {perms.canEditOrders && (
                            <button
                              onClick={() => startEditingPrice(order)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors"
                              title="Editar precio rápido"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onOpenOrderModal && (
                            <button
                              onClick={() => onOpenOrderModal(order)}
                              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
                              title="Ver ficha técnica completa"
                            >
                              Ver OP
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table footer count & total */}
        <div className="bg-slate-950 px-4 py-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2">
          <div>
            Mostrando <span className="font-bold text-white">{filteredOrders.length}</span> de{' '}
            <span className="font-bold text-white">{activeOrders.length}</span> órdenes
          </div>
          <div className="flex items-center space-x-2">
            <span>Total Filtrado:</span>
            <span className="font-mono font-bold text-emerald-400 text-sm">
              {formatMoney(
                filteredOrders.reduce((acc, o) => acc + (o.totalPrice || 0), 0)
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Modal / Dialog de Vista Previa de Carga de Excel */}
      {uploadedPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Confirmar Carga de Total desde Excel
                  </h3>
                  <p className="text-xs text-slate-400">
                    Archivo: <span className="text-emerald-400 font-mono">{uploadedPreview.fileName}</span> (
                    {uploadedPreview.items.length} filas procesadas)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setUploadedPreview(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content summary */}
            <div className="p-4 bg-slate-900/50 border-b border-slate-800 space-y-2.5 text-xs text-slate-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-white">{itemsToApply.length}</span> nuevas / pendientes para
                  aplicar
                  {skippedExistingCount > 0 && (
                    <span className="text-slate-400">
                      {' '}
                      · <span className="font-semibold text-slate-300">{skippedExistingCount}</span> ya existentes/modificadas se conservan sin cambios
                    </span>
                  )}
                  {duplicateInFileCount > 0 && skipDuplicateInFile && (
                    <span className="text-amber-300 font-semibold">
                      {' '}
                      ({duplicateInFileCount} repetidos omitidos)
                    </span>
                  )}
                  .
                </div>
                <div className="font-mono font-bold text-emerald-400 text-sm">
                  Total:{' '}
                  {formatMoney(
                    itemsToApply.reduce((acc, it) => acc + it.totalPrice, 0)
                  )}
                </div>
              </div>

              {duplicateInFileCount > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Se {duplicateInFileCount === 1 ? 'detectó 1 ítem repetido' : `detectaron ${duplicateInFileCount} ítems repetidos`} dentro del Excel.
                    </span>
                  </div>
                  <label className="inline-flex items-center space-x-2 cursor-pointer text-[11px] font-semibold text-amber-100 select-none">
                    <input
                      type="checkbox"
                      checked={skipDuplicateInFile}
                      onChange={(e) => setSkipDuplicateInFile(e.target.checked)}
                      className="rounded border-amber-600 bg-slate-950 text-emerald-500"
                    />
                    <span>Omitir filas repetidas del Excel</span>
                  </label>
                </div>
              )}
            </div>

            {/* Rows Preview Table */}
            <div className="flex-1 overflow-y-auto overflow-x-auto p-3 sm:p-4">
              <table className="w-full text-left text-xs border-collapse min-w-[540px]">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] font-bold">
                    <th className="py-2 px-2">Estado</th>
                    <th className="py-2 px-2">Entrega</th>
                    <th className="py-2 px-2">Ítem</th>
                    <th className="py-2 px-2 text-right">Total</th>
                    <th className="py-2 px-2 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {uploadedPreview.items.map((item, idx) => {
                    const isSkippedRepeat = Boolean(!item.skipExisting && item.duplicateInFile && skipDuplicateInFile);
                    const isPreservedExisting = Boolean(item.skipExisting);
                    return (
                    <tr
                      key={idx}
                      className={
                        isPreservedExisting
                          ? 'bg-slate-900/40 opacity-65'
                          : isSkippedRepeat
                          ? 'bg-amber-950/15 opacity-70'
                          : item.duplicateInFile
                          ? 'bg-amber-950/10 hover:bg-slate-800/30'
                          : 'hover:bg-slate-800/30'
                      }
                    >
                      <td className="py-2.5 px-2">{renderStatusBadge(item.status)}</td>
                      <td className="py-2.5 px-2 font-mono text-slate-300">
                        {new Date(item.deliveryDate).toLocaleDateString('es-PE')}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-bold text-slate-100 flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-cyan-300 bg-slate-800 px-1.5 py-0.5 rounded text-[10px]">
                            {item.itemCode}
                          </span>
                          <span>{item.product}</span>
                          {item.duplicateInFile && !isPreservedExisting && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-700/70">
                              Repetido (#{item.rowNumber})
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {item.client} {item.id ? `· OP: ${item.id}` : ''} {item.quantity ? `· Saldo: ${formatQuantity(item.quantity)}` : ''}
                        </div>
                        {item.duplicateInFile && item.duplicateReason && !isPreservedExisting && (
                          <div className="text-[10px] text-amber-300/90 mt-0.5">
                            {item.duplicateReason} (se mantiene como {item.id})
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-400">
                        {formatMoney(item.totalPrice, item.currency)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        {isPreservedExisting ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            {item.skipReason || 'Se conserva'}
                          </span>
                        ) : isSkippedRepeat ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-800">
                            Se omite (repetido)
                          </span>
                        ) : item.matchedExistingOrderId ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                            Completa {item.matchedExistingOrderId}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                            + Nueva Orden ({item.id})
                          </span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer buttons */}
            <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-end space-x-3">
              <button
                onClick={() => setUploadedPreview(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={itemsToApply.length === 0}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:pointer-events-none text-white shadow-lg shadow-emerald-950/50 transition-all flex items-center space-x-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Aplicar {itemsToApply.length} Totales a la Producción</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
