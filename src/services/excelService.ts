import * as XLSX from 'xlsx';
import { ProductionOrder, OrderPriority, OrderStage, ProcessStageId, FinishingSpecItem, OrderOverallStatus } from '../types';
import { PRINTING_STAGES, DEFAULT_FINISHING_PRESETS } from '../data/initialData';
import { calculateAutoPriority, stripRawJsDateStrings } from '../utils/priorityUtils';
import { parseFlexibleDecimal } from '../utils/numberUtils';
import { formatDateSafe } from '../utils/dateUtils';

const normalizeCurrency = (raw?: string): string => {
  const s = (raw || '').trim().toUpperCase();
  if (!s) return '$';
  if (s === 'S/' || s === 'S/.' || s === 'PEN' || s.includes('SOL')) return 'S/';
  return '$';
};

export const normalizeMatchText = (value?: string): string =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export const isMeaningfulCode = (code?: string): boolean => {
  const norm = normalizeMatchText(code);
  return Boolean(
    norm &&
      norm !== '-' &&
      norm !== '—' &&
      norm !== 's/c' &&
      norm !== 'sc' &&
      norm !== 'n/a' &&
      norm !== 'na' &&
      norm !== 'sin codigo'
  );
};

export const clientsMatch = (c1?: string, c2?: string): boolean => {
  const a = normalizeMatchText(c1);
  const b = normalizeMatchText(c2);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5) {
    return a.includes(b) || b.includes(a);
  }
  return false;
};

export const isOrderModified = (order?: ProductionOrder | null): boolean => {
  if (!order) return false;
  if (order.status !== 'en_espera') return true;
  if (order.priorityMode === 'manual') return true;
  if ((order.mermaTotal || 0) > 0) return true;
  if (order.assignedOperator && order.assignedOperator.trim().length > 0) return true;
  if (
    order.inRevision ||
    order.inDieCut ||
    order.inThreading ||
    order.inMounting ||
    order.inSpotUv ||
    order.inLaminating ||
    order.inFoils ||
    order.inPerforation ||
    order.inCutting ||
    order.readyForAudit ||
    order.readyForDelivery
  ) {
    return true;
  }
  if (
    Array.isArray(order.stages) &&
    order.stages.some(
      (s) =>
        s.status !== 'pending' ||
        (s.producedQuantity || 0) > 0 ||
        (s.scrapQuantity || 0) > 0 ||
        Boolean(s.startedAt) ||
        Boolean(s.completedAt) ||
        Boolean(s.timerIsRunning) ||
        (s.timerElapsedSeconds || 0) > 0
    )
  ) {
    return true;
  }
  if (
    Array.isArray(order.history) &&
    order.history.some((h) => {
      const action = (h?.action || '').trim();
      return (
        action.length > 0 &&
        !action.startsWith('Orden importada') &&
        !action.startsWith('Importó nueva orden') &&
        !action.startsWith('Creó orden')
      );
    })
  ) {
    return true;
  }
  return false;
};

export interface ParsedRowResult {
  valid: boolean;
  order?: ProductionOrder;
  errors: string[];
  raw: Record<string, any>;
  rowNumber?: number;
  hasExplicitOp?: boolean;
}

