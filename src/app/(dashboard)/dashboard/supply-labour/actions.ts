'use server';

import { revalidatePath } from 'next/cache';
import { requireModulePermission } from '@/lib/auth/server-permissions';
import {
  supplyLabourSchema,
  supplierAgencySchema,
  type SupplyLabourInput,
  type SupplyLabourFormData,
  type SupplierAgencyInput
} from '@/lib/validations/schemas';
import {
  Employee,
  SupplierAgency,
  SupplyLabourDailyRecord,
  SupplyLabourWorkerTimesheet,
  SupplyLabourAgencyTimesheetGroup,
  SupplyLabourMonthlyTimesheetReport,
} from '@/types';

/**
 * Fetch all supply labour workers for a company.
 */
export async function getSupplyLabourWorkers(targetCompanyId?: string, supplierFilter?: string) {
  try {
    const { profile, supabase } = await requireModulePermission('attendance', 'read', targetCompanyId);
    const companyId = targetCompanyId || profile.company_id;

    if (!companyId) {
      return [];
    }

    let query = supabase
      .from('employees')
      .select(`
        id,
        company_id,
        emp_code,
        name_en,
        civil_id,
        id_type,
        emergency_contact_phone,
        supplier_name,
        category,
        basic_salary,
        gross_salary,
        bank_name,
        bank_iban,
        status,
        department,
        designation,
        join_date,
        created_at,
        updated_at
      `)
      .eq('company_id', companyId)
      .eq('category', 'SUPPLY_LABOUR')
      .order('name_en');

    if (supplierFilter && supplierFilter !== 'all') {
      query = query.eq('supplier_name', supplierFilter);
    }

    const { data, error } = await query;
    if (error) {
      if (error.message?.includes('supplier_name') || (error as any).code === '42703') {
        const fb = await supabase
          .from('employees')
          .select(`
            id,
            company_id,
            emp_code,
            name_en,
            civil_id,
            id_type,
            emergency_contact_phone,
            category,
            basic_salary,
            gross_salary,
            bank_name,
            bank_iban,
            status,
            department,
            designation,
            join_date,
            created_at,
            updated_at
          `)
          .eq('company_id', companyId)
          .eq('category', 'SUPPLY_LABOUR')
          .order('name_en');
        return ((fb.data || []).map((e: any) => ({
          ...e,
          supplier_name: '',
          contact_phone: e.emergency_contact_phone || '',
        }))) as unknown as Employee[];
      }
      console.error('[getSupplyLabourWorkers] Database error:', error);
      return [];
    }

    return ((data || []).map((e: any) => ({
      ...e,
      contact_phone: e.emergency_contact_phone || '',
      supplier_name: e.supplier_name || '',
    }))) as unknown as Employee[];
  } catch (err: any) {
    console.error('[getSupplyLabourWorkers] Caught error:', err);
    return [];
  }
}

/**
 * Get distinct list of active suppliers for filtering and selection.
 */
export async function getSuppliersList(targetCompanyId?: string): Promise<string[]> {
  try {
    const { profile, supabase } = await requireModulePermission('attendance', 'read', targetCompanyId);
    const companyId = targetCompanyId || profile.company_id;

    if (!companyId) return [];

    const namesSet = new Set<string>();

    // 1. Try to fetch active agencies from supplier_agencies
    try {
      const { data: agencies } = await supabase
        .from('supplier_agencies')
        .select('name')
        .eq('company_id', companyId)
        .eq('status', 'active');

      (agencies || []).forEach((a: any) => {
        const n = (a.name || '').trim();
        if (n) namesSet.add(n);
      });
    } catch {
      // Table may not exist yet
    }

    // 2. Fetch distinct supplier_name from employees
    const { data: employeeSuppliers } = await supabase
      .from('employees')
      .select('supplier_name')
      .eq('company_id', companyId)
      .eq('category', 'SUPPLY_LABOUR')
      .not('supplier_name', 'is', null)
      .neq('supplier_name', '');

    (employeeSuppliers || []).forEach((row: any) => {
      const n = (row.supplier_name || '').trim();
      if (n) namesSet.add(n);
    });

    return Array.from(namesSet).sort();
  } catch (err: any) {
    console.warn('[getSuppliersList] Caught error:', err);
    return [];
  }
}

