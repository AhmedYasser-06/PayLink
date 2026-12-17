# Strategy Pattern: Fee Calculation

| | |
|---|---|
| Module | Fees and Commissions (Person 3) |
| Location | `backend/src/modules/fees/domain/` |
| Date | 2026-12-16 |
| AI tool | Claude Code (Claude Opus 5.5) |

Origin of the "before" code: PayLink had no fee code before this task. The AI wrote the initial version below during the same task, to demonstrate the refactoring. It was not committed separately.

## 1. Problem

PayLink charges a service fee with one of three formulas: fixed, percentage with a minimum, or tiered. An admin can change the values, and new fee rules are likely.

In the initial version one method contains all three formulas in an `if / else` chain. This works, but:

- Every new formula changes the method that calculates every other fee.
- One formula cannot be tested or read on its own.
- The last `else` handles any rule that is not fixed or percentage. A new rule type that shares the tiered fields would be charged as tiered without an error.

## 2. Code before refactoring

`fee-calculator.ts`:

```ts
import { Decimal } from 'decimal.js';
import { FeeRules, ServiceType } from './fee-rule';

export class FeeCalculator {
  constructor(private readonly rules: FeeRules) {}

  calculate(
    serviceType: ServiceType,
    amount: Decimal,
  ): { fee: Decimal; total: Decimal } {
    const rule = this.rules[serviceType];
    let fee: Decimal;

    if (rule.ruleType === 'FIXED') {
      fee = rule.fixedAmount;
    } else if (rule.ruleType === 'PERCENTAGE') {
      const percentageFee = amount
        .times(rule.percentageRate)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      fee = Decimal.max(percentageFee, rule.minimumFee);
    } else if (amount.lte(rule.tierThreshold)) {
      fee = rule.lowerTierFee;
    } else {
      fee = rule.upperTierFee;
    }

    return { fee, total: amount.plus(fee) };
  }
}
```

## 3. AI prompt

These are the parts of the task prompt that requested the refactoring, quoted as written:

> 1\. Create a minimal working fee calculator using conditional logic as the initial implementation.
>
> 4\. Preserve the actual initial code and execution results.
>
> 5\. Refactor the calculator using the Strategy Design Pattern.
>
> 6\. Define a common fee calculation strategy interface.
>
> 7\. Implement fixed-fee, percentage-fee and tiered-fee strategies.
>
> 8\. Implement a simple mechanism for selecting the appropriate strategy based on the service type.
>
> 9\. Reuse the fixed-fee strategy for electricity and water where appropriate.
>
> 10\. Run the exact same behavioral tests after refactoring.
>
> Avoid unnecessary abstractions, duplicated logic and overengineering.

The prompt also gave the fee rules, the rounding mode (`ROUND_HALF_UP` to two decimal places) and the required test cases.

## 4. AI proposal and final code

The AI proposed one class per formula behind a `FeeStrategy` interface. The service type selects the configured rule, and the rule type selects the strategy. Electricity and water both use `FixedFeeStrategy`.

The code below is the AI proposal as approved in the original task.

Later change (idempotency task): `fee-calculator.ts` now exports `calculateFee(rule, amount)` instead of the `FeeCalculator` class. The caller passes the rule of one service, so two services of the same type can charge different fees. The strategies and formulas did not change.

`fee-strategy.ts`:

```ts
import { Decimal } from 'decimal.js';
import { FeeRule } from './fee-rule';

export interface FeeStrategy {
  calculateFee(amount: Decimal): Decimal;
}

export class FixedFeeStrategy implements FeeStrategy {
  constructor(private readonly fixedAmount: Decimal) {}

  calculateFee(): Decimal {
    return this.fixedAmount;
  }
}

export class PercentageFeeStrategy implements FeeStrategy {
  constructor(
    private readonly percentageRate: Decimal,
    private readonly minimumFee: Decimal,
  ) {}

  calculateFee(amount: Decimal): Decimal {
    const percentageFee = amount
      .times(this.percentageRate)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    return Decimal.max(percentageFee, this.minimumFee);
  }
}

export class TieredFeeStrategy implements FeeStrategy {
  constructor(
    private readonly tierThreshold: Decimal,
    private readonly lowerTierFee: Decimal,
    private readonly upperTierFee: Decimal,
  ) {}

  calculateFee(amount: Decimal): Decimal {
    return amount.lte(this.tierThreshold)
      ? this.lowerTierFee
      : this.upperTierFee;
  }
}

export function createFeeStrategy(rule: FeeRule): FeeStrategy {
  switch (rule.ruleType) {
    case 'FIXED':
      return new FixedFeeStrategy(rule.fixedAmount);
    case 'PERCENTAGE':
      return new PercentageFeeStrategy(rule.percentageRate, rule.minimumFee);
    case 'TIERED':
      return new TieredFeeStrategy(
        rule.tierThreshold,
        rule.lowerTierFee,
        rule.upperTierFee,
      );
  }
}
```

`fee-calculator.ts`:

```ts
import { Decimal } from 'decimal.js';
import { FeeRules, ServiceType } from './fee-rule';
import { createFeeStrategy } from './fee-strategy';

export class FeeCalculator {
  constructor(private readonly rules: FeeRules) {}

  calculate(
    serviceType: ServiceType,
    amount: Decimal,
  ): { fee: Decimal; total: Decimal } {
    const fee = createFeeStrategy(this.rules[serviceType]).calculateFee(amount);
    return { fee, total: amount.plus(fee) };
  }
}
```

`fee-rule.ts` holds the configuration types. It is the same before and after.

## 5. Test results

The same spec file, `fee-calculator.spec.ts`, ran against both versions without any edit.

| | Before | After |
|---|---|---|
| Fee calculator tests | 16 passed, 0 failed | 16 passed, 0 failed |

`fee-strategy.spec.ts` was added after the refactoring. Its one test checks that each rule type selects the right strategy.

To check that the tests detect errors, three rules were broken one at a time and then restored:

| Temporary change | Tests that failed |
|---|---|
| `ROUND_HALF_UP` changed to `ROUND_HALF_EVEN` | 3 |
| Tier boundary changed from "at most 200" to "below 200" | 1 |
| Minimum percentage fee removed | 2 |

## 6. Proposed critique (AI draft)

Benefits:

- Each formula is in its own class, with only the values it needs.
- A new formula needs a new class, a new rule type and one new `case`. The existing formulas and the calculator do not change.
- If a rule type has no `case`, TypeScript reports an error at build time.

Trade-offs and points to question:

- The condition did not disappear. It moved from the calculator to `createFeeStrategy`.
- For three formulas of one to four lines, the conditional version is shorter and easy to read. The pattern pays off mainly if new formulas are added.
- A strategy object is created for every calculation. This keeps changed fee values effective immediately, at a very small cost.

## 7. Person 3's critique

The Strategy Pattern makes adding new fee calculation rules easier without modifying existing strategies. Although the current formulas are simple enough for if/else statements, I think Strategy is more suitable for future expansion.
