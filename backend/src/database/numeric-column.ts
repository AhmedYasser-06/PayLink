import { Decimal } from 'decimal.js';
import { ColumnOptions } from 'typeorm';

// PostgreSQL silently rounds extra decimals and accepts NaN, so refuse both here.
function numericColumn(precision: number, scale: number): ColumnOptions {
  return {
    type: 'numeric',
    precision,
    scale,
    transformer: {
      to(value: Decimal | null | undefined): string | null | undefined {
        if (value === null || value === undefined) {
          return value;
        }
        if (!value.isFinite() || value.decimalPlaces() > scale) {
          throw new Error(
            `${value.toString()} does not fit NUMERIC(${precision},${scale}) exactly`,
          );
        }
        return value.toFixed();
      },
      from: (value: string | null): Decimal | null =>
        value === null ? null : new Decimal(value),
    },
  };
}

export const MONEY = numericColumn(19, 2);
export const RATE = numericColumn(9, 6);