/**
 * Fetch all supplier agencies for a company with their active worker counts.
 */
export async function getSupplierAgencies(targetCompanyId?: string): Promise<SupplierAgency[]> {
  try {
    const { profile, supabase } = await requireModulePermission('attendance', 'read', targetCompanyId);
    const companyId = targetCompanyId || profile.company_id;

    if (!companyId) return [];

    // Fetch workers to compute counts
    const { data: workers } = await supabase
      .from('employees')
      .select('supplier_name, status')
      .eq('company_id', companyId)
      .eq('category', 'SUPPLY_LABOUR');

    const workerCountMap = new Map<string, number>();
    (workers || []).forEach((w: any) => {
      const sName = (w.supplier_name || '').trim().toLowerCase();
      if (sName) {
        workerCountMap.set(sName, (workerCountMap.get(sName) || 0) + 1);
      }
    });

    // Try fetching from supplier_agencies table
    const { data: agencies, error } = await supabase
      .from('supplier_agencies')
      .select('*')
      .eq('company_id', companyId)
      .order('name');

    if (error) {
      // Graceful fallback if table is not yet migrated in Supabase
      console.warn('[getSupplierAgencies] supplier_agencies query failed, falling back to distinct suppliers from employees:', error.message);
      const distinctNames = Array.from(workerCountMap.keys());
      return distinctNames.map(name => {
        const originalWorker = (workers || []).find((w: any) => (w.supplier_name || '').trim().toLowerCase() === name);
        const displayName = (originalWorker?.supplier_name || name).trim();
        return {
          id: `derived-${encodeURIComponent(displayName)}`,
          company_id: companyId,
          name: displayName,
          cr_number: '',
          contact_person: '',
          contact_phone: '',
          contact_email: '',
          address: '',
          notes: '',
          status: 'active' as const,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          worker_count: workerCountMap.get(name) || 0,
        };
      });
    }

    return (agencies || []).map((a: any) => ({
      ...a,
      worker_count: workerCountMap.get((a.name || '').trim().toLowerCase()) || 0,
    }));
  } catch (err: any) {
    console.error('[getSupplierAgencies] Caught error:', err);
    return [];
  }
}

/**
 * Create a new supplier agency record.
 */
export async function createSupplierAgency(formData: SupplierAgencyInput): Promise<SupplierAgency> {
  const validated = supplierAgencySchema.parse(formData);
  const { profile, supabase } = await requireModulePermission('attendance', 'create', validated.company_id);

  // Check for duplicate agency name within company
  const { data: existing } = await supabase
    .from('supplier_agencies')
    .select('id, name')
    .eq('company_id', validated.company_id)
    .ilike('name', validated.name.trim())
    .maybeSingle();

  if (existing) {
    throw new Error(`A supplier agency with the name "${validated.name.trim()}" already exists in this company.`);
  }

  const { data, error } = await supabase
    .from('supplier_agencies')
    .insert({
      company_id: validated.company_id,
      name: validated.name.trim(),
      cr_number: validated.cr_number?.trim() || '',
      contact_person: validated.contact_person?.trim() || '',
      contact_phone: validated.contact_phone?.trim() || '',
      contact_email: validated.contact_email?.trim() || '',
      address: validated.address?.trim() || '',
      notes: validated.notes?.trim() || '',
      status: validated.status || 'active',
    })
    .select()
    .single();

  if (error) {
    console.error('[createSupplierAgency] Insert error:', error);
    if (error.code === '42P01' || error.message?.includes('supplier_agencies') || (error as any).code === 'PGRST205') {
      throw new Error('Database table "supplier_agencies" is not yet created. Please run migration 133 in your Supabase SQL Editor.');
    }
    throw new Error(error.message || 'Failed to create supplier agency');
  }

  revalidatePath('/dashboard/supply-labour');
  return data;
}

/**
 * Update an existing supplier agency record.
 */