export const downloadExcelTemplate = () => {
  // Complete Excel template with all plant production fields and workstation details:
  // CÓDIGO ÍTEM, OP, CLIENTE, PRODUCTO, TIRAJE (MILLARES), PAPEL, COLORES, PROCESOS, ACABADOS,
  // IMPRESIÓN, PLASTIFICADO, CONTRAPLACADO, REVISIÓN PLIEGOS, PERFORACIÓN, TROQUELADO, CONTROL CALIDAD, EMPAQUE Y DESPACHO,
  // FECHA DE ENTREGA, PRIORIDAD, INSTRUCCIONES.
  // Note: FORMATO ABIERTO/CERRADO has been permanently removed.
  const templateData = [
    {
      'CÓDIGO ÍTEM': 'ITM-5021',
      'OC': 'OC-450120',
      'OP': 'OP-2026-0201',
      'CLIENTE': 'Laboratorios Andinos S.A.',
      'ÍTEM': 'Cajas de Medicamento Jarabe 120ml',
      'SALDO': 10,
      'MATERIAL': 'Cartulina Maule C18 (320g)',
      'PROCESOS': 'Impresión, Plastificado, Revisión Pliegos, Troquelado, Calidad, Despacho',
      'ACABADOS': 'Plastificado Mate 28μ + Matriz relieve Braille + Troquelado',
      'IMPRESIÓN': 'Heidelberg Speedmaster CD 102 (5 Colores) - Densidad farmacológica',
      'PLASTIFICADO': 'Polipropileno Mate 28 micras 1 cara térmica',
      'CONTRAPLACADO': 'NO APLICA',
      'REVISIÓN PLIEGOS': 'Control 100% repinte y densidad Pantone antes de troquel',
      'PERFORACIÓN': 'NO APLICA',
      'TROQUELADO': 'Troqueladora Bobst SP 102 - Matriz relieve Braille medicinal',
      'CONTROL CALIDAD': 'Inspección Delta E < 2.0 y legibilidad de relieve Braille',
      'EMPAQUE Y DESPACHO': 'Cajas rotuladas de 500 estuches con etiqueta de trazabilidad',
      'FECHA DE ENTREGA': '2026-10-28',
      'PRIORIDAD': 'Urgente',
      'INSTRUCCIONES': 'Revisar lectura de código de barras farmacológico'
    },
    {
      'CÓDIGO ÍTEM': 'ETQ-8840',
      'OC': 'OC-77410',
      'OP': 'OP-2026-0202',
      'CLIENTE': 'Viña Santa Rosa',
      'ÍTEM': 'Etiquetas Adhesivas Gran Reserva',
      'SALDO': 25,
      'MATERIAL': 'Papel Fasson Adhesivo Antigrasa',
      'PROCESOS': 'Impresión, Plastificado, Troquelado, Calidad, Despacho',
      'ACABADOS': 'Plastificado Mate + Troquelado semicorte en bobina',
      'IMPRESIÓN': 'Konica Minolta AccurioPress C4080 (Digital)',
      'PLASTIFICADO': 'BOPP Mate térmico resistente a humedad',
      'CONTRAPLACADO': 'NO',
      'REVISIÓN PLIEGOS': 'Cámara estroboscópica y verificación de calce de oro',
      'PERFORACIÓN': 'NO',
      'TROQUELADO': 'Medio corte troquel cilíndrico sin tocar papel soporte siliconado',
      'CONTROL CALIDAD': 'Prueba de adhesión y desprendimiento rápido en frío',
      'EMPAQUE Y DESPACHO': 'Bobinas de 2,000 etiquetas en conos de 3 pulgadas, selladas',
      'FECHA DE ENTREGA': '2026-10-31',
      'PRIORIDAD': 'Alta',
      'INSTRUCCIONES': 'Bobinado en tubos de 3 pulgadas, sentido salida 4'
    },
    {
      'CÓDIGO ÍTEM': 'DISP-702',
      'OC': 'OC-2026-089',
      'OP': 'OP-2026-0203',
      'CLIENTE': 'Distribuidora Cosmética',
      'ÍTEM': 'Exhibidores de Mostrador con Base Rígida',
      'SALDO': 1.2,
      'MATERIAL': 'Cartulina Duplex 280g montada en Microcorrugado E',
      'PROCESOS': 'Impresión, Plastificado, Contraplacado, Revisión Pliegos, Troquelado, Calidad, Despacho',
      'ACABADOS': 'Plastificado Brillante + Contraplacado en Microcorrugado',
      'IMPRESIÓN': 'Roland 700 Evolution',
      'PLASTIFICADO': 'Plastificado Brillante alta resistencia a roce',
      'CONTRAPLACADO': 'Contraplacado sobre Microcorrugado Onda E con cola vegetal',
      'REVISIÓN PLIEGOS': 'Revisión de cuadre de pliegos y secado de encolado',
      'PERFORACIÓN': 'NO APLICA',
      'TROQUELADO': 'Cama Plana Zünd G3 / Matriz con hendidos de plegado reforzado',
      'CONTROL CALIDAD': 'Prueba de armado y soporte de carga (1.5 kg por bandeja)',
      'EMPAQUE Y DESPACHO': 'Paquetes de 25 exhibidores desarmados con esquineros de protección',
      'FECHA DE ENTREGA': '2026-11-03',
      'PRIORIDAD': 'Normal',
      'INSTRUCCIONES': 'Adjuntar manual de armado rápido en cada paquete'
    },
    {
      'CÓDIGO ÍTEM': 'CAT-1034',
      'OC': 'OC-90124',
      'OP': 'OP-2026-0204',
      'CLIENTE': 'Editorial Alfa y Omega',
      'ÍTEM': 'Catálogo Anual Corporativo 48pp',
      'SALDO': 3,
      'MATERIAL': 'Couché Brillante 150g / Tapa 300g',
      'PROCESOS': 'Impresión, Plastificado, Revisión Pliegos, Perforación, Troquelado, Calidad, Despacho',
      'ACABADOS': 'Tapa Plastificado Mate + Corte trilateral a formato final',
      'IMPRESIÓN': 'Komori Lithrone GL-40 (4 Colores)',
      'PLASTIFICADO': 'Laminado Mate Soft-Touch en portadas',
      'CONTRAPLACADO': 'NO APLICA',
      'REVISIÓN PLIEGOS': 'Revisión y secuencia de cuadernillos interiores',
      'PERFORACIÓN': 'Perforado paso 3:1 para espiral metálico Wire-O',
      'TROQUELADO': 'Guillotina Polar 115 Plus - Corte trilateral a formato final',
      'CONTROL CALIDAD': 'Inspección de alineación de perforación y tapas',
      'EMPAQUE Y DESPACHO': 'Termoencogido en paquetes de 20 catálogos rotulados',
      'FECHA DE ENTREGA': '2026-11-05',
      'PRIORIDAD': 'Normal',
      'INSTRUCCIONES': 'Empacar en cajas de 20 unidades bien identificadas'
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(templateData);

  // Column widths
  worksheet['!cols'] = [
    { wch: 15 }, // CÓDIGO ÍTEM
    { wch: 15 }, // OC
    { wch: 16 }, // OP
    { wch: 28 }, // CLIENTE
    { wch: 38 }, // ÍTEM
    { wch: 14 }, // SALDO
    { wch: 32 }, // PAPEL / SUSTRATO
    { wch: 35 }, // PROCESOS
    { wch: 38 }, // ACABADOS
    { wch: 32 }, // IMPRESIÓN
    { wch: 30 }, // PLASTIFICADO
    { wch: 30 }, // CONTRAPLACADO
    { wch: 32 }, // REVISIÓN PLIEGOS
    { wch: 28 }, // PERFORACIÓN
    { wch: 35 }, // TROQUELADO
    { wch: 32 }, // CONTROL CALIDAD
    { wch: 35 }, // EMPAQUE Y DESPACHO
    { wch: 18 }, // FECHA DE ENTREGA
    { wch: 14 }, // PRIORIDAD
    { wch: 40 }  // INSTRUCCIONES
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Ordenes_Produccion');
  XLSX.writeFile(workbook, 'Plantilla_Ordenes_RF_Impresiones.xlsx');
};

// Complete list of aliases for delivery date column headers in Excel
export const DATE_COLUMN_ALIASES = [
  'fecha de entrega',
  'fecha entrega',
  'f. entrega',
  'f.entrega',
  'f_entrega',
  'f/entrega',
  'fec. entrega',
  'fec entrega',
  'fec.entrega',
  'fec_entrega',
  'fecha pactada',
  'fecha límite',
  'fecha limite',
  'fecha despacho',
  'fecha de despacho',
  'fecha compromiso',
  'fecha promesa',
  'fecha prom',
  'fecha requerida',
  'fecha vencimiento',
  'fecha fin',
  'fecha termino',
  'fecha término',
  'entrega',
  'plazo',
  'vencimiento',
  'deadline',
  'delivery date',
  'delivery',
  'fecha'
];

// Robust helper to parse diverse Excel dates (Date objects, Excel serial numbers, ISO strings, DD/MM/YYYY, MM/DD/YYYY, Spanish text dates, with/without time)
export const parseFlexibleDeliveryDate = (val: any, fallbackStr?: string): string => {
  const target = val !== undefined && val !== null && val !== '' ? val : fallbackStr;
  if (!target) {
    const d = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0)).toISOString();
  }

  // 1. Native Date object (from XLSX cellDates: true)
  if (target instanceof Date && !isNaN(target.getTime())) {
    const y = target.getUTCFullYear();
    const m = target.getUTCMonth();
    const d = target.getUTCDate();
    return new Date(Date.UTC(y, m, d, 12, 0, 0)).toISOString();
  }

  // 2. Excel serial number (e.g. 46326 or "46326" or 46326.5)
  if (typeof target === 'number' || (typeof target === 'string' && /^\d{4,6}(\.\d+)?$/.test(String(target).trim()))) {
    const num = typeof target === 'number' ? target : parseFloat(String(target).trim());
    if (num >= 1000 && num <= 90000) {
      // Excel epoch is Dec 30 1899 UTC
      const epoch = new Date(Date.UTC(1899, 11, 30));
      const ms = Math.round(num * 86400000);
      const dt = new Date(epoch.getTime() + ms);
      if (!isNaN(dt.getTime())) {
        const y = dt.getUTCFullYear();
        const m = dt.getUTCMonth();
        const d = dt.getUTCDate();
        return new Date(Date.UTC(y, m, d, 12, 0, 0)).toISOString();
      }
    }
  }

  let str = String(target).trim();
  if (!str) {
    const d = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0)).toISOString();
  }

  // Strip trailing ISO times or time components: e.g. "T00:00:00.000Z", " 00:00:00", " 12:00:00 a. m."
  str = str.replace(/T\d{2}:\d{2}.*$/i, '').replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[ap]\.?\s*m\.?)?$/i, '').trim();

  // Pattern 1: ISO or YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m, d, 12, 0, 0)).toISOString();
    }
  }

  // Pattern 2: DD/MM/YYYY, MM/DD/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD/MM/YY, etc.
  const slashMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (slashMatch) {
    const part1 = parseInt(slashMatch[1], 10);
    const part2 = parseInt(slashMatch[2], 10);
    let y = parseInt(slashMatch[3], 10);
    if (y < 100) {
      y = y < 50 ? 2000 + y : 1900 + y;
    }

    let d: number;
    let m: number;

    if (part1 > 12) {
      // Must be DD/MM/YYYY (e.g. 31/10/2026)
      d = part1;
      m = part2 - 1;
    } else if (part2 > 12) {
      // Must be MM/DD/YYYY (e.g. 10/31/2026 or 10/31/26)
      m = part1 - 1;
      d = part2;
    } else {
      // Ambiguous: e.g. 05/11/2026. In Peru / Latin America imprentas, standard notation is DD/MM/YYYY
      d = part1;
      m = part2 - 1;
    }

    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m, d, 12, 0, 0)).toISOString();
    }
  }

  // Pattern 3: Text months: "31 de octubre de 2026", "28-oct-2026", "15 nov 2026", "15 de noviembre"
  const monthMap: Record<string, number> = {
    ene: 0, enero: 0, jan: 0, january: 0,
    feb: 1, febrero: 1, february: 1,
    mar: 2, marzo: 2, march: 2,
    abr: 3, abril: 3, apr: 3, april: 3,
    may: 4, mayo: 4,
    jun: 5, junio: 5, june: 5,
    jul: 6, julio: 6, july: 6,
    ago: 7, agosto: 7, aug: 7, august: 7,
    sep: 8, sept: 8, septiembre: 8, set: 8, setiembre: 8,
    oct: 9, octubre: 9, october: 9,
    nov: 10, noviembre: 10, november: 10,
    dic: 11, diciembre: 11, dec: 11, december: 11
  };

  const textMatch = str.toLowerCase().match(/(\d{1,2})\s*(?:de|\/|-|\.)?\s*([a-záéíóú]+)(?:\s*(?:de|\/|-|\.)?\s*(\d{2,4}))?/);
  if (textMatch) {
    const d = parseInt(textMatch[1], 10);
    const rawMonth = textMatch[2].replace(/[^a-záéíóú]/g, '').substring(0, 3);
    const m = monthMap[rawMonth] !== undefined ? monthMap[rawMonth] : monthMap[textMatch[2]];
    let y = textMatch[3] ? parseInt(textMatch[3], 10) : new Date().getFullYear();
    if (y < 100) y = y < 50 ? 2000 + y : 1900 + y;

    if (m !== undefined && m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m, d, 12, 0, 0)).toISOString();
    }
  }

  // Pattern 4: Fallback standard new Date parse
  const fallbackDate = new Date(str);
  if (!isNaN(fallbackDate.getTime())) {
    const y = fallbackDate.getFullYear();
    const m = fallbackDate.getMonth();
    const d = fallbackDate.getDate();
    return new Date(Date.UTC(y, m, d, 12, 0, 0)).toISOString();
  }

  const d = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0)).toISOString();
};

