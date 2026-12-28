// ============================================================
// Leave Calculations — Oman Labour Law (Royal Decree 53/2023)
// Handles annual leave accrual, sick leave pay tiers, and
// leave balance management.
// ============================================================

import { format, parseISO } from 'date-fns';

/**
 * Helper: Convert date to year*12 + month index (1-12) matching PostgreSQL DATE_PART('year')*12 + DATE_PART('month')
 * This gives inclusive month counting — any day in a calendar month counts as that full month.
 */
function toMonthIndex(d: Date): number {
  return d.getFullYear() * 12 + (d.getMonth() + 1);
}

/**
 * Annual leave entitlement per company policy:
 * - Accrues at 2.5 days per month of service
 * - Maximum 30 days per year
 * - Must have at least 6 months of total service to qualify for any entitlement
 * - Pro-rated for partial years based on actual months worked
 *
 * PROGRESSIVE ACCRUAL:
 * - For past years (or when `fullYear: true`): uses Dec 31 of `year` (full-year calculation)
 * - For the current year: calculates accrued-to-date using only FULLY COMPLETED months (current month excluded)
 * - For future years (`year > currentYear`, unless `fullYear: true`): returns 0 (0 months completed yet;
 *   available leave at the start of a future year comes from `carried_forward` from the prior year)
 */
export function calculateAnnualLeaveEntitlement(
  joinDate: string,
  year: number,
  options?: {
    fullYear?: boolean;
    referenceDate?: Date;
  }
): number {
  const join = new Date(joinDate);
  const now = options?.referenceDate ?? new Date();
  const currentYear = now.getFullYear();
  const fullYear = options?.fullYear ?? false;

  // Future years have 0 completed months under progressive accrual
  if (!fullYear && year > currentYear) {
    return 0;
  }

  const isCurrentYear = !fullYear && year === currentYear;
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31);

  // Progressive cutoff:
  // - For CURRENT year (non-fullYear): use LAST DAY OF PREVIOUS MONTH (only fully completed months)
  // - For past/historical year (or fullYear): use year end (full entitlement)
  const cutoff = isCurrentYear
    ? new Date(now.getFullYear(), now.getMonth(), 0)  // last day of previous month
    : yearEnd;

  // If joined after cutoff, no entitlement
  if (join > cutoff) return 0;

  // Total months of service up to cutoff (inclusive) — for 6-month eligibility
  const totalMonthsService = toMonthIndex(cutoff) - toMonthIndex(join) + 1;

  // Must have 6 months service to qualify for any entitlement
  if (totalMonthsService < 6) return 0;

  // Check service at end of previous year to see if they were already eligible then
  const prevYearEnd = new Date(year - 1, 11, 31);
  const totalMonthsAtPrevYearEnd = toMonthIndex(prevYearEnd) - toMonthIndex(join) + 1;
  const didNotQualifyLastYear = totalMonthsAtPrevYearEnd < 6;

  // Effective start:
  // - If they just qualified this year (and joined in a previous year), start from join date
  // - Otherwise, start from later of join date or year start
  const effectiveStart = (didNotQualifyLastYear && join < yearStart)
    ? join
    : (join > yearStart ? join : yearStart);

  if (effectiveStart > cutoff) return 0;

  // Months of service in this year (plus any previously "locked" months if just qualifying)
  const monthsInYear = toMonthIndex(cutoff) - toMonthIndex(effectiveStart) + 1;
  if (monthsInYear < 0) return 0;

  // Accrual: 2.5 days per month worked, capped at 30 days
  const entitlement = Math.round(monthsInYear * 2.5 * 10) / 10;
  return Math.min(entitlement, 30);
}

/**
 * Carry-forward: max 30 days per Oman law (statutory helper)
 */
export function calculateCarryForward(unusedDays: number): number {
  return Math.min(unusedDays, 30);
}

/**
 * First calendar year that rolls over `carried_forward` from `year - 1`.
 * 2026 is the system's baseline year where `employees.opening_leave_balance` represents
 * each employee's opening balance as of Jan 1, 2026.
 */
export const LEAVE_ROLLOVER_START_YEAR = 2027;

/**
 * Calculate annual leave carried_forward for `year` from `year - 1`'s ending balance.
 * Company policy:
 * - Rollover applies starting from `LEAVE_ROLLOVER_START_YEAR` (2027); earlier years use `openingLeaveBalance`
 * - Uncapped positive rollover (HR manages expired days manually via `lapsed`)
 * - Negative balances (overdrafts) also carry forward into the next year
 * - Falls back to `openingLeaveBalance` ONLY when no prior-year balance record exists
 */
