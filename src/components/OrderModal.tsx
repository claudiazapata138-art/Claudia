import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  Printer,
  Sparkles,
  MessageSquare
} from 'lucide-react';
import { ProductionOrder, OrderStage, OrderPriority, UserAccount } from '../types';
import { PRINTING_STAGES } from '../data/initialData';
import { calculateAutoPriority, getAutoPriorityExplanation } from '../utils/priorityUtils';
import { getUserPermissions } from '../utils/permissions';
import { parseFlexibleDecimal } from '../utils/numberUtils';

interface OrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderToEdit: ProductionOrder | null;
  onSave: (order: ProductionOrder) => void;
  currentUser?: UserAccount | null;
}

export const OrderModal: React.FC<OrderModalProps> = ({
  isOpen,
  onClose,
  orderToEdit,
  onSave,
  currentUser
}) => {
  const perms = getUserPermissions(currentUser);
  const [id, setId] = useState('');
  const [purchaseOrder, setPurchaseOrder] = useState('');
  const [itemCode, setItemCode] = useState('');
  const [client, setClient] = useState('');
  const [jobName, setJobName] = useState('');
  const [productType, setProductType] = useState('Packaging / Cajas');
  const [quantity, setQuantity] = useState<number | string>(5);
  const [sheetsInRun, setSheetsInRun] = useState<number | string>(0);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [totalPrice, setTotalPrice] = useState<number>(0);
  const [currency, setCurrency] = useState<string>('$');
  const [paper, setPaper] = useState('');
  const [inkColors, setInkColors] = useState('4/4 CMYK');
  const [priority, setPriority] = useState<OrderPriority>('normal');
  const [priorityMode, setPriorityMode] = useState<'auto' | 'manual'>('auto');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [finishingDetails, setFinishingDetails] = useState('');

  useEffect(() => {
    if (orderToEdit) {
      setId(orderToEdit.id);
      setPurchaseOrder(orderToEdit.purchaseOrder || '');
      setItemCode(orderToEdit.itemCode || '');
      setClient(orderToEdit.client);
      setJobName(orderToEdit.jobName);
      setProductType(orderToEdit.productType);
      setQuantity(orderToEdit.quantity);
      setSheetsInRun(orderToEdit.sheetsInRun || 0);
      setPaper(orderToEdit.paper);
      setInkColors(orderToEdit.inkColors || '');
      setPriority(orderToEdit.priority);
      setPriorityMode(orderToEdit.priorityMode || 'auto');
      const dDate = orderToEdit.deliveryDate
        ? new Date(orderToEdit.deliveryDate).toISOString().split('T')[0]
        : '';
      setDeliveryDate(dDate);
      setSpecialInstructions(orderToEdit.specialInstructions || '');
      setFinishingDetails(orderToEdit.finishingDetails || '');
      setUnitPrice(orderToEdit.unitPrice || 0);
      setTotalPrice(orderToEdit.totalPrice || (orderToEdit.unitPrice ? orderToEdit.unitPrice * orderToEdit.quantity : 0));
      setCurrency(orderToEdit.currency === 'S/' ? '$' : (orderToEdit.currency || '$'));
    } else {
      // New Order
      const randomSuffix = Math.floor(100 + Math.random() * 900);
      setId(`OP-${new Date().getFullYear()}-${randomSuffix}`);
      setPurchaseOrder('');
      setItemCode('');
      setClient('');
      setJobName('');
      setProductType('Packaging / Cajas');
      setQuantity(5);
      setSheetsInRun(1.25);
      setUnitPrice(250);
      setTotalPrice(1250);
      setCurrency('$');
      setPaper('Cartulina Maule Calibre 18 (320g)');
      setInkColors('4/0 CMYK');
      const defaultDelivery = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split('T')[0];
      setDeliveryDate(defaultDelivery);
      setPriority(calculateAutoPriority(defaultDelivery));
      setPriorityMode('auto');
      setSpecialInstructions('');
      setFinishingDetails('');
    }
  }, [orderToEdit, isOpen]);

  // When deliveryDate changes and priorityMode is 'auto', automatically recalculate
  const handleDeliveryDateChange = (newDate: string) => {
    setDeliveryDate(newDate);
    if (priorityMode === 'auto' && newDate) {
      setPriority(calculateAutoPriority(newDate));
    }
  };

  const handlePrioritySelectChange = (newP: OrderPriority) => {
    setPriority(newP);
    setPriorityMode('manual');
  };

  const handleToggleAuto = () => {
    if (priorityMode === 'manual') {
      setPriorityMode('auto');
      if (deliveryDate) {
        setPriority(calculateAutoPriority(deliveryDate));
      }
    } else {
      setPriorityMode('manual');
    }
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // New orders start in Printing; finishing processes are placed in the Acabados tab after printing completes
    const stages: OrderStage[] = orderToEdit
      ? orderToEdit.stages
      : PRINTING_STAGES.map((def): OrderStage => ({
          id: def.id,
          name: def.name,
          status: 'pending',
          machine: def.defaultMachines[0],
          required: def.id === 'printing'
        }));

    const orderData: ProductionOrder = {
      id: id.trim(),
      purchaseOrder: purchaseOrder.trim() || undefined,
      itemCode: itemCode.trim() || undefined,
      client: client.trim(),
      jobName: jobName.trim(),
      productType: productType.trim(),
      quantity: parseFlexibleDecimal(quantity, 0),
      sheetsInRun: sheetsInRun !== '' && sheetsInRun !== 0 ? parseFlexibleDecimal(sheetsInRun, 0) : undefined,
      paper: paper.trim(),
      inkColors: inkColors.trim(),
      priority,
      priorityMode,
      entryDate: orderToEdit ? orderToEdit.entryDate : new Date().toISOString(),
      deliveryDate: deliveryDate
        ? new Date(deliveryDate).toISOString()
        : new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      stages,
      currentStageId: orderToEdit ? orderToEdit.currentStageId : 'printing',
      status: orderToEdit ? orderToEdit.status : 'en_espera',
      specialInstructions: specialInstructions.trim() || undefined,
      finishingDetails: finishingDetails.trim() || undefined,
      finishingSpecs: orderToEdit?.finishingSpecs,
      unitPrice: Number(unitPrice) || undefined,
      totalPrice: Number(totalPrice) || undefined,
      currency,
      mermaTotal: orderToEdit ? orderToEdit.mermaTotal : 0,
      history: orderToEdit ? orderToEdit.history : [],
      createdAt: orderToEdit ? orderToEdit.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    onSave(orderData);
    onClose();
  };

  const autoInfo = deliveryDate ? getAutoPriorityExplanation(deliveryDate) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-950 border border-indigo-800 flex items-center justify-center text-indigo-400">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {orderToEdit ? `Editar Orden ${orderToEdit.id}` : 'Nueva Orden de Producción'}
              </h3>
              <p className="text-xs text-slate-400">
                Ficha técnica de la orden de producción (los acabados se colocan en Acabados tras completar impresión)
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-1">
                OC (Orden Compra)
              </label>
              <input
                type="text"
                value={purchaseOrder}
                onChange={(e) => setPurchaseOrder(e.target.value)}
                placeholder="Ej. OC-450120"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono font-bold text-indigo-300 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Folio / OP *
              </label>
              <input
                type="text"
                required
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder="OP-2026-..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono font-bold text-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-amber-400 mb-1">
                Código del Ítem / SKU
              </label>
              <input
                type="text"
                value={itemCode}
                onChange={(e) => setItemCode(e.target.value)}
                placeholder="Ej. ITM-5021, CAJ-MED-04"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono font-bold text-amber-300 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Fecha Pactada de Entrega *
              </label>
              <input
                type="date"
                required
                value={deliveryDate}
                onChange={(e) => handleDeliveryDateChange(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          {/* Priority Block */}
          <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                <span>Insignia de Prioridad</span>
              </label>

              <button
                type="button"
                onClick={handleToggleAuto}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors flex items-center space-x-1 ${
                  priorityMode === 'auto'
                    ? 'bg-cyan-950 border-cyan-500 text-cyan-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                }`}
                title="Alternar entre modo automático por fecha de entrega o asignación manual"
              >
                <span>{priorityMode === 'auto' ? '⚡ Modo Automático Activo' : '👤 Modo Manual'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <select
                  value={priority}
                  onChange={(e) => handlePrioritySelectChange(e.target.value as OrderPriority)}
                  className={`w-full px-3 py-2 bg-slate-900 border rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-cyan-500 ${
                    priority === 'urgente'
                      ? 'text-rose-400 border-rose-800/80'
                      : priority === 'alta'
                      ? 'text-amber-400 border-amber-800/80'
                      : priority === 'normal'
                      ? 'text-sky-300 border-sky-800/80'
                      : 'text-slate-300 border-slate-700'
                  }`}
                >
                  <option value="urgente">🔴 URGENTE (≤ 24h o atrasada)</option>
                  <option value="alta">🟠 ALTA (2 a 3 días restantes)</option>
                  <option value="normal">🔵 NORMAL (4 a 7 días restantes)</option>
                  <option value="baja">⚪ BAJA (&gt; 7 días restantes)</option>
                </select>
              </div>

              <div className="text-[11px] text-slate-400">
                {autoInfo ? (
                  <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800/80">
                    <span className="text-cyan-400 font-semibold">Cálculo por Entrega: </span>
                    <span className="text-slate-300">{autoInfo.message}</span>
                  </div>
                ) : (
                  <span>Selecciona una fecha de entrega para calcular la prioridad sugerida.</span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Cliente / Razón Social *
              </label>
              <input
                type="text"
                required
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="Ej. Editorial Siglo XXI, Laboratorios Farmasur"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Tipo de Ítem
              </label>
              <select
                value={productType}
                onChange={(e) => setProductType(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="Packaging / Cajas">Packaging / Cajas</option>
                <option value="Libros/Catálogos">Libros / Catálogos</option>
                <option value="Etiquetas">Etiquetas / Adhesivos</option>
                <option value="Folletos / Volantes">Folletos / Volantes</option>
                <option value="Revistas">Revistas / Periódicos</option>
                <option value="Afiches / Gran Formato">Afiches / Gran Formato</option>
                <option value="Papelería Comercial">Papelería Comercial</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Ítem / Trabajo *
            </label>
            <input
              type="text"
              required
              value={jobName}
              onChange={(e) => setJobName(e.target.value)}
              placeholder="Ej. Folleto Tríptico Turístico, Estuches Jarabe Bronquial"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Saldo *
              </label>
              <input
                type="number"
                step="any"
                required
                min="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="Ej. 500, 1500, 2.5"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono font-semibold text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-cyan-400 mb-1">
                Pliegos
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={sheetsInRun || ''}
                onChange={(e) => setSheetsInRun(e.target.value)}
                placeholder="Ej. 1.25 ó 1250 pliegos"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono font-semibold text-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Material (Cargado por Excel / Manual) *
            </label>
            <input
              type="text"
              required
              value={paper}
              onChange={(e) => setPaper(e.target.value)}
              placeholder="Ej. Couché 150g Brillo, Cartulina Maule Calibre 18, Adhesivo Fasson"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {/* Pricing Block for users with canViewPrices (Gerente) */}
          {perms.canViewPrices && (
            <div className="p-3.5 bg-gradient-to-r from-emerald-950/40 via-slate-950 to-slate-900 rounded-xl border border-emerald-800/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1.5">
                  <span>💰 Datos Comerciales y Precios (Supervisión Gerencial)</span>
                </label>
                <div className="flex items-center space-x-1 text-xs">
                  <span className="text-slate-400 text-[10px] uppercase font-semibold">Moneda:</span>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-xs text-white focus:outline-none"
                  >
                    <option value="$">$ (Dólares USD)</option>
                    <option value="S/">S/ (Soles)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-emerald-300 mb-1">
                    Monto Total de Precios ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalPrice || ''}
                    onChange={(e) => {
                      const tPrice = parseFloat(e.target.value) || 0;
                      setTotalPrice(tPrice);
                      const numQty = parseFlexibleDecimal(quantity, 0);
                      if (numQty > 0) {
                        setUnitPrice(Math.round((tPrice / numQty) * 1000) / 1000);
                      }
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-mono font-extrabold text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Comentario — Procesos de Acabados (Cargado del Excel) */}
          <div className="p-3.5 bg-slate-950/90 border border-cyan-900/60 rounded-xl">
            <label className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center space-x-1.5 mb-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
              <span>Comentario — Procesos de Acabados (Cargado del Excel)</span>
            </label>
            <textarea
              rows={2}
              value={finishingDetails}
              onChange={(e) => setFinishingDetails(e.target.value)}
              placeholder="Ej. Plastificado mate soft-touch + UV sectorizado + Troquelado con matriz Braille"
              className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-cyan-100 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Observaciones Adicionales de Producción
            </label>
            <textarea
              rows={2}
              value={specialInstructions}
              onChange={(e) => setSpecialInstructions(e.target.value)}
              placeholder="Instrucciones adicionales para despacho, facturación o bodega..."
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {/* Footer buttons */}
          <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition-all shadow-md shadow-indigo-900/40 flex items-center space-x-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{orderToEdit ? 'Guardar Cambios' : 'Crear Orden de Producción'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