const ORDER_HEADER_KEYWORDS = [
  'cliente',
  'empresa',
  'razon social',
  'item',
  'ítem',
  'producto',
  'trabajo',
  'descripcion',
  'descripción',
  'op',
  'oc',
  'saldo',
  'codigo',
  'código',
  'material',
  'acabados',
  'procesos',
  'fecha',
  'entrega',
  'prioridad'
];

const scoreHeaderRow = (cells: any[]): number => {
  if (!Array.isArray(cells)) return 0;
  let score = 0;
  const matched = new Set<string>();
  for (const rawCell of cells) {
    const norm = normalizeMatchText(rawCell == null ? '' : String(rawCell));
    if (!norm || norm.length > 45) continue;
    for (const kw of ORDER_HEADER_KEYWORDS) {
      if (norm === kw || norm.includes(kw)) {
        matched.add(kw);
        score++;
        break;
      }
    }
  }
  return Math.max(score, matched.size);
};

const detectSheetAndHeaderRow = (
  workbook: XLSX.WorkBook
): { worksheet: XLSX.WorkSheet; headerRowIndex: number } => {
  let bestSheet = workbook.Sheets[workbook.SheetNames[0]];
  let bestHeaderRow = 0;
  let bestScore = -1;

  for (const name of workbook.SheetNames) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;
    const matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
    const scanLimit = Math.min(25, matrix.length);
    for (let r = 0; r < scanLimit; r++) {
      const s = scoreHeaderRow(matrix[r]);
      if (s > bestScore) {
        bestScore = s;
        bestSheet = ws;
        bestHeaderRow = r;
      }
    }
    if (bestScore >= 4) break;
  }

  return {
    worksheet: bestSheet,
    headerRowIndex: bestScore >= 2 ? bestHeaderRow : 0
  };
};

const expandMergedDataCells = (
  worksheet: XLSX.WorkSheet,
  headerRowIndex: number
): XLSX.WorkSheet => {
  const merges = worksheet['!merges'];
  if (!Array.isArray(merges) || merges.length === 0) return worksheet;

  const cloned: XLSX.WorkSheet = { ...worksheet };
  for (const merge of merges) {
    if (merge.s.r <= headerRowIndex) continue;
    const sourceAddr = XLSX.utils.encode_cell({ r: merge.s.r, c: merge.s.c });
    const sourceCell = cloned[sourceAddr];
    if (!sourceCell || sourceCell.v === undefined || sourceCell.v === null || sourceCell.v === '') {
      continue;
    }
    for (let r = merge.s.r; r <= merge.e.r; r++) {
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        if (r === merge.s.r && c === merge.s.c) continue;
        const targetAddr = XLSX.utils.encode_cell({ r, c });
        const existingCell = cloned[targetAddr];
        if (!existingCell || existingCell.v === undefined || existingCell.v === null || existingCell.v === '') {
          cloned[targetAddr] = { ...sourceCell };
        }
      }
    }
  }
  return cloned;
};