export function calculateCarryForwardFromPreviousYear(
  previousYearRecord: {
    entitled?: number | null;
    carried_forward?: number | null;
    used?: number | null;
    lapsed?: number | null;
  } | null | undefined,
  openingLeaveBalance: number,
  options?: {
    /** Target calendar year being calculated (rollover only applies when >= LEAVE_ROLLOVER_START_YEAR) */
    targetYear?: number;
    /** Override prior year's entitled with its full-year entitlement (e.g., rolling into next year before Dec 31) */
    priorYearFullEntitlement?: number;
  }
): number {
  if (options?.targetYear !== undefined && options.targetYear < LEAVE_ROLLOVER_START_YEAR) {
    return Math.round((Number(openingLeaveBalance) || 0) * 10) / 10;
  }

  if (!previousYearRecord) {
    return Math.round((Number(openingLeaveBalance) || 0) * 10) / 10;
  }

  const prevEntitled = options?.priorYearFullEntitlement !== undefined
    ? Number(options.priorYearFullEntitlement)
    : Number(previousYearRecord.entitled || 0);
  const prevCarried = Number(previousYearRecord.carried_forward || 0);
  const prevUsed = Number(previousYearRecord.used || 0);
  const prevLapsed = Number(previousYearRecord.lapsed || 0);

  const endingBalance = prevEntitled + prevCarried - prevUsed - prevLapsed;
  return Math.round(endingBalance * 10) / 10;
}

/**
 * Sick leave pay tiers per Oman law:
 * Days 1–21:   100% of gross wage
 * Days 22–35:  75%
 * Days 36–70:  50%
 * Days 71–182: 35%
 * Max: 182 calendar days per year
 */
export function calculateSickLeavePay(
  totalSickDays: number,
  dailyGrossWage: number
): number {
  const tiers = [
    { maxDay: 21, rate: 1.0 },
    { maxDay: 35, rate: 0.75 },
    { maxDay: 70, rate: 0.50 },
    { maxDay: 182, rate: 0.35 },
  ];

  let totalPay = 0;
  let daysRemaining = Math.min(totalSickDays, 182);
  let previousMax = 0;

  for (const tier of tiers) {
    if (daysRemaining <= 0) break;
    const daysInTier = Math.min(daysRemaining, tier.maxDay - previousMax);
    totalPay += daysInTier * dailyGrossWage * tier.rate;
    daysRemaining -= daysInTier;
    previousMax = tier.maxDay;
  }

  return Math.round(totalPay * 1000) / 1000; // 3 decimal OMR
}

/**
 * Leave encashment value for settlement
 * Basic salary / 30 × number of days
 */
export function calculateLeaveEncashment(
  basicSalary: number,
  encashmentDays: number
): number {
  const salary = Number(basicSalary) || 0;
  const days = Number(encashmentDays) || 0;
  if (salary <= 0 || days <= 0) return 0;
  const dailyRate = salary / 30;
  const result = dailyRate * days;
  return isNaN(result) ? 0 : Math.round(result * 1000) / 1000;
}

/**
 * Calculate leave days between two dates (inclusive)
 * Uses UTC to avoid timezone-related off-by-one errors
 */
export function calculateLeaveDays(startDate: string, endDate: string): number {
  // Parse YYYY-MM-DD strings directly to UTC
  const parse = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return { y, m, d };
  };
  const s = parse(startDate);
  const e = parse(endDate);
  const startUtc = Date.UTC(s.y, s.m - 1, s.d);
  const endUtc = Date.UTC(e.y, e.m - 1, e.d);
  const msPerDay = 1000 * 60 * 60 * 24;
  const diff = Math.floor((endUtc - startUtc) / msPerDay) + 1;
  return diff >= 1 ? diff : 0;
}
/**
 * Calculate the monetary value of unused leave days (Encashment / Vacation Pay).
 * Rule:
 * - Omani nationals, Indirect Staff, or Direct Staff with basic > 250: Gross Salary / 30 * Days
 * - Direct Staff (Basic <= 250 OMR): (Basic pay + all allowances except food allowance) / 30 * Days
 */
export function calculateLeaveEncashmentValue(
  employee: any,
  days: number
): number {
  if (days <= 0 || !employee) return 0;

  const nationality = (employee.nationality || '').toUpperCase();
  const isOmani = nationality === 'OMAN' || nationality === 'OMN' || nationality === 'OMANI';
  const basicSalary = Number(employee.basic_salary || 0);
  const grossSalary = Number(employee.gross_salary || 0);
  const foodAllowance = Number(employee.food_allowance || 0);

  const isGrossSalaryBasis = isOmani || 
                             employee.category === 'INDIRECT_STAFF' || 
                             basicSalary > 250;

  let salaryBasis: number;
  if (isGrossSalaryBasis) {
    salaryBasis = grossSalary > 0 ? grossSalary : basicSalary;
  } else {
    // Direct Staff with basic <= 250 OMR: Basic pay + all allowances except food allowance
    if (grossSalary > 0) {
      salaryBasis = Math.max(basicSalary, grossSalary - foodAllowance);
    } else {
      const otherAllowances = Number(employee.housing_allowance || 0) +
                              Number(employee.transport_allowance || 0) +
                              Number(employee.special_allowance || 0) +
                              Number(employee.site_allowance || 0) +
                              Number(employee.other_allowance || 0);
      salaryBasis = basicSalary + otherAllowances;
    }
  }

  if (isNaN(salaryBasis) || salaryBasis <= 0) return 0;

  const result = (salaryBasis / 30) * days;
  return isNaN(result) ? 0 : Math.round(result * 1000) / 1000;
}
