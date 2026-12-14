import { OrderPriority } from '../types';

/**
 * Calculates priority automatically based on the deadline (deliveryDate)
 * - Vencida o entrega en ≤ 48 horas (≤ 2 días): Urgente
 * - Entrega en 3 a 4 días: Alta
 * - Entrega en 5 a 8 días: Normal
 * - Entrega en más de 8 días: Baja
 */
export function calculateAutoPriority(deliveryDate: string, referenceDate: Date = new Date()): OrderPriority {
  if (!deliveryDate) return 'normal';

  const delivery = new Date(deliveryDate);
  if (isNaN(delivery.getTime())) return 'normal';

  const diffMs = delivery.getTime() - referenceDate.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);

  // 🔴 Urgente: Trabajos con fecha de entrega en ≤ 24 horas o atrasados
  if (diffHours <= 24) {
    return 'urgente';
  } else if (diffHours <= 72) {
    // 2 a 3 días (hasta 72h)
    return 'alta';
  } else if (diffHours <= 168) {
    // 4 a 7 días (hasta 1 semana)
    return 'normal';
  } else {
    // Más de 7 días
    return 'baja';
  }
}

/**
 * Returns human-readable label
 */
export function getPriorityLabel(priority: OrderPriority): string {
  switch (priority) {
    case 'urgente':
      return 'Urgente';
    case 'alta':
      return 'Alta';
    case 'normal':
      return 'Normal';
    case 'baja':
      return 'Baja';
  }
}

/**
 * Returns human-readable explanation for the automatic priority
 */
export function getAutoPriorityExplanation(deliveryDate: string, referenceDate: Date = new Date()): {
  priority: OrderPriority;
  diffHours: number;
  daysRemaining: number;
  message: string;
} {
  const delivery = new Date(deliveryDate);
  if (isNaN(delivery.getTime())) {
    return { priority: 'normal', diffHours: 96, daysRemaining: 4, message: 'Fecha no definida (Normal)' };
  }

  const diffMs = delivery.getTime() - referenceDate.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);
  const daysRemaining = Math.ceil(diffHours / 24);
  const priority = calculateAutoPriority(deliveryDate, referenceDate);

  let message = '';
  if (diffHours < 0) {
    const overdueHours = Math.abs(Math.round(diffHours));
    if (overdueHours < 24) {
      message = `Atrasada por ${overdueHours}h → Prioridad Urgente 🔴`;
    } else {
      const overdueDays = Math.ceil(overdueHours / 24);
      message = `Atrasada por ${overdueDays} día(s) → Prioridad Urgente 🔴`;
    }
  } else if (diffHours <= 24) {
    const remainingHours = Math.max(1, Math.round(diffHours));
    message = `Vence en ${remainingHours}h (≤ 24h) → Prioridad Urgente 🔴`;
  } else if (diffHours <= 72) {
    message = `Vence en ${daysRemaining} días (plazo corto ≤ 72h) → Prioridad Alta ⚡`;
  } else if (diffHours <= 168) {
    message = `Vence en ${daysRemaining} días (estándar) → Prioridad Normal`;
  } else {
    message = `Vence en ${daysRemaining} días (> 7 días) → Prioridad Baja`;
  }

  return { priority, diffHours, daysRemaining, message };
}

/**
 * Numerical weight for sorting
 */
export const PRIORITY_WEIGHT: Record<OrderPriority, number> = {
  urgente: 4,
  alta: 3,
  normal: 2,
  baja: 1
};

const RAW_JS_DATE_REGEX =
  /(?:(?:Empaque\s*(?:&|y)\s*Despacho|Despacho|(?:Fecha\s*(?:de\s*)?)?Entrega)\s*:\s*)?(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[+-]\d{4}(?:\s*\([^)]*\))?/gi;

/**
 * Removes accidentally stringified JS Date values (e.g. "Fri Oct 09 2026 00:00:00 GMT-0500 (hora estándar de Perú)")
 */
export function stripRawJsDateStrings(value?: string): string {
  if (!value || typeof value !== 'string') return value || '';
  if (!/GMT[+-]\d{4}/i.test(value)) return value;

  return value
    .replace(RAW_JS_DATE_REGEX, '')
    .replace(/\s*[·|]\s*(?=[·|]|$)/g, '')
    .replace(/^\s*[·|]\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