export async function updateSupplierAgency(
  agencyId: string,
  formData: Partial<SupplierAgencyInput>
): Promise<SupplierAgency> {
  const { profile, supabase } = await requireModulePermission('attendance', 'update');

  const { data: existing, error: fetchErr } = await supabase
    .from('supplier_agencies')
    .select('*')
    .eq('id', agencyId)
    .single();

  if (fetchErr || !existing) {
    throw new Error('Supplier agency not found.');
  }

  if (profile.role !== 'super_admin' && profile.company_id && existing.company_id !== profile.company_id) {
    throw new Error('Unauthorized to modify agency for another company.');
  }

  const updatePayload: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };

  if (formData.name !== undefined) updatePayload.name = formData.name.trim();
  if (formData.cr_number !== undefined) updatePayload.cr_number = formData.cr_number.trim();
  if (formData.contact_person !== undefined) updatePayload.contact_person = formData.contact_person.trim();
  if (formData.contact_phone !== undefined) updatePayload.contact_phone = formData.contact_phone.trim();
  if (formData.contact_email !== undefined) updatePayload.contact_email = formData.contact_email.trim();
  if (formData.address !== undefined) updatePayload.address = formData.address.trim();
  if (formData.notes !== undefined) updatePayload.notes = formData.notes.trim();
  if (formData.status !== undefined) updatePayload.status = formData.status;

  const { data, error } = await supabase
    .from('supplier_agencies')
    .update(updatePayload)
    .eq('id', agencyId)
    .select()
    .single();

  if (error) {
    console.error('[updateSupplierAgency] Update error:', error);
    throw new Error(error.message || 'Failed to update supplier agency');
  }

  // If agency name changed, cascade the name change to workers' supplier_name
  if (formData.name && formData.name.trim() !== existing.name) {
    try {
      await supabase
        .from('employees')
        .update({ supplier_name: formData.name.trim() })
        .eq('company_id', existing.company_id)
        .eq('category', 'SUPPLY_LABOUR')
        .eq('supplier_name', existing.name);
    } catch (cascadeErr) {
      console.warn('[updateSupplierAgency] Failed to cascade supplier_name to employees:', cascadeErr);
    }
  }

  revalidatePath('/dashboard/supply-labour');
  return data;
}

/**
 * Delete a supplier agency record.
 */
export async function deleteSupplierAgency(
  agencyId: string,
  agencyName: string
): Promise<{ success: boolean; message: string }> {
  const { profile, supabase } = await requireModulePermission('attendance', 'delete');

  const { data: existing, error: fetchErr } = await supabase
    .from('supplier_agencies')
    .select('id, company_id, name')
    .eq('id', agencyId)
    .single();

  if (fetchErr || !existing) {
    throw new Error('Supplier agency not found.');
  }

  if (profile.role !== 'super_admin' && profile.company_id && existing.company_id !== profile.company_id) {
    throw new Error('Unauthorized to delete agency for another company.');
  }

  // Check if active supply labour workers are assigned to this agency
  const { count } = await supabase
    .from('employees')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', existing.company_id)
    .eq('category', 'SUPPLY_LABOUR')
    .eq('supplier_name', existing.name);

  if (count && count > 0) {
    throw new Error(`Cannot delete agency "${existing.name}" because ${count} supply labour worker(s) are currently assigned to it. Please reassign those workers first.`);
  }

  const { error: delErr } = await supabase
    .from('supplier_agencies')
    .delete()
    .eq('id', agencyId);

  if (delErr) {
    throw new Error(delErr.message || 'Failed to delete supplier agency');
  }

  revalidatePath('/dashboard/supply-labour');
  return { success: true, message: `Agency "${existing.name}" deleted successfully.` };
}

/**
 * Generate next sequential supply labour code: SL-001, SL-002, etc.
 */
