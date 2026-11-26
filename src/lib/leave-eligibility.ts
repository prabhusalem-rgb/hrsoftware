import { Employee, LeaveType } from '@/types';

/**
 * Check if an employee is eligible for a given leave type
 * Returns { eligible: boolean; reason?: string }
 */
export function checkLeaveEligibility(employee: Employee | undefined, leaveType: LeaveType | undefined): { eligible: boolean; reason?: string } {
  if (!employee || !leaveType) {
    return { eligible: true }; // No restriction if data missing
  }

  const leaveName = (leaveType.name || '').toLowerCase();
  const empGender = (employee.gender || '').toLowerCase();
  const empReligion = (employee.religion || '').toLowerCase();

  // Maternity Leave: only for female employees (Article 83)
  if (leaveName.includes('maternity')) {
    if (empGender && empGender !== 'female') {
      return {
        eligible: false,
        reason: 'Maternity leave is only available for female employees'
      };
    }
  }

  // Paternity Leave: only for male employees (Article 84 Item 2)
  if (leaveName.includes('paternity')) {
    if (empGender && empGender !== 'male') {
      return {
        eligible: false,
        reason: 'Paternity leave is only available for male employees'
      };
    }
  }

  // Childcare Leave: only for female employees (Article 83)
  if (leaveName.includes('childcare')) {
    if (empGender && empGender !== 'female') {
      return {
        eligible: false,
        reason: 'Childcare unpaid leave is only available for female employees'
      };
    }
  }

  // Iddah Leave (Muslim Widow): female Muslim employees (Article 84 Item 8)
  if (leaveName.includes('iddah') && leaveName.includes('muslim') && !leaveName.includes('non-muslim')) {
    if (empGender && empGender !== 'female') {
      return {
        eligible: false,
        reason: 'Iddah leave is only available for female employees'
      };
    }
    if (empReligion && empReligion !== 'muslim') {
      return {
        eligible: false,
        reason: 'Iddah leave for Muslim widows is only available for Muslim employees'
      };
    }
  }

  // Iddah Leave (Non-Muslim Widow): female employees (Article 84 Item 8)
  if (leaveName.includes('iddah') && leaveName.includes('non-muslim')) {
    if (empGender && empGender !== 'female') {
      return {
        eligible: false,
        reason: 'Iddah leave is only available for female employees'
      };
    }
  }

  // Hajj Leave: only for Muslim employees (Article 84 Item 4)
  if (leaveName.includes('hajj')) {
    if (empReligion && empReligion !== 'muslim') {
      return {
        eligible: false,
        reason: 'Hajj leave is only available for Muslim employees'
      };
    }
  }

  return { eligible: true };
}
