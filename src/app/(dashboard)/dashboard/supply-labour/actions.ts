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
import { Employee, SupplierAgency } from '@/types';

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