async function generateNextSupplyLabourCode(supabase: any, companyId: string): Promise<string> {
  const { data } = await supabase
    .from('employees')
    .select('emp_code')
    .eq('company_id', companyId)
    .eq('category', 'SUPPLY_LABOUR');

  const existingCodes = (data || []).map((e: any) => e.emp_code || '');
  const slNumbers = existingCodes
    .map((code: string) => {
      const match = code.match(/SL-(\d+)/i);
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter((n: number) => !isNaN(n) && n > 0);

  const nextNumber = slNumbers.length > 0 ? Math.max(...slNumbers) + 1 : 1;
  return `SL-${String(nextNumber).padStart(3, '0')}`;
}

/**
 * Create a new supply labour worker record.
 */
export async function createSupplyLabourWorker(formData: SupplyLabourInput) {
  const validated = supplyLabourSchema.parse(formData);
  const { profile, supabase } = await requireModulePermission('attendance', 'create', validated.company_id);

  // Generate sequential code if not provided
  let empCode = validated.emp_code?.trim();
  if (!empCode) {
    empCode = await generateNextSupplyLabourCode(supabase, validated.company_id);
  }

  // Check for duplicate emp_code in company
  const { data: existingCode } = await supabase
    .from('employees')
    .select('id')
    .eq('company_id', validated.company_id)
    .eq('emp_code', empCode)
    .maybeSingle();

  if (existingCode) {
    throw new Error(`Worker code ${empCode} already exists in this company.`);
  }

  // Insert payload
  const insertPayload: Record<string, any> = {
    company_id: validated.company_id,
    emp_code: empCode,
    name_en: validated.name_en.trim(),
    id_type: 'civil_id',
    civil_id: validated.civil_id.trim(),
    emergency_contact_phone: validated.contact_phone.trim(),
    category: 'SUPPLY_LABOUR',
    basic_salary: Number(validated.gross_salary),
    housing_allowance: 0,
    transport_allowance: 0,
    food_allowance: 0,
    special_allowance: 0,
    site_allowance: 0,
    other_allowance: 0,
    bank_name: validated.bank_name?.trim() || '',
    bank_iban: validated.bank_iban?.trim() || '',
    status: validated.status || 'active',
    department: validated.department?.trim() || 'Operations',
    designation: validated.designation?.trim() || 'Supply Labour',
    join_date: new Date().toISOString().split('T')[0],
    nationality: 'INDIAN', // Default nationality placeholder for non-Omani supply labour
  };

  if (validated.supplier_name?.trim()) {
    insertPayload.supplier_name = validated.supplier_name.trim();
  }

  let { data, error } = await supabase
    .from('employees')
    .insert(insertPayload)
    .select()
    .single();

  if (error && (error.message?.includes('supplier_name') || (error as any).code === '42703')) {
    delete insertPayload.supplier_name;
    const retry = await supabase
      .from('employees')
      .insert(insertPayload)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    console.error('[createSupplyLabourWorker] Insert error:', error);
    throw new Error(error.message);
  }

  revalidatePath('/dashboard/supply-labour');
  revalidatePath('/dashboard/timesheets');
  return data;
}

/**
 * Update an existing supply labour worker.
 */
export async function updateSupplyLabourWorker(
  id: string,
  formData: Partial<SupplyLabourInput>
) {
  const { profile, supabase } = await requireModulePermission('attendance', 'update');

  const { data: existing, error: fetchErr } = await supabase
    .from('employees')
    .select('id, company_id, category')
    .eq('id', id)
    .single();

  if (fetchErr || !existing) {
    throw new Error('Supply labour worker not found.');
  }

  if (profile.role !== 'super_admin' && profile.company_id && existing.company_id !== profile.company_id) {
    throw new Error('Unauthorized to modify worker for another company.');
  }

  const updatePayload: Record<string, any> = {};
  if (formData.name_en !== undefined) updatePayload.name_en = formData.name_en.trim();
  if (formData.civil_id !== undefined) updatePayload.civil_id = formData.civil_id.trim();
  if (formData.contact_phone !== undefined) {
    updatePayload.emergency_contact_phone = formData.contact_phone.trim();
  }
  if (formData.supplier_name !== undefined) updatePayload.supplier_name = formData.supplier_name.trim();
  if (formData.bank_name !== undefined) updatePayload.bank_name = formData.bank_name.trim();
  if (formData.bank_iban !== undefined) updatePayload.bank_iban = formData.bank_iban.trim();
  if (formData.status !== undefined) updatePayload.status = formData.status;
  if (formData.gross_salary !== undefined) {
    updatePayload.basic_salary = Number(formData.gross_salary);
  }
  if (formData.designation !== undefined) updatePayload.designation = formData.designation.trim();

  let { data, error } = await supabase
    .from('employees')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .single();

  if (error && (error.message?.includes('supplier_name') || (error as any).code === '42703')) {
    delete updatePayload.supplier_name;
    const retry = await supabase
      .from('employees')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    console.error('[updateSupplyLabourWorker] Update error:', error);
    throw new Error(error.message);
  }

  revalidatePath('/dashboard/supply-labour');
  revalidatePath('/dashboard/timesheets');
  return data;
}

/**
 * Delete or terminate a supply labour worker.
 */
export async function deleteSupplyLabourWorker(id: string) {
  const { profile, supabase } = await requireModulePermission('attendance', 'delete');

  const { data: existing, error: fetchErr } = await supabase
    .from('employees')
    .select('id, company_id')
    .eq('id', id)
    .single();

  if (fetchErr || !existing) throw new Error('Worker not found.');

  if (profile.role !== 'super_admin' && profile.company_id && existing.company_id !== profile.company_id) {
    throw new Error('Unauthorized to delete worker for another company.');
  }

  // Check if timesheets reference this worker
  const { count } = await supabase
    .from('timesheets')
    .select('id', { count: 'exact', head: true })
    .eq('employee_id', id);

  if (count && count > 0) {
    // If timesheets exist, soft-inactivate instead of destroying historical records
    const { error: updateErr } = await supabase
      .from('employees')
      .update({ status: 'terminated' })
      .eq('id', id);

    if (updateErr) throw new Error(updateErr.message);
    revalidatePath('/dashboard/supply-labour');
    return { inactivated: true, message: `Worker has ${count} timesheet entries. Status set to Terminated/Inactive.` };
  }

  const { error: deleteErr } = await supabase
    .from('employees')
    .delete()
    .eq('id', id);

  if (deleteErr) throw new Error(deleteErr.message);

  revalidatePath('/dashboard/supply-labour');
  revalidatePath('/dashboard/timesheets');
  return { deleted: true };
}

export interface SupplyLabourMonthlyTimesheetParams {
  companyId?: string;
  month: string; // 'YYYY-MM'
  labourType?: 'all' | 'independent' | 'agency';
  agencyName?: string;
  projectId?: string;
  onlyWithHours?: boolean;
}

/**
 * Generate monthly timesheet calculation and breakdown for Supply Labour workers.
 * Supports Independent Labours (Direct) and Agency Labours with full day-by-day logs.
 * Applies Condition 6 formula: Overtime rate = gross_salary / 240 (without 1.25 markup).
 */
export async function getSupplyLabourMonthlyTimesheet(
  params: SupplyLabourMonthlyTimesheetParams
): Promise<SupplyLabourMonthlyTimesheetReport | null> {
  try {
    const { profile, supabase } = await requireModulePermission('attendance', 'read', params.companyId);
    const companyId = params.companyId || profile.company_id;

    if (!companyId || !params.month) return null;

    const [yearStr, monthStr] = params.month.split('-');
    const year = parseInt(yearStr, 10);
    const monthNum = parseInt(monthStr, 10);
    if (isNaN(year) || isNaN(monthNum) || monthNum < 1 || monthNum > 12) return null;

    const daysInMonth = new Date(year, monthNum, 0).getDate();
    const startDate = `${params.month}-01`;
    const endDate = `${params.month}-${String(daysInMonth).padStart(2, '0')}`;

    // 1. Fetch Supply Labour workers
    const empQuery = supabase
      .from('employees')
      .select(`
        id,
        company_id,
        emp_code,
        name_en,
        civil_id,
        emergency_contact_phone,
        supplier_name,
        category,
        basic_salary,
        gross_salary,
        bank_name,
        bank_iban,
        status,
        designation
      `)
      .eq('company_id', companyId)
      .eq('category', 'SUPPLY_LABOUR')
      .order('name_en');

    const { data: rawEmployees, error: empErr } = await empQuery;
    if (empErr) {
      console.error('[getSupplyLabourMonthlyTimesheet] Employee fetch error:', empErr);
      return null;
    }

    const isIndependentHelper = (s?: string | null) => {
      if (!s) return true;
      const trimmed = s.trim().toLowerCase();
      return trimmed === '' || trimmed === 'direct' || trimmed === '__none__';
    };

    // Filter employees based on labourType & agencyName
    const filteredEmployees = (rawEmployees || []).filter((emp: any) => {
      const independent = isIndependentHelper(emp.supplier_name);
      if (params.labourType === 'independent') {
        return independent;
      }
      if (params.labourType === 'agency') {
        if (independent) return false;
        if (params.agencyName && params.agencyName !== 'all') {
          return (emp.supplier_name || '').trim().toLowerCase() === params.agencyName.trim().toLowerCase();
        }
        return true;
      }
      // 'all'
      if (params.agencyName && params.agencyName !== 'all') {
        return (emp.supplier_name || '').trim().toLowerCase() === params.agencyName.trim().toLowerCase();
      }
      return true;
    });

    if (filteredEmployees.length === 0) {
      return {
        month: params.month,
        startDate,
        endDate,
        daysInMonth,
        workers: [],
        groups: [],
        summary: {
          total_workers: 0,
          active_workers_with_hours: 0,
          total_independent_workers: 0,
          total_agency_workers: 0,
          total_days_worked: 0,
          total_regular_hours: 0,
          total_normal_ot_hours: 0,
          total_holiday_ot_hours: 0,
          total_ot_hours: 0,
          total_regular_cost: 0,
          total_ot_cost: 0,
          total_cost: 0,
        },
      };
    }

    const employeeIds = filteredEmployees.map((e: any) => e.id);

    // 2. Fetch timesheets with pagination (batches of 1000)
    const BATCH_SIZE = 1000;
    let allTimesheets: any[] = [];
    let page = 0;
    let hasMore = true;

    while (hasMore) {
      let tsQuery = supabase
        .from('timesheets')
        .select(`
          id,
          employee_id,
          project_id,
          date,
          day_type,
          hours_worked,
          overtime_hours,
          reason,
          projects(id, name)
        `)
        .eq('company_id', companyId)
        .gte('date', startDate)
        .lte('date', endDate)
        .in('employee_id', employeeIds)
        .range(page * BATCH_SIZE, (page + 1) * BATCH_SIZE - 1);

      if (params.projectId && params.projectId !== 'all') {
        tsQuery = tsQuery.eq('project_id', params.projectId);
      }

      const { data: pageData, error: pageErr } = await tsQuery;
      if (pageErr) {
        console.error('[getSupplyLabourMonthlyTimesheet] Timesheet query error:', pageErr);
        break;
      }

      if (pageData && pageData.length > 0) {
        allTimesheets = [...allTimesheets, ...pageData];
        hasMore = pageData.length === BATCH_SIZE;
        page++;
      } else {
        hasMore = false;
      }
    }

    // Map timesheets by employee_id -> day (1-31)
    const timesheetMap = new Map<string, Map<number, any>>();
    allTimesheets.forEach((ts: any) => {
      const empId = ts.employee_id;
      if (!timesheetMap.has(empId)) {
        timesheetMap.set(empId, new Map());
      }
      const dayNum = parseInt(ts.date.split('-')[2], 10);
      timesheetMap.get(empId)!.set(dayNum, ts);
    });

    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    // 3. Process each worker
    const workerTimesheets: SupplyLabourWorkerTimesheet[] = [];

    for (const emp of filteredEmployees) {
      const empTsMap = timesheetMap.get(emp.id) || new Map<number, any>();
      const isIndependent = isIndependentHelper(emp.supplier_name);
      const grossSalary = Number(emp.gross_salary || emp.basic_salary || 0);

      // Supply Labour formulas:
      // Regular hourly rate = gross_salary / 208 (26 days * 8 hours)
      // Overtime hourly rate = gross_salary / 240 (Condition 6: no 1.25 multiplier)
      const regularRate = grossSalary > 0 ? grossSalary / 208 : 0;
      const otRate = grossSalary > 0 ? grossSalary / 240 : 0;

      let daysWorked = 0;
      let regularHours = 0;
      let normalOtHours = 0;
      let holidayOtHours = 0;
      let absenceDays = 0;
      const projectNamesSet = new Set<string>();
      const dailyRecords: Record<number, SupplyLabourDailyRecord> = {};

      for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${params.month}-${String(day).padStart(2, '0')}`;
        const dayDate = new Date(year, monthNum - 1, day);
        const dayOfWeek = dayNames[dayDate.getDay()];

        const ts = empTsMap.get(day);
        if (ts) {
          const hw = Number(ts.hours_worked || 0);
          const ot = Number(ts.overtime_hours || 0);
          const pName = ts.projects?.name || '';
          if (pName) projectNamesSet.add(pName);

          dailyRecords[day] = {
            date: dateStr,
            day,
            day_of_week: dayOfWeek,
            day_type: ts.day_type,
            hours_worked: hw,
            overtime_hours: ot,
            project_id: ts.project_id || undefined,
            project_name: pName,
            reason: ts.reason || '',
          };

          if (ts.day_type === 'working_day') {
            daysWorked += 1;
            regularHours += hw;
            normalOtHours += ot;
          } else if (ts.day_type === 'working_holiday') {
            daysWorked += 1;
            regularHours += 8; // Standard 8 hours for working holiday
            holidayOtHours += ot;
          } else if (ts.day_type === 'holiday_overtime') {
            holidayOtHours += ot;
          } else if (ts.day_type === 'absent') {
            absenceDays += 1;
          }
        } else {
          dailyRecords[day] = {
            date: dateStr,
            day,
            day_of_week: dayOfWeek,
            day_type: undefined,
            hours_worked: 0,
            overtime_hours: 0,
          };
        }
      }

      const totalOtHours = normalOtHours + holidayOtHours;
      const regularCost = regularHours * regularRate;
      const otCost = totalOtHours * otRate;
      const totalCost = regularCost + otCost;

      workerTimesheets.push({
        employee_id: emp.id,
        emp_code: emp.emp_code || '',
        name_en: emp.name_en || '',
        civil_id: emp.civil_id || '',
        contact_phone: emp.emergency_contact_phone || '',
        supplier_name: isIndependent ? '' : (emp.supplier_name || '').trim(),
        is_independent: isIndependent,
        designation: emp.designation || 'Supply Labour',
        gross_salary: grossSalary,
        bank_name: emp.bank_name || '',
        bank_iban: emp.bank_iban || '',
        days_worked: daysWorked,
        regular_hours: Math.round(regularHours * 10) / 10,
        normal_ot_hours: Math.round(normalOtHours * 10) / 10,
        holiday_ot_hours: Math.round(holidayOtHours * 10) / 10,
        total_ot_hours: Math.round(totalOtHours * 10) / 10,
        absence_days: absenceDays,
        regular_rate: Math.round(regularRate * 1000) / 1000,
        ot_rate: Math.round(otRate * 1000) / 1000,
        regular_cost: Math.round(regularCost * 1000) / 1000,
        ot_cost: Math.round(otCost * 1000) / 1000,
        total_cost: Math.round(totalCost * 1000) / 1000,
        projects: Array.from(projectNamesSet),
        daily_records: dailyRecords,
      });
    }

    // Filter by onlyWithHours if requested
    const finalWorkers = params.onlyWithHours
      ? workerTimesheets.filter(w => w.days_worked > 0 || w.total_ot_hours > 0)
      : workerTimesheets;

    // 4. Group by Agency / Independent
    const groupMap = new Map<string, SupplyLabourWorkerTimesheet[]>();
    finalWorkers.forEach(w => {
      const gKey = w.is_independent ? '__INDEPENDENT__' : (w.supplier_name || 'Other Agency');
      if (!groupMap.has(gKey)) {
        groupMap.set(gKey, []);
      }
      groupMap.get(gKey)!.push(w);
    });

    const groups: SupplyLabourAgencyTimesheetGroup[] = [];

    // Ensure Independent is first, then alphabetical agencies
    const sortedKeys = Array.from(groupMap.keys()).sort((a, b) => {
      if (a === '__INDEPENDENT__') return -1;
      if (b === '__INDEPENDENT__') return 1;
      return a.localeCompare(b);
    });

    for (const key of sortedKeys) {
      const gWorkers = groupMap.get(key)!;
      const isInd = key === '__INDEPENDENT__';
      const agencyName = isInd ? 'Direct / Independent Labours' : key;

      const gDays = gWorkers.reduce((acc, w) => acc + w.days_worked, 0);
      const gRegHours = gWorkers.reduce((acc, w) => acc + w.regular_hours, 0);
      const gNormOt = gWorkers.reduce((acc, w) => acc + w.normal_ot_hours, 0);
      const gHolOt = gWorkers.reduce((acc, w) => acc + w.holiday_ot_hours, 0);
      const gTotOt = gWorkers.reduce((acc, w) => acc + w.total_ot_hours, 0);
      const gRegCost = gWorkers.reduce((acc, w) => acc + w.regular_cost, 0);
      const gOtCost = gWorkers.reduce((acc, w) => acc + w.ot_cost, 0);
      const gTotCost = gWorkers.reduce((acc, w) => acc + w.total_cost, 0);

      groups.push({
        agency_name: agencyName,
        is_independent: isInd,
        worker_count: gWorkers.length,
        total_days_worked: gDays,
        total_regular_hours: Math.round(gRegHours * 10) / 10,
        total_normal_ot_hours: Math.round(gNormOt * 10) / 10,
        total_holiday_ot_hours: Math.round(gHolOt * 10) / 10,
        total_ot_hours: Math.round(gTotOt * 10) / 10,
        total_regular_cost: Math.round(gRegCost * 1000) / 1000,
        total_ot_cost: Math.round(gOtCost * 1000) / 1000,
        total_cost: Math.round(gTotCost * 1000) / 1000,
        workers: gWorkers,
      });
    }

    // 5. Grand Summary
    const totalWorkers = finalWorkers.length;
    const activeWithHours = finalWorkers.filter(w => w.days_worked > 0 || w.total_ot_hours > 0).length;
    const totalIndWorkers = finalWorkers.filter(w => w.is_independent).length;
    const totalAgencyWorkers = finalWorkers.filter(w => !w.is_independent).length;
    const totalDaysWorked = finalWorkers.reduce((acc, w) => acc + w.days_worked, 0);
    const totalRegHours = finalWorkers.reduce((acc, w) => acc + w.regular_hours, 0);
    const totalNormOt = finalWorkers.reduce((acc, w) => acc + w.normal_ot_hours, 0);
    const totalHolOt = finalWorkers.reduce((acc, w) => acc + w.holiday_ot_hours, 0);
    const totalOtHours = finalWorkers.reduce((acc, w) => acc + w.total_ot_hours, 0);
    const totalRegCost = finalWorkers.reduce((acc, w) => acc + w.regular_cost, 0);
    const totalOtCost = finalWorkers.reduce((acc, w) => acc + w.ot_cost, 0);
    const totalCost = finalWorkers.reduce((acc, w) => acc + w.total_cost, 0);

    return {
      month: params.month,
      startDate,
      endDate,
      daysInMonth,
      workers: finalWorkers,
      groups,
      summary: {
        total_workers: totalWorkers,
        active_workers_with_hours: activeWithHours,
        total_independent_workers: totalIndWorkers,
        total_agency_workers: totalAgencyWorkers,
        total_days_worked: totalDaysWorked,
        total_regular_hours: Math.round(totalRegHours * 10) / 10,
        total_normal_ot_hours: Math.round(totalNormOt * 10) / 10,
        total_holiday_ot_hours: Math.round(totalHolOt * 10) / 10,
        total_ot_hours: Math.round(totalOtHours * 10) / 10,
        total_regular_cost: Math.round(totalRegCost * 1000) / 1000,
        total_ot_cost: Math.round(totalOtCost * 1000) / 1000,
        total_cost: Math.round(totalCost * 1000) / 1000,
      },
    };
  } catch (err: any) {
    console.error('[getSupplyLabourMonthlyTimesheet] Caught error:', err);
    return null;
  }
}
