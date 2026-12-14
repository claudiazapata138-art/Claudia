/**
 * Utility functions for robust decimal parsing and formatting in printing ERP.
 * Standardized for quantities in millares (thousands) with full decimal recognition.
 */

/**
 * Parses diverse inputs into a floating-point decimal number.
 * Supports:
 * - Native numbers: 2.5, 10
 * - Period decimal strings: "2.5", "0.5", "10.75"
 * - Spanish comma decimal strings: "2,5", "0,5", "10,75"
 * - Thousands-separated strings: "1,500.50" or "1.500,50"
 */
export const parseFlexibleDecimal = (val: any, fallback = 0): number => {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return isNaN(val) ? fallback : val;

  let str = String(val).trim();

  // Handle Spanish comma decimal separator (e.g. "2,5" or "0,75")
  if (str.includes(',') && !str.includes('.')) {
    str = str.replace(',', '.');
  } else if (str.includes('.') && str.includes(',')) {
    // Determine which is decimal: "1,500.50" vs "1.500,50"
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      // European/Latin style: 1.500,50
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US style: 1,500.50
      str = str.replace(/,/g, '');
    }
  }

  // Remove any remaining unwanted characters except digits, decimal point, and minus sign
  str = str.replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(str);
  return isNaN(parsed) ? fallback : parsed;
};

/**
 * Formats a quantity in millares, showing decimals dynamically (up to 3 decimals without trailing zeros).
 * Examples:
 * - 2.5 -> "2.5"
 * - 0.5 -> "0.5"
 * - 10 -> "10"
 * - 12.75 -> "12.75"
 */
export const formatQuantity = (val: number | undefined | null): string => {
  if (val === undefined || val === null || isNaN(val)) return '0';
  const num = Number(val);
  return num.toLocaleString('es-PE', {
    minimumFractionDigits: num % 1 === 0 ? 0 : (num * 10 % 1 === 0 ? 1 : 2),
    maximumFractionDigits: 3
  });
};

/**
 * Formats a quantity with the 'millares' unit.
 * Example: 2.5 -> "2.5 millares"
 */
export const formatMillares = (val: number | undefined | null): string => {
  return `${formatQuantity(val)} millares`;
};