export const parseExcelFile = async (
  file: File,
  existingOrderIds: string[] = []
): Promise<ParsedRowResult[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array', cellDates: true });
        const { worksheet: rawWorksheet, headerRowIndex } = detectSheetAndHeaderRow(workbook);
        const worksheet = expandMergedDataCells(rawWorksheet, headerRowIndex);

        const formattedRows: Record<string, any>[] = XLSX.utils.sheet_to_json(worksheet, {
          defval: '',
          raw: false,
          range: headerRowIndex
        });
        const rawValRows: Record<string, any>[] = XLSX.utils.sheet_to_json(worksheet, {
          defval: '',
          raw: true,
          range: headerRowIndex
        });

        const currentYear = new Date().getFullYear();
        const usedOpIds = new Set<string>(
          existingOrderIds.map((id) => normalizeMatchText(id)).filter(Boolean)
        );
        let autoOpSeq = 101;
        const yearPrefix = `op-${currentYear}-`;
        existingOrderIds.forEach((id) => {
          const norm = normalizeMatchText(id);
          if (norm.startsWith(yearPrefix)) {
            const tail = parseInt(norm.slice(yearPrefix.length), 10);
            if (Number.isFinite(tail) && tail >= autoOpSeq) {
              autoOpSeq = tail + 1;
            }
          }
        });

        const results: ParsedRowResult[] = [];

        formattedRows.forEach((row, index) => {
          const rawRow = rawValRows[index] || {};
          const excelRowNumber = headerRowIndex + 2 + index;
          const errors: string[] = [];

          const isDateHeaderKey = (header: string): boolean => {
            const h = header.toLowerCase().trim();
            return h.includes('fecha') || h === 'entrega' || h === 'f. entrega' || h === 'f.entrega' || h === 'deadline' || h === 'delivery' || h === 'delivery date';
          };

          // Helper to find cell value by matching header aliases
          const getRawVal = (aliases: string[], allowDateHeaders = false, excludeHeaderFn?: (normKey: string) => boolean): any => {
            const matchesKey = (key: string, exact: boolean, alias: string) => {
              const norm = key
                .replace(/\uFEFF/g, '')
                .toLowerCase()
                .replace(/\s+/g, ' ')
                .replace(/[:]+$/, '')
                .trim();
              if (!allowDateHeaders && isDateHeaderKey(norm)) return false;
              if (excludeHeaderFn && excludeHeaderFn(norm)) return false;
              return exact ? norm === alias : norm.includes(alias);
            };

            // 1. Exact match on rawRow (native Date / serial number)
            for (const alias of aliases) {
              const k = Object.keys(rawRow).find((key) => matchesKey(key, true, alias));
              if (k && rawRow[k] !== '' && rawRow[k] !== null && rawRow[k] !== undefined) {
                return rawRow[k];
              }
            }
            // 2. Exact match on formatted row
            for (const alias of aliases) {
              const k = Object.keys(row).find((key) => matchesKey(key, true, alias));
              if (k && row[k] !== '' && row[k] !== null && row[k] !== undefined) {
                return row[k];
              }
            }
            // 3. Partial match on rawRow
            for (const alias of aliases) {
              const k = Object.keys(rawRow).find((key) => matchesKey(key, false, alias));
              if (k && rawRow[k] !== '' && rawRow[k] !== null && rawRow[k] !== undefined) {
                return rawRow[k];
              }
            }
            // 4. Partial match on formatted row
            for (const alias of aliases) {
              const k = Object.keys(row).find((key) => matchesKey(key, false, alias));
              if (k && row[k] !== '' && row[k] !== null && row[k] !== undefined) {
                return row[k];
              }
            }
            return '';
          };

          const getStringVal = (aliases: string[], allowDateHeaders = false, excludeHeaderFn?: (normKey: string) => boolean): string => {
            // Prefer formatted string from row when value in rawRow is a Date object
            const val = getRawVal(aliases, allowDateHeaders, excludeHeaderFn);
            if (val === null || val === undefined || val === '') return '';
            if (val instanceof Date) {
              if (isNaN(val.getTime())) return '';
              return val.toLocaleDateString('es-PE');
            }
            return stripRawJsDateStrings(String(val)).trim();
          };

          // 1. CÓDIGO DEL ÍTEM
          const itemCode = getStringVal([
            'codigo item',
            'código ítem',
            'codigo del item',
            'código del ítem',
            'item code',
            'cod_item',
            'cod item',
            'sku',
            'codigo de barra',
            'ref',
            'referencia'
          ]);

          // 1.5 OC (Orden de Compra)
          const purchaseOrder = getStringVal([
            'oc',
            'o.c.',
            'o.c',
            'nro oc',
            'n° oc',
            'no oc',
            'no. oc',
            'num oc',
            'numero oc',
            'número oc',
            'orden de compra',
            'ord. compra',
            'ord compra',
            'purchase order',
            'po'
          ]);

          // 2. OP
          const rawId = getStringVal(
            [
              'op',
              'nro op',
              'n° op',
              'no op',
              'no. op',
              'folio',
              'orden de produccion',
              'orden de producción',
              'orden'
            ],
            false,
            (normKey) => normKey.includes('compra') || normKey === 'oc' || normKey.endsWith(' oc') || normKey.includes('o.c')
          );

          // 3. CLIENTE
          const client = getStringVal([
            'cliente',
            'empresa',
            'razon social',
            'razón social',
            'contacto',
            'solicitante'
          ]);

          // 4. ÍTEM / TRABAJO / PRODUCTO
          const rawProduct = getStringVal(
            [
              'ítem',
              'item',
              'producto',
              'trabajo',
              'nombre del trabajo',
              'descripcion',
              'descripción',
              'titulo',
              'título'
            ],
            false,
            (normKey) =>
              normKey.includes('codigo') ||
              normKey.includes('código') ||
              normKey.startsWith('cod ') ||
              normKey.includes('cod_')
          );

          // 5. SALDO (Solo considerar SALDO, eliminando Tiraje)
          const rawQty = getRawVal([
            'saldo',
            'saldo pendiente',
            'saldo op',
            'saldo actual',
            'saldo a entregar',
            'saldo por entregar',
            'saldo (millares)',
            'saldo cantidad',
            'saldo unidades'
          ]);

          // 5.1 PLIEGOS EN TIRAJE
          const rawSheets = getStringVal([
            'pliegos en tiraje',
            'pliegos tiraje',
            'pliegos',
            'pliego',
            'hojas',
            'sheets'
          ]);

          // 6. MATERIAL (PAPEL / SUSTRATO)
          const paper = getStringVal([
            'material',
            'material / sustrato',
            'material/sustrato',
            'material sustrato',
            'material / papel',
            'material/papel',
            'materiales',
            'tipo de material',
            'tipo material',
            'papel / sustrato',
            'papel/sustrato',
            'papel',
            'sustrato',
            'soporte',
            'gramaje',
            'tipo de papel',
            'tipo papel'
          ]) || 'Material Estándar';

          // 7. COLORES / TINTAS
          const inkColors = getStringVal([
            'colores',
            'tintas',
            'color',
            'cmyk',
            'pantone',
            'tintas / colores',
            'tintas/colores',
            'impresion colores'
          ]) || '4/0 CMYK';

          // 8. PROCESOS / RUTA
          const rawProcesses = getStringVal([
            'procesos',
            'etapas',
            'ruta',
            'proceso',
            'ruta de procesos',
            'estaciones'
          ]);

          // 9. ACABADOS (EN EXCEL FIGURA COMO "ACABADOS")
          const finishingDetails = getStringVal([
            'acabados',
            'acabado',
            'comentario procesos de acabados',
            'comentarios procesos de acabados',
            'comentario de procesos de acabados',
            'comentarios de procesos de acabados',
            'comentario acabados',
            'comentarios acabados',
            'comentario de acabados',
            'comentarios de acabados',
            'procesos de acabados',
            'procesos de acabado',
            'procesos acabados',
            'proceso de acabados',
            'proceso de acabado',
            'detalle procesos de acabados',
            'detalle acabados',
            'detalles de acabados',
            'terminaciones',
            'acabado personalizado',
            'acabados personalizados',
            'finishing',
            'comentario',
            'comentarios'
          ]);

          // Stage-specific columns check for all 8 workstations
          const colImpresion = getStringVal([
            'impresion',
            'impresión',
            'prensa',
            'maquina impresion',
            'máquina impresión',
            'tiraje impresion',
            'offset'
          ]);
          const colPlastificado = getStringVal([
            'plastificado',
            'laminado',
            'polipropileno',
            'bopp',
            'laminadora',
            'plastificadora'
          ]);
          const colUvSectorizado = getStringVal([
            'uv sectorizado',
            'barniz uv sectorizado',
            'uv',
            'sectorizado',
            'barniz uv',
            'serigrafia',
            'serigrafía',
            'barniz serigrafico',
            'screen',
            'serigrafica'
          ]);
          const colRepujado = getStringVal([
            'repujado',
            'repujador',
            'relieve',
            'timbrado',
            'cuño seco',
            'estampado',
            'braille'
          ]);
          const colSerigrafia = colUvSectorizado;
          const colContraplacado = getStringVal([
            'contraplacado',
            'montaje',
            'emplacado',
            'contraplacadora',
            'emplacadora',
            'microcorrugado'
          ]);
          const colRevision = getStringVal([
            'revision pliegos',
            'revisión pliegos',
            'revision de pliegos',
            'revisión de pliegos',
            'revision',
            'revisión',
            'inspeccion pliegos',
            'inspección pliegos',
            'control pliegos'
          ]);
          const colCorte = getStringVal([
            'corte',
            'guillotina',
            'refile',
            'corte pliegos',
            'corte de papel'
          ]);
          const colTroquelado = getStringVal([
            'troquelado',
            'troquel',
            'corte y troquelado',
            'corte & troquelado',
            'matriz'
          ]);
          const colPerforacion = getStringVal([
            'perforacion',
            'perforación',
            'perforado',
            'uñero',
            'taladro',
            'taladro de papel',
            'microperforado'
          ]);
          const colCalidad = getStringVal([
            'control calidad',
            'control de calidad',
            'calidad',
            'qc',
            'inspeccion final',
            'inspección final'
          ]);
          const colDespacho = getStringVal([
            'empaque y despacho',
            'empaque & despacho',
            'empaque',
            'despacho',
            'embalaje',
            'flejado'
          ]);
          const generalMachine = getStringVal(['maquina', 'máquina', 'maquina asignada', 'equipo']);

          // 10. FECHA DE ENTREGA
          const rawDate = getRawVal(DATE_COLUMN_ALIASES, true);
          const fallbackDateStr = getStringVal(DATE_COLUMN_ALIASES, true);

          // 11. PRIORIDAD
          const rawPriority = getStringVal(['prioridad', 'urgencia']).toLowerCase();

          // 12. INSTRUCCIONES
          const specialInstructions = getStringVal([
            'instrucciones',
            'observaciones',
            'notas',
            'especificaciones',
            'comentarios'
          ]);

          // Skip completely empty trailing rows in Excel
          const hasAnyOrderContent = Boolean(
            rawId ||
              itemCode ||
              purchaseOrder ||
              client ||
              rawProduct ||
              (rawQty !== '' && rawQty !== null && rawQty !== undefined) ||
              finishingDetails ||
              rawProcesses ||
              rawDate
          );
          if (!hasAnyOrderContent) {
            return;
          }

          // Validations & safe fallbacks so valid rows are not silently lost
          let id = rawId;
          if (!id) {
            let candidate = '';
            do {
              candidate = `OP-${currentYear}-${String(autoOpSeq).padStart(4, '0')}`;
              autoOpSeq++;
            } while (usedOpIds.has(normalizeMatchText(candidate)));
            id = candidate;
          }
          usedOpIds.add(normalizeMatchText(id));

          const resolvedProduct = rawProduct || itemCode || (rawId ? `Orden ${rawId}` : '');
          const resolvedClient = client || 'Cliente General';

          if (!resolvedProduct) {
            errors.push('Falta indicar el ÍTEM o CÓDIGO ÍTEM');
          }

          const quantity = parseFlexibleDecimal(rawQty, 0);
          const sheetsInRun = rawSheets ? parseFlexibleDecimal(rawSheets, 0) || undefined : undefined;
          const deliveryDate = parseFlexibleDeliveryDate(rawDate, fallbackDateStr);

          let priority: OrderPriority = 'normal';
          let priorityMode: 'auto' | 'manual' = 'auto';

          if (rawPriority.includes('urg')) {
            priority = 'urgente';
            priorityMode = 'manual';
          } else if (rawPriority.includes('alt')) {
            priority = 'alta';
            priorityMode = 'manual';
          } else if (rawPriority.includes('baj')) {
            priority = 'baja';
            priorityMode = 'manual';
          } else {
            // Modificación automática según Fecha de Entrega
            priority = calculateAutoPriority(deliveryDate);
            priorityMode = 'auto';
          }

          if (errors.length > 0) {
            results.push({
              valid: false,
              errors,
              raw: row,
              rowNumber: excelRowNumber,
              hasExplicitOp: Boolean(rawId)
            });
            return;
          }

          // Build stages (only printing starts required; finishing processes are placed manually after printing completes)

          const isNegative = (str: string) => {
            const s = str.trim().toLowerCase();
            return (
              s === 'no' ||
              s === 'no aplica' ||
              s === 'n/a' ||
              s === 'na' ||
              s === 'ninguno' ||
              s === 'ninguna' ||
              s === 'sin' ||
              s === '0' ||
              s === '-' ||
              s === 'false' ||
              s.startsWith('no ')
            );
          };

          const stationColumnMap: Record<ProcessStageId, string> = {
            printing: colImpresion,
            laminating: colPlastificado,
            uv_sectorizado: colUvSectorizado,
            repujado: colRepujado,
            mounting: colContraplacado,
            sheet_inspection: colRevision,
            corte: colCorte,
            troquelado: colTroquelado,
            quality: colCalidad,
            dispatch: colDespacho,
            serigraphy: colUvSectorizado,
            perforation: colPerforacion,
            die_cut: colTroquelado,
            pre_press: '',
            ctp: '',
            finishing: colPlastificado,
            binding: colPerforacion
          };

          const finishingSpecs: Record<string, FinishingSpecItem> = {};

          const finishingCommentParts: string[] = [];

          const stages: OrderStage[] = PRINTING_STAGES.map((def) => {
            const rawColVal = stationColumnMap[def.id] || '';
            // Only printing is active initially; finishing processes are placed manually in Acabados after printing completes
            const isRequired = def.id === 'printing';
            let customDetail = '';
            let stageNotes = '';
            let machineName = def.defaultMachines[0];

            if (rawColVal && !isNegative(rawColVal)) {
              if (def.id === 'printing') {
                customDetail = rawColVal;
                stageNotes = rawColVal;
                const matchedMachine = def.defaultMachines.find((m) =>
                  rawColVal.toLowerCase().includes(m.toLowerCase().split(' ')[0])
                );
                if (matchedMachine) {
                  machineName = matchedMachine;
                } else if (rawColVal.includes('(') || rawColVal.toLowerCase().includes('máquina')) {
                  machineName = rawColVal;
                }
              } else {
                finishingCommentParts.push(`${def.name}: ${rawColVal}`);
              }
            }

            // General machine override if printing
            if (def.id === 'printing' && generalMachine) {
              machineName = generalMachine;
            }

            finishingSpecs[def.id] = {
              required: isRequired,
              type: customDetail || (isRequired ? 'Estándar' : 'No Aplica'),
              instructions: stageNotes,
              machine: machineName
            };

            return {
              id: def.id,
              name: def.name,
              status: 'pending' as const,
              machine: machineName,
              required: isRequired,
              customFinishingDetail: customDetail || undefined,
              notes: stageNotes || undefined
            };
          });

          // Compose finishing processes comment from Excel
          const stageDetailsSummary = finishingCommentParts.join(' | ');

          const finalFinishingDetails =
            [finishingDetails, stageDetailsSummary, rawProcesses]
              .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
              .join(' · ');

          const rawPrice = getRawVal(['precio', 'precio unitario', 'unit price', 'precio unit', 'p.u.']);
          const rawTotal = getRawVal(['total', 'monto total', 'precio total', 'total facturacion', 'total factura', 'importe']);
          const rawCurrency = getStringVal(['moneda', 'currency']);
          let unitPrice =
            rawPrice !== '' && rawPrice !== null && rawPrice !== undefined
              ? parseFlexibleDecimal(rawPrice)
              : undefined;
          let totalPrice =
            rawTotal !== '' && rawTotal !== null && rawTotal !== undefined
              ? parseFlexibleDecimal(rawTotal)
              : undefined;
          if (unitPrice !== undefined && !Number.isFinite(unitPrice)) unitPrice = undefined;
          if (totalPrice !== undefined && !Number.isFinite(totalPrice)) totalPrice = undefined;
          if (unitPrice !== undefined && totalPrice === undefined && quantity > 0) {
            totalPrice = Math.round(unitPrice * quantity * 100) / 100;
          } else if (totalPrice !== undefined && unitPrice === undefined && quantity > 0) {
            unitPrice = Math.round((totalPrice / quantity) * 1000) / 1000;
          }

          const order: ProductionOrder = {
            id,
            purchaseOrder: purchaseOrder || undefined,
            itemCode: itemCode || undefined,
            client: resolvedClient,
            jobName: resolvedProduct,
            productType: resolvedProduct,
            quantity,
            sheetsInRun,
            paper,
            inkColors,
            priority,
            priorityMode,
            entryDate: new Date().toISOString(),
            deliveryDate,
            stages,
            currentStageId: 'printing',
            status: 'en_espera',
            specialInstructions: specialInstructions || undefined,
            finishingDetails: finalFinishingDetails,
            finishingSpecs,
            unitPrice,
            totalPrice,
            currency: normalizeCurrency(rawCurrency),
            mermaTotal: 0,
            history: [
              {
                id: `log-imp-${Date.now()}-${index}`,
                timestamp: new Date().toISOString(),
                userName: 'Sistema Excel',
                userRole: 'admin',
                action: 'Orden importada desde Excel',
                details: `OP: ${id} ${itemCode ? `| Ítem: ${itemCode}` : ''} | Cliente: ${resolvedClient} | Saldo: ${quantity} | Material: ${paper}`
              }
            ],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };

          results.push({
            valid: true,
            order,
            errors: [],
            raw: row,
            rowNumber: excelRowNumber,
            hasExplicitOp: Boolean(rawId)
          });
        });

        resolve(results);
      } catch (err: any) {
        reject(new Error(`Error al procesar el archivo Excel: ${err.message}`));
      }
    };

    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsArrayBuffer(file);
  });
};

