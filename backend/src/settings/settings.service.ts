import { Injectable } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AuditService } from '../audit/audit.service';

export interface Promotion {
  billerId: string | null;
  start: string | null; // ISO date-time
  end: string | null; // ISO date-time
}

// Money values are decimal strings ("2.50"), rates are fractions as strings ("0.015"), durations are seconds.
export interface BusinessRules {
  dailyLimitBasic: string;
  dailyLimitVerified: string;
  singlePaymentMin: string;
  singlePaymentMax: string;
  electricityFee: string;
  waterFee: string;
  mobileTopUpFeeRate: string;
  mobileTopUpFeeMin: string;
  internetFeeTierThreshold: string;
  internetFeeUpToThreshold: string;
  internetFeeAboveThreshold: string;
  promotion: Promotion;
  agentCommissionRate: string;
  velocityMaxPayments: number;
  velocityWindowSeconds: number;
  velocityBlockSeconds: number;
  billerTimeoutSeconds: number;
  unknownRequeryDelaysSeconds: number[];
  notificationMaxRetries: number;
}

export type SettingKey = keyof BusinessRules;

// Same path from src/settings (ts-jest) and dist/settings (node): backend/config.
export const BUSINESS_RULES_FILE = join(__dirname, '..', '..', 'config', 'business-rules.json');

const MONEY = /^\d+(\.\d{1,2})?$/;
const RATE = /^\d+(\.\d+)?$/;

function validateValue(key: string, current: unknown, next: unknown): void {
  const fail = (why: string): never => {
    throw new Error(`Invalid value for ${key}: ${why}`);
  };

  if (typeof current === 'string') {
    if (typeof next !== 'string') fail('must be a decimal string');
    const isRate = key.endsWith('Rate');
    if (!(isRate ? RATE : MONEY).test(next as string)) {
      fail(isRate ? 'must be a non-negative decimal like "0.015"' : 'must be a non-negative amount like "2.50"');
    }
    if (isRate && Number(next) > 1) fail('rate cannot exceed 1');
    return;
  }

  if (typeof current === 'number') {
    if (typeof next !== 'number' || !Number.isSafeInteger(next) || next < 0) {
      fail('must be a non-negative integer');
    }
    return;
  }

  if (Array.isArray(current)) {
    if (!Array.isArray(next) || next.length === 0) fail('must be a non-empty array');
    for (const item of next as unknown[]) validateValue(key, current[0], item);
    return;
  }

  // Only object setting is promotion: every field is null or a string; start/end must be dates.
  if (typeof next !== 'object' || next === null || Array.isArray(next)) fail('must be an object');
  const currentKeys = Object.keys(current as object).sort().join(',');
  if (Object.keys(next as object).sort().join(',') !== currentKeys) fail(`must have exactly the keys ${currentKeys}`);
  const promo = next as Record<string, unknown>;
  for (const [field, value] of Object.entries(promo)) {
    if (value !== null && (typeof value !== 'string' || !value.trim())) fail(`${field} must be null or a non-empty string`);
  }
  for (const field of ['start', 'end']) {
    if (promo[field] !== null && Number.isNaN(Date.parse(promo[field] as string))) fail(`${field} must be an ISO date`);
  }
  if (promo.start && promo.end && Date.parse(promo.start as string) > Date.parse(promo.end as string)) {
    fail('start must not be after end');
  }
}

@Injectable()
export class SettingsService {
  // shortcut: changes live in memory only and reset to the file on restart; persist to the DB once there is one.
  private readonly values: BusinessRules = JSON.parse(readFileSync(BUSINESS_RULES_FILE, 'utf8')) as BusinessRules;

  constructor(private readonly audit: AuditService) {}

  get<K extends SettingKey>(key: K): BusinessRules[K] {
    if (!Object.hasOwn(this.values, key)) {
      throw new Error(`Unknown setting: ${String(key)}`);
    }
    return structuredClone(this.values[key]);
  }

  getAll(): BusinessRules {
    return structuredClone(this.values);
  }

  set(key: string, value: unknown, actor: string): BusinessRules[SettingKey] {
    if (!Object.hasOwn(this.values, key)) {
      throw new Error(`Unknown setting: ${key}`);
    }
    const settingKey = key as SettingKey;
    const oldValue = this.values[settingKey];
    validateValue(key, oldValue, value);

    (this.values as unknown as Record<string, unknown>)[key] = structuredClone(value);
    this.audit.record({
      actor,
      action: 'settings.updated',
      entityType: 'setting',
      entityId: key,
      reason: `${key} changed from ${JSON.stringify(oldValue)} to ${JSON.stringify(value)}`,
    });
    return this.get(settingKey);
  }
}