export const exportOrdersToExcel = (orders: ProductionOrder[]) => {
  const exportRows = orders.map((o) => {
    const completedStagesCount = o.stages.filter((s) => s.status === 'completed').length;
    const progressPercent = Math.round((completedStagesCount / o.stages.length) * 100);
    const activeStage = PRINTING_STAGES.find((s) => s.id === o.currentStageId)?.name || o.currentStageId;

    // Process summary string (which stages are active/completed)
    const processesSummary = o.stages
      .filter((s) => s.required !== false)
      .map((s) => PRINTING_STAGES.find((p) => p.id === s.id)?.shortName || s.name)
      .join(', ');

    return {
      'CÓDIGO ÍTEM': o.itemCode || '',
      'OC': o.purchaseOrder || '',
      'OP': o.id,
      'CLIENTE': o.client,
      'ÍTEM': o.jobName || o.productType,
      'SALDO': o.quantity,
      'MATERIAL': o.paper,
      'PROCESOS': processesSummary,
      'ACABADOS': o.finishingDetails || '',
      'PRECIO UNITARIO': o.unitPrice !== undefined ? `${o.currency || '$'} ${o.unitPrice.toFixed(2)}` : '',
      'TOTAL FACTURACIÓN': o.totalPrice !== undefined ? `${o.currency || '$'} ${o.totalPrice.toFixed(2)}` : '',
      'FECHA DE ENTREGA': formatDateSafe(o.deliveryDate, 'es-PE', undefined, ''),
      'PRIORIDAD': o.priority.toUpperCase(),
      'ETAPA ACTUAL': activeStage,
      'ESTADO GENERAL': o.status.replace('_', ' ').toUpperCase(),
      'PROGRESO': `${progressPercent}%`,
      'MERMA REGISTRADA': o.mermaTotal,
      'INSTRUCCIONES': o.specialInstructions || ''
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(exportRows);

  worksheet['!cols'] = [
    { wch: 15 }, // CÓDIGO ÍTEM
    { wch: 15 }, // OC
    { wch: 16 }, // OP
    { wch: 28 }, // CLIENTE
    { wch: 38 }, // PRODUCTO
    { wch: 18 }, // TIRAJE (MILLARES)
    { wch: 30 }, // PAPEL / SUSTRATO
    { wch: 32 }, // PROCESOS
    { wch: 40 }, // ACABADOS
    { wch: 18 }, // FECHA DE ENTREGA
    { wch: 14 }, // PRIORIDAD
    { wch: 22 }, // ETAPA ACTUAL
    { wch: 18 }, // ESTADO GENERAL
    { wch: 12 }, // PROGRESO
    { wch: 18 }, // MERMA REGISTRADA
    { wch: 35 }  // INSTRUCCIONES
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Ordenes_Produccion');

  const todayStr = new Date().toISOString().split('T')[0];
  XLSX.writeFile(workbook, `Ordenes_Produccion_RF_${todayStr}.xlsx`);
};

export interface ParsedPriceItem {
  id?: string;
  itemCode: string;
  product: string;
  status: OrderOverallStatus;
  deliveryDate: string;
  totalPrice: number;
  unitPrice?: number;
  client: string;
  quantity: number;
  currency: string;
  raw: Record<string, any>;
  matchedExistingOrderId?: string;
  isNewOrder: boolean;
  rowNumber?: number;
  duplicateInFile?: boolean;
  duplicateReason?: string;
  firstDuplicateRowNumber?: number;
  skipExisting?: boolean;
  skipReason?: string;
}

export interface ParsedPriceListResult {
  validRows: ParsedPriceItem[];
  invalidRowsCount: number;
  errors: string[];
}

export const downloadPriceListTemplate = () => {
  const templateData = [
    {
      'CÓDIGO ÍTEM': 'ITM-5021',
      'ÍTEM': 'Cajas de Medicamento Jarabe 120ml',
      'ESTADO': 'En Proceso',
      'FECHA DE ENTREGA': '2026-10-31',
      'PRECIO TOTAL': 6250.00,
      'CLIENTE': 'Laboratorios Andinos S.A.',
      'TIRAJE (MILLARES)': 25,
      'MONEDA': '$',
      'OP': 'OP-2026-0182'
    },
    {
      'CÓDIGO ÍTEM': 'ETQ-8840',
      'ÍTEM': 'Etiquetas Adhesivas Gran Reserva',
      'ESTADO': 'En Espera',
      'FECHA DE ENTREGA': '2026-11-04',
      'PRECIO TOTAL': 2500.00,
      'CLIENTE': 'Viña Santa Rosa',
      'TIRAJE (MILLARES)': 50,
      'MONEDA': '$',
      'OP': 'OP-2026-0183'
    },
    {
      'CÓDIGO ÍTEM': 'DISP-702',
      'ÍTEM': 'Exhibidores de Mostrador con Base Rígida',
      'ESTADO': 'Finalizada',
      'FECHA DE ENTREGA': '2026-10-27',
      'PRECIO TOTAL': 4800.00,
      'CLIENTE': 'Distribuidora Cosmética',
      'TIRAJE (MILLARES)': 1.2,
      'MONEDA': '$',
      'OP': 'OP-2026-0184'
    },
    {
      'CÓDIGO ÍTEM': 'CAT-1034',
      'ÍTEM': 'Catálogo Anual Corporativo 48pp Wire-O',
      'ESTADO': 'En Proceso',
      'FECHA DE ENTREGA': '2026-11-08',
      'PRECIO TOTAL': 4800.00,
      'CLIENTE': 'Editorial Alfa y Omega',
      'TIRAJE (MILLARES)': 3,
      'MONEDA': '$',
      'OP': 'OP-2026-0185'
    },
    {
      'CÓDIGO ÍTEM': 'BOL-302',
      'ÍTEM': 'Bolsas Kraft Ecológicas Asa Troquelada',
      'ESTADO': 'En Espera',
      'FECHA DE ENTREGA': '2026-11-12',
      'PRECIO TOTAL': 3500.00,
      'CLIENTE': 'Retail Moda Perú',
      'TIRAJE (MILLARES)': 10,
      'MONEDA': '$',
      'OP': ''
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(templateData);
  worksheet['!cols'] = [
    { wch: 16 }, // CÓDIGO ÍTEM
    { wch: 42 }, // ÍTEM
    { wch: 16 }, // ESTADO
    { wch: 18 }, // FECHA DE ENTREGA
    { wch: 18 }, // PRECIO TOTAL
    { wch: 28 }, // CLIENTE
    { wch: 18 }, // TIRAJE (MILLARES)
    { wch: 10 }, // MONEDA
    { wch: 16 }  // OP
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Total');
  XLSX.writeFile(workbook, 'Plantilla_Total_RF.xlsx');
};

export const exportPriceListToExcel = (orders: ProductionOrder[]) => {
  const exportRows = orders.map((o) => {
    let estadoLabel = 'EN ESPERA';
    if (o.status === 'en_proceso') estadoLabel = 'EN PROCESO';
    else if (o.status === 'finalizada') estadoLabel = 'FINALIZADA';
    else if (o.status === 'entregada') estadoLabel = 'ENTREGADA';
    else if (o.status === 'pausada') estadoLabel = 'PAUSADA';

    return {
      'ESTADO': estadoLabel,
      'FECHA DE ENTREGA': formatDateSafe(o.deliveryDate, 'es-PE', undefined, ''),
      'CÓDIGO ÍTEM': o.itemCode || '',
      'ÍTEM': o.jobName || o.productType,
      'PRECIO TOTAL': o.totalPrice !== undefined ? `${o.currency || '$'} ${o.totalPrice.toFixed(2)}` : '',
      'CLIENTE': o.client,
      'OP': o.id,
      'SALDO': o.quantity
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(exportRows);
  worksheet['!cols'] = [
    { wch: 16 }, // ESTADO
    { wch: 18 }, // FECHA DE ENTREGA
    { wch: 16 }, // CÓDIGO ÍTEM
    { wch: 42 }, // ÍTEM
    { wch: 18 }, // PRECIO TOTAL
    { wch: 28 }, // CLIENTE
    { wch: 16 }, // OP
    { wch: 18 }  // TIRAJE (MILLARES)
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Total');
  const todayStr = new Date().toISOString().split('T')[0];
  XLSX.writeFile(workbook, `Total_RF_${todayStr}.xlsx`);
};

export const parsePriceListExcel = (
  file: File,
  existingOrders: ProductionOrder[] = []
): Promise<ParsedPriceListResult> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array', cellDates: true });
        const { worksheet: rawWorksheet, headerRowIndex } = detectSheetAndHeaderRow(workbook);
        const worksheet = expandMergedDataCells(rawWorksheet, headerRowIndex);

        const formattedRows: Record<string, any>[] = XLSX.utils.sheet_to_json(worksheet, {
          defval: '',
          raw: false,
          range: headerRowIndex
        });
        const rawValRows: Record<string, any>[] = XLSX.utils.sheet_to_json(worksheet, {
          defval: '',
          raw: true,
          range: headerRowIndex
        });

        const validRows: ParsedPriceItem[] = [];
        const errors: string[] = [];
        let invalidCount = 0;

        const seenOpInFile = new Map<string, number>();
        const opOccurrenceCount = new Map<string, number>();
        const seenCodeInFile = new Map<string, number>();
        const seenItemInFile = new Map<string, number>();
        const existingByNormId = new Map<string, ProductionOrder>();
        const usedIdsNorm = new Set<string>();
        existingOrders.forEach((o) => {
          const k = normalizeMatchText(o.id);
          if (k) {
            existingByNormId.set(k, o);
            usedIdsNorm.add(k);
          }
        });
        let autoNewSeq = 1;

        formattedRows.forEach((row, index) => {
          const rowNumber = headerRowIndex + 2 + index;
          const rawRow = rawValRows[index] || {};

          const getRawVal = (aliases: string[], allowDateHeaders = false): any => {
            const isDateHeader = (key: string) => {
              const h = key.toLowerCase().trim();
              return h.includes('fecha') || h === 'entrega' || h === 'f. entrega' || h === 'f.entrega' || h === 'deadline' || h === 'delivery' || h === 'delivery date';
            };
            const matchesKey = (key: string, exact: boolean, alias: string) => {
              const norm = key.toLowerCase().trim();
              if (!allowDateHeaders && isDateHeader(norm)) return false;
              return exact ? norm === alias : norm.includes(alias);
            };

            // 1. Exact match on rawRow (native Date / serial number)
            for (const alias of aliases) {
              const k = Object.keys(rawRow).find((key) => matchesKey(key, true, alias));
              if (k && rawRow[k] !== '' && rawRow[k] !== null && rawRow[k] !== undefined) {
                return rawRow[k];
              }
            }
            // 2. Exact match on formatted row
            for (const alias of aliases) {
              const k = Object.keys(row).find((key) => matchesKey(key, true, alias));
              if (k && row[k] !== '' && row[k] !== null && row[k] !== undefined) {
                return row[k];
              }
            }
            // 3. Partial match on rawRow
            for (const alias of aliases) {
              const k = Object.keys(rawRow).find((key) => matchesKey(key, false, alias));
              if (k && rawRow[k] !== '' && rawRow[k] !== null && rawRow[k] !== undefined) {
                return rawRow[k];
              }
            }
            // 4. Partial match on formatted row
            for (const alias of aliases) {
              const k = Object.keys(row).find((key) => matchesKey(key, false, alias));
              if (k && row[k] !== '' && row[k] !== null && row[k] !== undefined) {
                return row[k];
              }
            }
            return '';
          };

          const getStringVal = (aliases: string[], allowDateHeaders = false): string => {
            const val = getRawVal(aliases, allowDateHeaders);
            if (val === null || val === undefined || val === '') return '';
            if (val instanceof Date) {
              if (isNaN(val.getTime())) return '';
              return val.toLocaleDateString('es-PE');
            }
            return stripRawJsDateStrings(String(val)).trim();
          };

          const itemCode = getStringVal([
            'codigo item',
            'código ítem',
            'codigo del item',
            'código del ítem',
            'item code',
            'cod item',
            'sku',
            'ref'
          ]);

          const rawProduct = getStringVal([
            'producto / ítem',
            'producto / item',
            'producto',
            'item',
            'ítem',
            'trabajo',
            'descripcion',
            'descripción'
          ]);

          const rawStatus = getStringVal(['estado', 'status', 'situacion', 'situación']).toLowerCase();
          let status: OrderOverallStatus = 'en_espera';
          if (rawStatus.includes('proc')) status = 'en_proceso';
          else if (rawStatus.includes('entreg')) status = 'entregada';
          else if (rawStatus.includes('fin') || rawStatus.includes('termin') || rawStatus.includes('complet')) status = 'finalizada';
          else if (rawStatus.includes('paus') || rawStatus.includes('deten')) status = 'pausada';
          else if (rawStatus.includes('esp')) status = 'en_espera';

          const rawDate = getRawVal(DATE_COLUMN_ALIASES, true);
          const fallbackDateStr = getStringVal(DATE_COLUMN_ALIASES, true);
          const deliveryDate = parseFlexibleDeliveryDate(rawDate, fallbackDateStr);

          const rawTotal = getRawVal(['precio total', 'total', 'monto total', 'total facturacion', 'monto', 'importe']);
          const rawPrice = getRawVal(['precio unitario', 'unit price', 'precio unit', 'p.u.', 'pu', 'precio']);
          const rawCurrency = getStringVal(['moneda', 'currency']) || '$';
          const rawClient = getStringVal(['cliente', 'empresa', 'razon social']);
          const rawQty = getRawVal([
            'saldo',
            'saldo pendiente',
            'saldo op',
            'saldo actual',
            'saldo a entregar',
            'saldo por entregar',
            'tiraje (millares)',
            'tiraje millares',
            'millares',
            'millar',
            'cant (millares)',
            'cantidad (millares)',
            'tiraje',
            'cantidad',
            'unidades',
            'cant',
            'ejemplares',
            'qty'
          ]);
          const rawOp = getStringVal(['op', 'nro op', 'n° op', 'orden']);

          let cleanTotal = rawTotal !== '' && rawTotal !== null && rawTotal !== undefined ? parseFlexibleDecimal(rawTotal) : undefined;
          let cleanUnit = rawPrice !== '' && rawPrice !== null && rawPrice !== undefined ? parseFlexibleDecimal(rawPrice) : undefined;
          const quantity = parseFlexibleDecimal(rawQty, 0);

          if (!cleanTotal && cleanUnit) {
            cleanTotal = Math.round(cleanUnit * quantity * 100) / 100;
          } else if (cleanTotal && !cleanUnit && quantity > 0) {
            cleanUnit = Math.round((cleanTotal / quantity) * 1000) / 1000;
          }

          const product = rawProduct || itemCode || (rawOp ? `Orden ${rawOp}` : '');

          if (!product && !rawTotal && !cleanTotal) {
            invalidCount++;
            return;
          }

          if (cleanTotal === undefined || isNaN(cleanTotal)) {
            cleanTotal = cleanUnit ? Math.round(cleanUnit * quantity * 100) / 100 : 0;
          }

          // Check for repeated items inside this uploaded Excel file
          let duplicateInFile = false;
          let duplicateReason: string | undefined;
          let firstDuplicateRowNumber: number | undefined;

          const normOpKey = normalizeMatchText(rawOp);
          const normCodeKey = isMeaningfulCode(itemCode) ? normalizeMatchText(itemCode) : '';
          const normProdKey = normalizeMatchText(rawProduct || product);
          const normClientKey = normalizeMatchText(rawClient);
          const itemClientKey = normProdKey ? `${normProdKey}::${normClientKey}` : '';

          let occIndex = 1;
          if (normOpKey) {
            occIndex = (opOccurrenceCount.get(normOpKey) || 0) + 1;
            opOccurrenceCount.set(normOpKey, occIndex);
          }

          if (normOpKey && seenOpInFile.has(normOpKey)) {
            duplicateInFile = true;
            firstDuplicateRowNumber = seenOpInFile.get(normOpKey);
            duplicateReason = `OP ${rawOp} repetida en Fila #${firstDuplicateRowNumber}`;
          } else if (normCodeKey && seenCodeInFile.has(normCodeKey)) {
            duplicateInFile = true;
            firstDuplicateRowNumber = seenCodeInFile.get(normCodeKey);
            duplicateReason = `Código ${itemCode} repetido en Fila #${firstDuplicateRowNumber}`;
          } else if (itemClientKey && seenItemInFile.has(itemClientKey)) {
            duplicateInFile = true;
            firstDuplicateRowNumber = seenItemInFile.get(itemClientKey);
            duplicateReason = `Ítem repetido de Fila #${firstDuplicateRowNumber}`;
          }

          if (normOpKey && !seenOpInFile.has(normOpKey)) seenOpInFile.set(normOpKey, rowNumber);
          if (normCodeKey && !seenCodeInFile.has(normCodeKey)) seenCodeInFile.set(normCodeKey, rowNumber);
          if (itemClientKey && !seenItemInFile.has(itemClientKey)) seenItemInFile.set(itemClientKey, rowNumber);

          // Match against existing orders by occurrence-aware OP first (so repeated rows in Excel get -2, -3, ... and are kept)
          let matchedOrder: ProductionOrder | undefined;
          let resolvedId: string | undefined;

          if (rawOp) {
            const expectedOp = occIndex === 1 ? rawOp.trim() : `${rawOp.trim()}-${occIndex}`;
            const expectedNorm = normalizeMatchText(expectedOp);
            matchedOrder = existingByNormId.get(expectedNorm);
            resolvedId = matchedOrder ? matchedOrder.id : expectedOp;
            if (!matchedOrder) {
              if (usedIdsNorm.has(expectedNorm)) {
                let s = Math.max(2, occIndex + 1);
                while (s < 10000) {
                  const cand = `${rawOp.trim()}-${s}`;
                  const candNorm = normalizeMatchText(cand);
                  if (!usedIdsNorm.has(candNorm)) {
                    resolvedId = cand;
                    usedIdsNorm.add(candNorm);
                    break;
                  }
                  s++;
                }
              } else {
                usedIdsNorm.add(expectedNorm);
              }
            }
          } else if (!duplicateInFile) {
            if (isMeaningfulCode(itemCode)) {
              const normCode = normalizeMatchText(itemCode);
              matchedOrder = existingOrders.find(
                (o) => isMeaningfulCode(o.itemCode) && normalizeMatchText(o.itemCode) === normCode
              );
            }
            if (!matchedOrder && rawProduct) {
              const normProd = normalizeMatchText(rawProduct);
              matchedOrder = existingOrders.find(
                (o) =>
                  normalizeMatchText(o.jobName) === normProd ||
                  normalizeMatchText(o.productType) === normProd
              );
            }
            if (matchedOrder) {
              resolvedId = matchedOrder.id;
            }
          }

          if (!resolvedId) {
            const year = new Date().getFullYear();
            let candidate = '';
            do {
              candidate = `OP-${year}-${String(existingOrders.length + autoNewSeq + 200).padStart(4, '0')}`;
              autoNewSeq++;
            } while (usedIdsNorm.has(normalizeMatchText(candidate)));
            usedIdsNorm.add(normalizeMatchText(candidate));
            resolvedId = candidate;
          }

          let skipExisting = false;
          let skipReason: string | undefined;
          if (matchedOrder) {
            if (matchedOrder.status === 'entregada') {
              skipExisting = true;
              skipReason = 'Ya entregada (se conserva)';
            } else if (isOrderModified(matchedOrder)) {
              skipExisting = true;
              skipReason = 'Ya modificada (se conserva)';
            } else if (matchedOrder.totalPrice !== undefined && matchedOrder.totalPrice > 0) {
              skipExisting = true;
              skipReason = 'Ya cargada con total (se conserva)';
            }
          }

          const resolvedCurrency = rawCurrency ? normalizeCurrency(rawCurrency) : (matchedOrder?.currency || '$');

          validRows.push({
            id: resolvedId,
            itemCode: itemCode || matchedOrder?.itemCode || `ITM-${1000 + index}`,
            product: product || matchedOrder?.jobName || 'Ítem Impreso',
            status: status || matchedOrder?.status || 'en_espera',
            deliveryDate: deliveryDate || matchedOrder?.deliveryDate || new Date().toISOString(),
            totalPrice: cleanTotal,
            unitPrice: cleanUnit || matchedOrder?.unitPrice,
            client: rawClient || matchedOrder?.client || 'Cliente General',
            quantity: quantity || matchedOrder?.quantity || 1000,
            currency: resolvedCurrency,
            raw: row,
            matchedExistingOrderId: matchedOrder?.id,
            isNewOrder: !matchedOrder,
            rowNumber,
            duplicateInFile,
            duplicateReason,
            firstDuplicateRowNumber,
            skipExisting,
            skipReason
          });
        });

        resolve({
          validRows,
          invalidRowsCount: invalidCount,
          errors
        });
      } catch (err: any) {
        reject(new Error(err.message || 'Error al procesar el archivo Excel'));
      }
    };

    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsArrayBuffer(file);
  });
};
