'use client';

import { useState, useEffect, useMemo } from 'react';
import { useCompany } from '@/components/providers/CompanyProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Users,
  HardHat,
  Search,
  Plus,
  Download,
  Edit2,
  Trash2,
  Phone,
  Mail,
  CreditCard,
  Building2,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  Loader2,
  DollarSign,
  FileText,
  MapPin,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Filter,
  Eye,
  Layers,
  RefreshCw
} from 'lucide-react';
import { toast } from 'sonner';
import { formatOMR } from '@/lib/utils/currency';
import { useProjects } from '@/hooks/queries/useProjects';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  getSupplyLabourWorkers,
  getSuppliersList,
  getSupplierAgencies,
  createSupplyLabourWorker,
  updateSupplyLabourWorker,
  deleteSupplyLabourWorker,
  createSupplierAgency,
  updateSupplierAgency,
  deleteSupplierAgency,
  getSupplyLabourMonthlyTimesheet,
} from './actions';
import {
  Employee,
  SupplierAgency,
  SupplyLabourWorkerTimesheet,
  SupplyLabourAgencyTimesheetGroup,
  SupplyLabourMonthlyTimesheetReport,
  SupplyLabourDailyRecord,
} from '@/types';
import Link from 'next/link';

export default function SupplyLabourPage() {
  const { activeCompanyId, activeCompany, hasPermission, profile } = useCompany();
  const isSuperAdmin = profile?.role === 'super_admin';

  // Navigation tab
  const [activeTab, setActiveTab] = useState<'workers' | 'agencies' | 'timesheets'>('workers');

  // Timesheet state
  const currentYear = new Date().getFullYear();
  const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');
  const [tsMonth, setTsMonth] = useState(`${currentYear}-${currentMonth}`);
  const [tsLabourType, setTsLabourType] = useState<'all' | 'independent' | 'agency'>('all');
  const [tsAgencyFilter, setTsAgencyFilter] = useState('all');
  const [tsProjectFilter, setTsProjectFilter] = useState('all');
  const [tsSearch, setTsSearch] = useState('');
  const [tsOnlyWithHours, setTsOnlyWithHours] = useState(false);
  const [tsViewMode, setTsViewMode] = useState<'grouped' | 'list'>('grouped');
  const [timesheetReport, setTimesheetReport] = useState<SupplyLabourMonthlyTimesheetReport | null>(null);
  const [tsLoading, setTsLoading] = useState(false);

  // Daily log modal
  const [selectedWorkerDailyLog, setSelectedWorkerDailyLog] = useState<SupplyLabourWorkerTimesheet | null>(null);
  const [isDailyLogModalOpen, setIsDailyLogModalOpen] = useState(false);

  // Projects query
  const { data: projects = [] } = useProjects(activeCompanyId);

  // Workers state
  const [workers, setWorkers] = useState<Employee[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Supplier Agencies state
  const [agencies, setAgencies] = useState<SupplierAgency[]>([]);
  const [agencyLoading, setAgencyLoading] = useState(false);
  const [agencySubmitting, setAgencySubmitting] = useState(false);
  const [isAgencyModalOpen, setIsAgencyModalOpen] = useState(false);
  const [editingAgency, setEditingAgency] = useState<SupplierAgency | null>(null);

  // Agency Form state
  const [agencyFormData, setAgencyFormData] = useState({
    name: '',
    cr_number: '',
    contact_person: '',
    contact_phone: '',
    contact_email: '',
    address: '',
    notes: '',
    status: 'active' as 'active' | 'inactive',
  });

  // Agency filters
  const [agencySearch, setAgencySearch] = useState('');
  const [agencyStatusFilter, setAgencyStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Worker Filters
  const [search, setSearch] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Worker Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<Employee | null>(null);

  // Worker Form State
  const [formData, setFormData] = useState({
    name_en: '',
    civil_id: '',
    contact_phone: '',
    gross_salary: '',
    supplier_name: '',
    bank_name: '',
    bank_iban: '',
    designation: 'Supply Labour',
    status: 'active' as 'active' | 'terminated',
  });

  const canCreate = isSuperAdmin || hasPermission('attendance', 'create');
  const canUpdate = isSuperAdmin || hasPermission('attendance', 'update');
  const canDelete = isSuperAdmin || hasPermission('attendance', 'delete');

  // Load all data
  const loadData = async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    try {
      const [workersData, suppliersData, agenciesData] = await Promise.all([
        getSupplyLabourWorkers(activeCompanyId),
        getSuppliersList(activeCompanyId),
        getSupplierAgencies(activeCompanyId),
      ]);
      setWorkers(workersData);
      setSuppliers(suppliersData);
      setAgencies(agenciesData);
    } catch (err: any) {
      console.error('[SupplyLabourPage] Load error:', err);
      toast.error(err.message || 'Failed to load supply labour workers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeCompanyId]);

  // Open Create Worker Modal
  const handleOpenCreate = () => {
    setEditingWorker(null);
    setFormData({
      name_en: '',
      civil_id: '',
      contact_phone: '',
      gross_salary: '',
      supplier_name: selectedSupplier !== 'all' ? selectedSupplier : '',
      bank_name: '',
      bank_iban: '',
      designation: 'Supply Labour',
      status: 'active',
    });
    setIsModalOpen(true);
  };

  // Open Edit Worker Modal
  const handleOpenEdit = (worker: Employee) => {
    setEditingWorker(worker);
    setFormData({
      name_en: worker.name_en || '',
      civil_id: worker.civil_id || '',
      contact_phone: worker.contact_phone || worker.emergency_contact_phone || '',
      gross_salary: String(worker.gross_salary || worker.basic_salary || ''),
      supplier_name: worker.supplier_name || '',
      bank_name: worker.bank_name || '',
      bank_iban: worker.bank_iban || '',
      designation: worker.designation || 'Supply Labour',
      status: worker.status === 'terminated' ? 'terminated' : 'active',
    });
    setIsModalOpen(true);
  };

  // Open Create Agency Modal
  const handleOpenCreateAgency = () => {
    setEditingAgency(null);
    setAgencyFormData({
      name: '',
      cr_number: '',
      contact_person: '',
      contact_phone: '',
      contact_email: '',
      address: '',
      notes: '',
      status: 'active',
    });
    setIsAgencyModalOpen(true);
  };

  // Open Edit Agency Modal
  const handleOpenEditAgency = (agency: SupplierAgency) => {
    setEditingAgency(agency);
    setAgencyFormData({
      name: agency.name || '',
      cr_number: agency.cr_number || '',
      contact_person: agency.contact_person || '',
      contact_phone: agency.contact_phone || '',
      contact_email: agency.contact_email || '',
      address: agency.address || '',
      notes: agency.notes || '',
      status: agency.status || 'active',
    });
    setIsAgencyModalOpen(true);
  };

  // Save worker (create or update)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) {
      toast.error('Please select an active company first');
      return;
    }

    if (!formData.name_en.trim()) {
      toast.error('Worker full name is required');
      return;
    }
    if (!formData.civil_id.trim()) {
      toast.error('Civil ID is required');
      return;
    }
    if (!formData.contact_phone.trim()) {
      toast.error('Mobile phone number is required');
      return;
    }
    const salary = parseFloat(formData.gross_salary);
    if (isNaN(salary) || salary <= 0) {
      toast.error('Please enter a valid fixed gross salary');
      return;
    }

    setSubmitting(true);
    try {
      if (editingWorker) {
        await updateSupplyLabourWorker(editingWorker.id, {
          company_id: activeCompanyId,
          name_en: formData.name_en,
          civil_id: formData.civil_id,
          contact_phone: formData.contact_phone,
          gross_salary: salary,
          supplier_name: formData.supplier_name,
          bank_name: formData.bank_name,
          bank_iban: formData.bank_iban,
          designation: formData.designation,
          status: formData.status,
        });
        toast.success(`Updated ${formData.name_en} successfully`);
      } else {
        await createSupplyLabourWorker({
          company_id: activeCompanyId,
          name_en: formData.name_en,
          civil_id: formData.civil_id,
          contact_phone: formData.contact_phone,
          gross_salary: salary,
          supplier_name: formData.supplier_name,
          bank_name: formData.bank_name,
          bank_iban: formData.bank_iban,
          designation: formData.designation,
          status: formData.status,
        });
        toast.success(`Added ${formData.name_en} to Supply Labour roster`);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('[handleSubmit] Save error:', err);
      toast.error(err.message || 'Failed to save supply labour record');
    } finally {
      setSubmitting(false);
    }
  };

  // Save Agency (create or update)
  const handleAgencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) {
      toast.error('Please select an active company first');
      return;
    }

    if (!agencyFormData.name.trim()) {
      toast.error('Agency name is required');
      return;
    }

    setAgencySubmitting(true);
    try {
      if (editingAgency && !editingAgency.id.startsWith('derived-')) {
        await updateSupplierAgency(editingAgency.id, {
          company_id: activeCompanyId,
          name: agencyFormData.name,
          cr_number: agencyFormData.cr_number,
          contact_person: agencyFormData.contact_person,
          contact_phone: agencyFormData.contact_phone,
          contact_email: agencyFormData.contact_email,
          address: agencyFormData.address,
          notes: agencyFormData.notes,
          status: agencyFormData.status,
        });
        toast.success(`Updated agency "${agencyFormData.name}" successfully`);
      } else {
        await createSupplierAgency({
          company_id: activeCompanyId,
          name: agencyFormData.name,
          cr_number: agencyFormData.cr_number,
          contact_person: agencyFormData.contact_person,
          contact_phone: agencyFormData.contact_phone,
          contact_email: agencyFormData.contact_email,
          address: agencyFormData.address,
          notes: agencyFormData.notes,
          status: agencyFormData.status,
        });
        toast.success(`Added agency "${agencyFormData.name}" successfully`);
        // Auto-select this newly created agency in worker form if open
        setFormData(prev => ({ ...prev, supplier_name: agencyFormData.name.trim() }));
      }
      setIsAgencyModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('[handleAgencySubmit] Save error:', err);
      toast.error(err.message || 'Failed to save supplier agency');
    } finally {
      setAgencySubmitting(false);
    }
  };

  // Delete worker
  const handleDelete = async (worker: Employee) => {
    if (!confirm(`Are you sure you want to remove ${worker.name_en}? If timesheets exist, status will be set to Inactive/Terminated.`)) {
      return;
    }

    try {
      const res = await deleteSupplyLabourWorker(worker.id);
      if (res.inactivated) {
        toast.info(res.message);
      } else {
        toast.success(`Removed ${worker.name_en} successfully`);
      }
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete worker');
    }
  };

  // Delete Agency
  const handleDeleteAgency = async (agency: SupplierAgency) => {
    if (!confirm(`Are you sure you want to delete supplier agency "${agency.name}"?`)) {
      return;
    }

    try {
      const res = await deleteSupplierAgency(agency.id, agency.name);
      toast.success(res.message || `Deleted agency "${agency.name}" successfully`);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete agency');
    }
  };

  // Quick filter workers by agency
  const handleFilterByAgency = (agencyName: string) => {
    setSelectedSupplier(agencyName);
    setActiveTab('workers');
  };

  // Export CSV
  const handleExportCSV = () => {
    if (filteredWorkers.length === 0) {
      toast.error('No records to export');
      return;
    }
    const headers = ['Code', 'Name', 'Civil ID', 'Mobile', 'Supplier Agency', 'Fixed Gross (OMR)', 'Bank IBAN', 'Status'];
    const rows = filteredWorkers.map(w => [
      `"${w.emp_code || ''}"`,
      `"${w.name_en || ''}"`,
      `"${w.civil_id || ''}"`,
      `"${w.contact_phone || w.emergency_contact_phone || ''}"`,
      `"${w.supplier_name || 'Direct / None'}"`,
      Number(w.gross_salary || 0).toFixed(3),
      `"${w.bank_iban || ''}"`,
      `"${w.status || ''}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `supply-labour-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Distinct supplier list combined from agencies and workers
  const allSupplierOptions = useMemo(() => {
    const set = new Set<string>();
    agencies.forEach(a => {
      if (a.name) set.add(a.name.trim());
    });
    suppliers.forEach(s => {
      if (s) set.add(s.trim());
    });
    if (formData.supplier_name && formData.supplier_name !== '__none__') {
      set.add(formData.supplier_name.trim());
    }
    return Array.from(set).sort();
  }, [agencies, suppliers, formData.supplier_name]);

  const workerAgencyItems = useMemo(() => {
    const map: Record<string, string> = {
      __none__: 'Direct / Independent (No Agency)'
    };
    allSupplierOptions.forEach(name => {
      const agency = agencies.find(a => a.name.toLowerCase() === name.toLowerCase());
      map[name] = `${name}${agency && agency.status === 'inactive' ? ' (Inactive)' : ''}`;
    });
    return map;
  }, [allSupplierOptions, agencies]);

  const workerStatusItems = useMemo<Record<string, string>>(() => ({
    active: 'Active (Available on Timesheets)',
    terminated: 'Inactive / Terminated',
  }), []);

  const agencyStatusItems = useMemo<Record<string, string>>(() => ({
    active: 'Active',
    inactive: 'Inactive',
  }), []);

  // Filtered workers
  const filteredWorkers = useMemo(() => {
    return workers.filter(w => {
      const matchesSearch =
        !search.trim() ||
        w.name_en.toLowerCase().includes(search.toLowerCase()) ||
        (w.emp_code && w.emp_code.toLowerCase().includes(search.toLowerCase())) ||
        (w.civil_id && w.civil_id.toLowerCase().includes(search.toLowerCase())) ||
        (w.contact_phone && w.contact_phone.includes(search));

      const matchesSupplier =
        selectedSupplier === 'all' ||
        (w.supplier_name || '').toLowerCase() === selectedSupplier.toLowerCase();

      const matchesStatus =
        selectedStatus === 'all' ||
        (selectedStatus === 'active' && w.status === 'active') ||
        (selectedStatus === 'terminated' && w.status === 'terminated');

      return matchesSearch && matchesSupplier && matchesStatus;
    });
  }, [workers, search, selectedSupplier, selectedStatus]);

  // Filtered agencies
  const filteredAgencies = useMemo(() => {
    return agencies.filter(a => {
      const q = agencySearch.toLowerCase();
      const matchesSearch =
        !agencySearch.trim() ||
        a.name.toLowerCase().includes(q) ||
        (a.cr_number && a.cr_number.toLowerCase().includes(q)) ||
        (a.contact_person && a.contact_person.toLowerCase().includes(q)) ||
        (a.contact_phone && a.contact_phone.includes(q)) ||
        (a.contact_email && a.contact_email.toLowerCase().includes(q));

      const matchesStatus =
        agencyStatusFilter === 'all' ||
        a.status === agencyStatusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [agencies, agencySearch, agencyStatusFilter]);

  // Worker Metrics
  const metrics = useMemo(() => {
    const total = workers.length;
    const active = workers.filter(w => w.status === 'active').length;
    const distinctSuppliers = new Set(workers.map(w => w.supplier_name?.trim()).filter(Boolean)).size;
    const totalGross = workers.filter(w => w.status === 'active').reduce((sum, w) => sum + Number(w.gross_salary || 0), 0);
    return { total, active, distinctSuppliers, totalGross };
  }, [workers]);

  // Agency Metrics
  const agencyMetrics = useMemo(() => {
    const total = agencies.length;
    const active = agencies.filter(a => a.status === 'active').length;
    const totalAssignedWorkers = agencies.reduce((acc, a) => acc + (a.worker_count || 0), 0);
    const inactive = agencies.filter(a => a.status === 'inactive').length;
    return { total, active, totalAssignedWorkers, inactive };
  }, [agencies]);

  // Month options for timesheets
  const monthOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [];
    const now = new Date();
    for (let i = -2; i <= 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      options.push({ value, label });
    }
    return options;
  }, []);

  const handlePrevMonth = () => {
    const [y, m] = tsMonth.split('-').map(Number);
    const prev = new Date(y, m - 2, 1);
    setTsMonth(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [y, m] = tsMonth.split('-').map(Number);
    const next = new Date(y, m, 1);
    setTsMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
  };

  // Load timesheet report
  const loadTimesheetReport = async () => {
    if (!activeCompanyId) return;
    setTsLoading(true);
    try {
      const report = await getSupplyLabourMonthlyTimesheet({
        companyId: activeCompanyId,
        month: tsMonth,
        labourType: tsLabourType,
        agencyName: tsAgencyFilter !== 'all' ? tsAgencyFilter : undefined,
        projectId: tsProjectFilter !== 'all' ? tsProjectFilter : undefined,
        onlyWithHours: tsOnlyWithHours,
      });
      setTimesheetReport(report);
    } catch (err: any) {
      console.error('Failed to load supply labour monthly timesheets:', err);
      toast.error('Failed to load monthly timesheets: ' + (err.message || 'Unknown error'));
    } finally {
      setTsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'timesheets' && activeCompanyId) {
      loadTimesheetReport();
    }
  }, [activeTab, activeCompanyId, tsMonth, tsLabourType, tsAgencyFilter, tsProjectFilter, tsOnlyWithHours]);

  // Filtered workers in timesheet report
  const filteredReportWorkers = useMemo(() => {
    if (!timesheetReport) return [];
    const q = tsSearch.toLowerCase().trim();
    if (!q) return timesheetReport.workers;
    return timesheetReport.workers.filter(w =>
      w.name_en.toLowerCase().includes(q) ||
      w.emp_code.toLowerCase().includes(q) ||
      (w.civil_id && w.civil_id.toLowerCase().includes(q)) ||
      (w.supplier_name && w.supplier_name.toLowerCase().includes(q)) ||
      (w.designation && w.designation.toLowerCase().includes(q))
    );
  }, [timesheetReport, tsSearch]);

  // Filtered groups in timesheet report
  const filteredReportGroups = useMemo(() => {
    if (!timesheetReport) return [];
    const q = tsSearch.toLowerCase().trim();
    if (!q) return timesheetReport.groups;
    return timesheetReport.groups
      .map(g => {
        const gWorkers = g.workers.filter(w =>
          w.name_en.toLowerCase().includes(q) ||
          w.emp_code.toLowerCase().includes(q) ||
          (w.civil_id && w.civil_id.toLowerCase().includes(q)) ||
          (w.supplier_name && w.supplier_name.toLowerCase().includes(q)) ||
          (w.designation && w.designation.toLowerCase().includes(q))
        );
        if (gWorkers.length === 0) return null;
        return {
          ...g,
          workers: gWorkers,
          worker_count: gWorkers.length,
          total_days_worked: gWorkers.reduce((acc, w) => acc + w.days_worked, 0),
          total_regular_hours: Math.round(gWorkers.reduce((acc, w) => acc + w.regular_hours, 0) * 10) / 10,
          total_normal_ot_hours: Math.round(gWorkers.reduce((acc, w) => acc + w.normal_ot_hours, 0) * 10) / 10,
          total_holiday_ot_hours: Math.round(gWorkers.reduce((acc, w) => acc + w.holiday_ot_hours, 0) * 10) / 10,
          total_ot_hours: Math.round(gWorkers.reduce((acc, w) => acc + w.total_ot_hours, 0) * 10) / 10,
          total_regular_cost: Math.round(gWorkers.reduce((acc, w) => acc + w.regular_cost, 0) * 1000) / 1000,
          total_ot_cost: Math.round(gWorkers.reduce((acc, w) => acc + w.ot_cost, 0) * 1000) / 1000,
          total_cost: Math.round(gWorkers.reduce((acc, w) => acc + w.total_cost, 0) * 1000) / 1000,
        };
      })
      .filter(Boolean) as SupplyLabourAgencyTimesheetGroup[];
  }, [timesheetReport, tsSearch]);

  // Open Daily Log Dialog
  const handleOpenDailyLog = (worker: SupplyLabourWorkerTimesheet) => {
    setSelectedWorkerDailyLog(worker);
    setIsDailyLogModalOpen(true);
  };

  // Export PDF
  const exportMonthlyTimesheetPDF = () => {
    if (!timesheetReport || filteredReportWorkers.length === 0) {
      toast.error('No timesheet data available to export.');
      return;
    }

    const doc = new jsPDF('l', 'mm', 'a4');
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const margin = 12;
    let y = 14;

    const [yearStr, monthStr] = tsMonth.split('-');
    const monthDate = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1, 1);
    const monthName = monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    // Company and Title Header
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    const companyName = activeCompany?.name_en || 'COMPANY';
    doc.text(companyName.toUpperCase(), pw / 2, y, { align: 'center' });
    y += 6;

    doc.setFontSize(12);
    doc.setTextColor(109, 40, 217);
    doc.text('SUPPLY LABOUR MONTHLY TIMESHEET & BILLING REPORT', pw / 2, y, { align: 'center' });
    y += 5;

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const categoryFilterLabel = tsLabourType === 'independent'
      ? 'Category: Independent Labours Only'
      : tsLabourType === 'agency'
      ? `Category: Agency Labours (${tsAgencyFilter === 'all' ? 'All Agencies' : tsAgencyFilter})`
      : `Category: All Supply Labour ${tsAgencyFilter !== 'all' ? `(${tsAgencyFilter})` : ''}`;

    doc.text(
      `Billing Month: ${monthName} (${timesheetReport.startDate} to ${timesheetReport.endDate})   |   ${categoryFilterLabel}`,
      pw / 2,
      y,
      { align: 'center' }
    );
    y += 4;

    doc.setLineWidth(0.4);
    doc.setDrawColor(147, 51, 234);
    doc.line(margin, y, pw - margin, y);
    y += 5;

    // Table
    const head = [[
      '#',
      'Code',
      'Worker Name',
      'Civil ID',
      'Labour Category / Agency',
      'Projects',
      'Days',
      'Reg Hrs',
      'OT Hrs',
      'Hol OT',
      'Total OT',
      'Gross Rate',
      'OT Amount',
      'Total Cost'
    ]];

    const body = filteredReportWorkers.map((w, idx) => [
      (idx + 1).toString(),
      w.emp_code,
      w.name_en,
      w.civil_id || '-',
      w.is_independent ? 'Independent / Direct' : w.supplier_name,
      w.projects.length > 0 ? w.projects.join(', ') : 'General',
      w.days_worked.toString(),
      w.regular_hours.toFixed(1),
      w.normal_ot_hours.toFixed(1),
      w.holiday_ot_hours.toFixed(1),
      w.total_ot_hours.toFixed(1),
      formatOMR(w.gross_salary),
      formatOMR(w.ot_cost),
      formatOMR(w.total_cost)
    ]);

    const totDays = filteredReportWorkers.reduce((acc, w) => acc + w.days_worked, 0);
    const totReg = filteredReportWorkers.reduce((acc, w) => acc + w.regular_hours, 0);
    const totNormOt = filteredReportWorkers.reduce((acc, w) => acc + w.normal_ot_hours, 0);
    const totHolOt = filteredReportWorkers.reduce((acc, w) => acc + w.holiday_ot_hours, 0);
    const totOt = filteredReportWorkers.reduce((acc, w) => acc + w.total_ot_hours, 0);
    const totOtCost = filteredReportWorkers.reduce((acc, w) => acc + w.ot_cost, 0);
    const totCost = filteredReportWorkers.reduce((acc, w) => acc + w.total_cost, 0);

    const foot = [[
      '',
      'TOTAL',
      `${filteredReportWorkers.length} Workers`,
      '',
      '',
      '',
      totDays.toString(),
      totReg.toFixed(1),
      totNormOt.toFixed(1),
      totHolOt.toFixed(1),
      totOt.toFixed(1),
      '',
      formatOMR(totOtCost),
      formatOMR(totCost)
    ]];

    autoTable(doc, {
      startY: y,
      head,
      body,
      foot,
      theme: 'grid',
      headStyles: {
        fillColor: [109, 40, 217],
        textColor: 255,
        fontSize: 7.5,
        fontStyle: 'bold',
        halign: 'center',
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontSize: 7.5,
        fontStyle: 'bold',
        halign: 'center',
      },
      styles: {
        fontSize: 7,
        cellPadding: 1.5,
        valign: 'middle',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { halign: 'center', cellWidth: 16 },
        2: { cellWidth: 38 },
        3: { halign: 'center', cellWidth: 20 },
        4: { cellWidth: 32 },
        5: { cellWidth: 30 },
        6: { halign: 'center', cellWidth: 12 },
        7: { halign: 'right', cellWidth: 14 },
        8: { halign: 'right', cellWidth: 14 },
        9: { halign: 'right', cellWidth: 14 },
        10: { halign: 'right', cellWidth: 15 },
        11: { halign: 'right', cellWidth: 20 },
        12: { halign: 'right', cellWidth: 20 },
        13: { halign: 'right', cellWidth: 22 },
      },
      margin: { left: margin, right: margin, bottom: 28 },
    });

    const totalPages = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      const sigY = ph - 20;

      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);

      const sigColWidth = (pw - 2 * margin) / 4;

      doc.line(margin + 5, sigY, margin + sigColWidth - 5, sigY);
      doc.text('Prepared By (Timekeeper)', margin + sigColWidth / 2, sigY + 4, { align: 'center' });

      doc.line(margin + sigColWidth + 5, sigY, margin + 2 * sigColWidth - 5, sigY);
      doc.text('Verified By (Operations/HR)', margin + 1.5 * sigColWidth, sigY + 4, { align: 'center' });

      doc.line(margin + 2 * sigColWidth + 5, sigY, margin + 3 * sigColWidth - 5, sigY);
      doc.text('Approved By (Project Manager)', margin + 2.5 * sigColWidth, sigY + 4, { align: 'center' });

      doc.line(margin + 3 * sigColWidth + 5, sigY, pw - margin - 5, sigY);
      doc.text('Agency / Contractor Rep.', margin + 3.5 * sigColWidth, sigY + 4, { align: 'center' });

      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(`Page ${i} of ${totalPages}`, pw / 2, ph - 6, { align: 'center' });
      doc.text(`Generated on ${new Date().toLocaleString('en-GB')}`, pw - margin, ph - 6, { align: 'right' });
      doc.text('Supply Labour Management System - Confidential', margin, ph - 6, { align: 'left' });
    }

    const safeType = tsLabourType === 'independent' ? 'independent' : tsAgencyFilter !== 'all' ? tsAgencyFilter.replace(/\s+/g, '_') : 'all_supply';
    doc.save(`Supply_Labour_Timesheet_${safeType}_${tsMonth}.pdf`);
    toast.success('Monthly Timesheet PDF downloaded successfully');
  };

  // Export CSV
  const exportMonthlyTimesheetCSV = () => {
    if (!timesheetReport || filteredReportWorkers.length === 0) {
      toast.error('No timesheet data available to export.');
      return;
    }

    const headers = [
      'Sl No',
      'Worker Code',
      'Worker Name',
      'Civil ID',
      'Designation',
      'Phone',
      'Category',
      'Supplier Agency',
      'Projects Worked',
      'Days Worked',
      'Regular Hours',
      'Normal OT Hours',
      'Holiday OT Hours',
      'Total OT Hours',
      'Gross Salary (OMR)',
      'Regular Rate (OMR/hr)',
      'OT Rate (OMR/hr)',
      'Regular Cost (OMR)',
      'OT Cost (OMR)',
      'Total Billing Amount (OMR)',
      'Bank Name',
      'Bank IBAN'
    ];

    const rows = filteredReportWorkers.map((w, idx) => [
      idx + 1,
      `"${w.emp_code}"`,
      `"${w.name_en}"`,
      `"${w.civil_id}"`,
      `"${w.designation}"`,
      `"${w.contact_phone}"`,
      `"${w.is_independent ? 'Independent / Direct' : 'Agency Labour'}"`,
      `"${w.is_independent ? '' : w.supplier_name}"`,
      `"${w.projects.join('; ')}"`,
      w.days_worked,
      w.regular_hours.toFixed(1),
      w.normal_ot_hours.toFixed(1),
      w.holiday_ot_hours.toFixed(1),
      w.total_ot_hours.toFixed(1),
      w.gross_salary.toFixed(3),
      w.regular_rate.toFixed(3),
      w.ot_rate.toFixed(3),
      w.regular_cost.toFixed(3),
      w.ot_cost.toFixed(3),
      w.total_cost.toFixed(3),
      `"${w.bank_name || ''}"`,
      `"${w.bank_iban || ''}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const safeType = tsLabourType === 'independent' ? 'independent' : tsAgencyFilter !== 'all' ? tsAgencyFilter.replace(/\s+/g, '_') : 'all_supply';
    link.setAttribute('download', `Supply_Labour_Timesheet_${safeType}_${tsMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Monthly Timesheet CSV exported');
  };

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="p-2 bg-purple-100 dark:bg-purple-950/50 text-purple-600 rounded-xl">
              <HardHat className="w-6 h-6" />
            </div>
            Supply Labour Module
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-1">
            Manage outsourced workforce, supplier agencies, timesheets, and project costing.
          </p>
        </div>

        {/* Global Quick Actions */}
        <div className="flex items-center gap-2.5">
          {activeTab === 'timesheets' && (
            <Button
              onClick={loadTimesheetReport}
              disabled={tsLoading}
              variant="outline"
              size="sm"
              className="gap-2 border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${tsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          )}

          {canCreate && (
            <Button
              onClick={handleOpenCreateAgency}
              variant="outline"
              size="sm"
              className="gap-2 border-purple-200 text-purple-700 hover:bg-purple-50"
            >
              <Building2 className="w-4 h-4" />
              Add Agency
            </Button>
          )}

          {canCreate && (
            <Button
              onClick={handleOpenCreate}
              size="sm"
              className="gap-2 bg-purple-600 hover:bg-purple-700 text-white shadow-md"
            >
              <Plus className="w-4 h-4" />
              Add Supply Worker
            </Button>
          )}
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as 'workers' | 'agencies' | 'timesheets')} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
          <TabsList className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <TabsTrigger
              value="workers"
              className="rounded-lg gap-2 text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 shadow-sm"
            >
              <Users className="w-4 h-4" />
              Supply Workers ({workers.length})
            </TabsTrigger>
            <TabsTrigger
              value="agencies"
              className="rounded-lg gap-2 text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 shadow-sm"
            >
              <Building2 className="w-4 h-4" />
              Supplier Agencies ({agencies.length})
            </TabsTrigger>
            <TabsTrigger
              value="timesheets"
              className="rounded-lg gap-2 text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 shadow-sm text-purple-700 dark:text-purple-300"
            >
              <Clock className="w-4 h-4" />
              Monthly Timesheets
            </TabsTrigger>
          </TabsList>

          {activeTab === 'workers' ? (
            <Button variant="outline" size="sm" onClick={handleExportCSV} className="gap-2 self-start sm:self-auto">
              <Download className="w-4 h-4" />
              Export CSV
            </Button>
          ) : activeTab === 'agencies' ? (
            <p className="text-xs text-slate-400">
              Registered manpower vendor agencies for timesheet billing and contractor reporting
            </p>
          ) : (
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Button variant="outline" size="sm" onClick={exportMonthlyTimesheetCSV} className="gap-1.5 text-xs font-semibold">
                <Download className="w-3.5 h-3.5" />
                CSV
              </Button>
              <Button size="sm" onClick={exportMonthlyTimesheetPDF} className="gap-1.5 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white shadow-sm">
                <FileText className="w-3.5 h-3.5" />
                Export PDF
              </Button>
            </div>
          )}
        </div>

        {/* ==================================================================== */}
        {/* TAB 1: WORKERS ROSTER */}
        {/* ==================================================================== */}
        <TabsContent value="workers" className="space-y-6 mt-0">
          {/* Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Supply Workers</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{metrics.total}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{metrics.active} active currently</p>
                </div>
                <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
                  <Users className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card
              className="border shadow-sm cursor-pointer hover:border-blue-300 transition-colors"
              onClick={() => setActiveTab('agencies')}
            >
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Supplier Agencies</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{metrics.distinctSuppliers}</p>
                  <p className="text-[11px] text-blue-600 font-medium mt-0.5 flex items-center gap-1">
                    Manage agencies <ExternalLink className="w-3 h-3" />
                  </p>
                </div>
                <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                  <Building2 className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Monthly Commitment</p>
                  <p className="text-2xl font-black font-mono text-emerald-600 mt-1">{formatOMR(metrics.totalGross)}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Fixed gross rate sum</p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                  <DollarSign className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm bg-gradient-to-br from-purple-500/5 to-transparent">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Overtime Rule</p>
                  <p className="text-sm font-black font-mono text-purple-700 mt-1">Gross / 240 × OT</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Fixed gross, no 1.25x markup</p>
                </div>
                <div className="p-3 bg-purple-100 text-purple-700 rounded-xl">
                  <Clock className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Filter Toolbar */}
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    placeholder="Search by worker name, code, Civil ID, or mobile..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="pl-9 h-10 rounded-xl"
                  />
                </div>

                <div className="w-full md:w-56">
                  <Select value={selectedSupplier} onValueChange={(val) => setSelectedSupplier(val || 'all')}>
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue placeholder="Filter by Supplier">
                        {selectedSupplier === 'all' ? 'All Suppliers' : selectedSupplier}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Suppliers</SelectItem>
                      {suppliers.map(s => (
                        <SelectItem key={s} value={s}>{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="w-full md:w-40">
                  <Select value={selectedStatus} onValueChange={(val) => setSelectedStatus(val || 'all')}>
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue placeholder="Status">
                        {selectedStatus === 'all' ? 'All Statuses' : selectedStatus === 'active' ? 'Active' : 'Inactive / Ended'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="terminated">Inactive / Ended</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Workers Table */}
          <Card className="border shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b bg-slate-50/50 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                <Users className="w-4 h-4 text-purple-600" />
                Supply Labour Roster ({filteredWorkers.length})
              </CardTitle>
              <span className="text-xs text-slate-400">Excluded from WPS Salary files automatically</span>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-12 text-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-purple-600" />
                  Loading supply labour roster...
                </div>
              ) : filteredWorkers.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  <HardHat className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-slate-700">No supply labour records found</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {search || selectedSupplier !== 'all' ? 'Try adjusting your search filters' : 'Add your first outsourced worker using the button above'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b text-[11px] font-black uppercase text-slate-500 tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Code / Worker</th>
                        <th className="py-3 px-4">Civil ID</th>
                        <th className="py-3 px-4">Mobile Number</th>
                        <th className="py-3 px-4">Supplier Agency</th>
                        <th className="py-3 px-4 text-right">Fixed Gross (OMR)</th>
                        <th className="py-3 px-4">Bank Account</th>
                        <th className="py-3 px-4 text-center">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredWorkers.map(w => (
                        <tr key={w.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{w.name_en}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <Badge variant="outline" className="font-mono text-[10px] bg-purple-50 text-purple-700 border-purple-200">
                                {w.emp_code}
                              </Badge>
                              <span className="text-[11px] text-slate-400">{w.designation || 'Labour'}</span>
                            </div>
                          </td>

                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700">
                            {w.civil_id || '—'}
                          </td>

                          <td className="py-3 px-4 text-xs font-medium text-slate-600">
                            <div className="flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              <span>{w.contact_phone || w.emergency_contact_phone || '—'}</span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            {w.supplier_name ? (
                              <Badge
                                variant="secondary"
                                className="text-xs font-medium bg-blue-50 text-blue-700 border-blue-100 flex items-center gap-1 w-fit cursor-pointer hover:bg-blue-100"
                                onClick={() => handleFilterByAgency(w.supplier_name!)}
                                title="Click to filter workers from this agency"
                              >
                                <Building2 className="w-3 h-3" />
                                {w.supplier_name}
                              </Badge>
                            ) : (
                              <span className="text-xs text-slate-400 italic">Direct / Independent</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                            {formatOMR(w.gross_salary || w.basic_salary || 0)}
                          </td>

                          <td className="py-3 px-4 text-xs font-mono text-slate-500">
                            {w.bank_iban ? (
                              <div className="truncate max-w-[140px]" title={w.bank_iban}>
                                {w.bank_iban}
                              </div>
                            ) : (
                              <span className="text-slate-300 italic">Optional / None</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-center">
                            <Badge
                              variant={w.status === 'active' ? 'default' : 'secondary'}
                              className={w.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold' : 'bg-slate-100 text-slate-500'}
                            >
                              {w.status === 'active' ? 'Active' : 'Terminated'}
                            </Badge>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {canUpdate && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenEdit(w)}
                                  className="h-8 w-8 p-0 text-slate-500 hover:text-slate-900"
                                  title="Edit Worker"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {canDelete && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDelete(w)}
                                  className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                                  title="Delete / Terminate Worker"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 2: SUPPLIER AGENCIES */}
        {/* ==================================================================== */}
        <TabsContent value="agencies" className="space-y-6 mt-0">
          {/* Agency Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Agencies</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{agencyMetrics.total}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Registered manpower vendors</p>
                </div>
                <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                  <Building2 className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Agencies</p>
                  <p className="text-2xl font-black text-emerald-600 mt-1">{agencyMetrics.active}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Approved for timesheets</p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Assigned Workers</p>
                  <p className="text-2xl font-black text-purple-600 mt-1">{agencyMetrics.totalAssignedWorkers}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Supplied outsourced workers</p>
                </div>
                <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
                  <Users className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Inactive Agencies</p>
                  <p className="text-2xl font-black text-slate-500 mt-1">{agencyMetrics.inactive}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Archived or paused vendors</p>
                </div>
                <div className="p-3 bg-slate-100 text-slate-500 rounded-xl">
                  <AlertCircle className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Agency Filter Toolbar */}
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    placeholder="Search by agency name, CR number, contact person, or phone..."
                    value={agencySearch}
                    onChange={e => setAgencySearch(e.target.value)}
                    className="pl-9 h-10 rounded-xl"
                  />
                </div>

                <div className="w-full md:w-48">
                  <Select value={agencyStatusFilter} onValueChange={(val: any) => setAgencyStatusFilter(val || 'all')}>
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue placeholder="Status">
                        {agencyStatusFilter === 'all' ? 'All Agencies' : agencyStatusFilter === 'active' ? 'Active Only' : 'Inactive Only'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Agencies</SelectItem>
                      <SelectItem value="active">Active Only</SelectItem>
                      <SelectItem value="inactive">Inactive Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {canCreate && (
                  <Button onClick={handleOpenCreateAgency} className="gap-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl">
                    <Plus className="w-4 h-4" />
                    Add Agency
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Agencies Table */}
          <Card className="border shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b bg-slate-50/50 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                Supplier Agencies List ({filteredAgencies.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-12 text-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-purple-600" />
                  Loading supplier agencies...
                </div>
              ) : filteredAgencies.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  <Building2 className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-slate-700">No supplier agencies found</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {agencySearch ? 'Try adjusting your search criteria' : 'Click "Add Agency" to register your first manpower vendor'}
                  </p>
                  {canCreate && (
                    <Button onClick={handleOpenCreateAgency} variant="outline" size="sm" className="mt-4 gap-2">
                      <Plus className="w-4 h-4" />
                      Add First Agency
                    </Button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b text-[11px] font-black uppercase text-slate-500 tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Agency Name</th>
                        <th className="py-3 px-4">CR Number</th>
                        <th className="py-3 px-4">Contact Person</th>
                        <th className="py-3 px-4">Phone & Email</th>
                        <th className="py-3 px-4 text-center">Assigned Workers</th>
                        <th className="py-3 px-4 text-center">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAgencies.map(a => (
                        <tr key={a.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 flex items-center gap-2">
                              <Building2 className="w-4 h-4 text-blue-600 flex-shrink-0" />
                              <span>{a.name}</span>
                            </div>
                            {a.address && (
                              <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 ml-6">
                                <MapPin className="w-3 h-3 text-slate-300 flex-shrink-0" />
                                <span className="truncate max-w-[220px]">{a.address}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700">
                            {a.cr_number ? (
                              <Badge variant="outline" className="font-mono bg-slate-50 text-slate-600 border-slate-200">
                                {a.cr_number}
                              </Badge>
                            ) : (
                              <span className="text-slate-300 italic">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-xs font-medium text-slate-700">
                            {a.contact_person || <span className="text-slate-300 italic">—</span>}
                          </td>

                          <td className="py-3 px-4 text-xs text-slate-600">
                            <div className="space-y-0.5">
                              {a.contact_phone && (
                                <div className="flex items-center gap-1">
                                  <Phone className="w-3 h-3 text-slate-400" />
                                  <span>{a.contact_phone}</span>
                                </div>
                              )}
                              {a.contact_email && (
                                <div className="flex items-center gap-1">
                                  <Mail className="w-3 h-3 text-slate-400" />
                                  <span className="text-slate-500">{a.contact_email}</span>
                                </div>
                              )}
                              {!a.contact_phone && !a.contact_email && (
                                <span className="text-slate-300 italic">—</span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleFilterByAgency(a.name)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors border border-purple-200"
                              title="Click to view assigned workers in roster"
                            >
                              <Users className="w-3 h-3" />
                              <span>{a.worker_count || 0}</span>
                              <ExternalLink className="w-2.5 h-2.5 text-purple-400 ml-0.5" />
                            </button>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <Badge
                              variant={a.status === 'active' ? 'default' : 'secondary'}
                              className={a.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold' : 'bg-slate-100 text-slate-500'}
                            >
                              {a.status === 'active' ? 'Active' : 'Inactive'}
                            </Badge>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {canUpdate && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenEditAgency(a)}
                                  className="h-8 w-8 p-0 text-slate-500 hover:text-slate-900"
                                  title="Edit Agency"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {canDelete && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDeleteAgency(a)}
                                  className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                                  title="Delete Agency"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 3: MONTHLY TIMESHEETS */}
        {/* ==================================================================== */}
        <TabsContent value="timesheets" className="space-y-6 mt-0">
          {/* Controls & Filter Bar */}
          <Card className="border shadow-sm">
            <CardContent className="p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                {/* Month Navigator */}
                <div className="md:col-span-4 flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handlePrevMonth}
                    className="h-10 w-10 shrink-0 rounded-xl"
                    title="Previous Month"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <div className="flex-1 min-w-0">
                    <Select value={tsMonth} onValueChange={(val) => setTsMonth(val || tsMonth)}>
                      <SelectTrigger className="h-10 rounded-xl w-full">
                        <SelectValue>
                          {monthOptions.find(o => o.value === tsMonth)?.label || tsMonth}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {monthOptions.map(opt => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleNextMonth}
                    className="h-10 w-10 shrink-0 rounded-xl"
                    title="Next Month"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>

                {/* Labour Type Filter */}
                <div className="md:col-span-3">
                  <Select value={tsLabourType} onValueChange={(val: any) => setTsLabourType(val || 'all')}>
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue>
                        {tsLabourType === 'all'
                          ? 'All Supply Labour'
                          : tsLabourType === 'independent'
                          ? 'Independent Labours Only'
                          : 'Agency Labours Only'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Supply Labour</SelectItem>
                      <SelectItem value="independent">Independent Labours Only</SelectItem>
                      <SelectItem value="agency">Agency Labours Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Supplier Agency Filter (shown if not independent only) */}
                <div className="md:col-span-3">
                  <Select
                    value={tsAgencyFilter}
                    onValueChange={(val) => setTsAgencyFilter(val || 'all')}
                    disabled={tsLabourType === 'independent'}
                  >
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue>
                        {tsAgencyFilter === 'all' ? 'All Agencies' : tsAgencyFilter}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Agencies</SelectItem>
                      {allSupplierOptions.map(name => (
                        <SelectItem key={name} value={name}>{name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Project Filter */}
                <div className="md:col-span-2">
                  <Select value={tsProjectFilter} onValueChange={(val) => setTsProjectFilter(val || 'all')}>
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue>
                        {tsProjectFilter === 'all'
                          ? 'All Projects'
                          : projects.find((p: any) => p.id === tsProjectFilter)?.name || 'Project'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Projects</SelectItem>
                      {projects.map((p: any) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Sub-bar: Search, View Mode, and Only With Hours toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                  <Input
                    placeholder="Search worker name, code, civil ID..."
                    value={tsSearch}
                    onChange={e => setTsSearch(e.target.value)}
                    className="pl-9 h-9 rounded-xl text-xs bg-slate-50/50"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setTsOnlyWithHours(!tsOnlyWithHours)}
                    className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                      tsOnlyWithHours
                        ? 'bg-purple-50 text-purple-700 border-purple-200'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className={`w-3.5 h-3.5 ${tsOnlyWithHours ? 'text-purple-600' : 'text-slate-400'}`} />
                    Only with logged hours
                  </button>

                  <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setTsViewMode('grouped')}
                      className={`h-8 px-3 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        tsViewMode === 'grouped'
                          ? 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Group by Agency
                    </button>
                    <button
                      type="button"
                      onClick={() => setTsViewMode('list')}
                      className={`h-8 px-3 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        tsViewMode === 'list'
                          ? 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      All Workers
                    </button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Supply Workers</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                    {timesheetReport?.summary.total_workers || 0}
                  </p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                      {timesheetReport?.summary.total_independent_workers || 0} Independent
                    </span>
                    <span className="text-[11px] font-bold text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">
                      {timesheetReport?.summary.total_agency_workers || 0} Agency
                    </span>
                  </div>
                </div>
                <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                  <Users className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Days & Regular Hours</p>
                  <p className="text-2xl font-black text-emerald-600 mt-1">
                    {timesheetReport?.summary.total_days_worked || 0} <span className="text-sm font-semibold text-slate-500">Days</span>
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    {timesheetReport?.summary.total_regular_hours || 0} regular man-hours
                  </p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                  <Calendar className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Overtime Hours</p>
                  <p className="text-2xl font-black text-amber-600 mt-1">
                    {timesheetReport?.summary.total_ot_hours || 0} <span className="text-sm font-semibold text-slate-500">hrs</span>
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    Normal: {timesheetReport?.summary.total_normal_ot_hours || 0}h | Hol: {timesheetReport?.summary.total_holiday_ot_hours || 0}h
                  </p>
                </div>
                <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
                  <Clock className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Billing / Cost</p>
                  <p className="text-2xl font-black text-purple-600 mt-1">
                    {formatOMR(timesheetReport?.summary.total_cost || 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    OT Amount: {formatOMR(timesheetReport?.summary.total_ot_cost || 0)}
                  </p>
                </div>
                <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
                  <DollarSign className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Loading State */}
          {tsLoading && (
            <div className="p-16 text-center bg-white dark:bg-slate-900 rounded-2xl border flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 text-purple-600 animate-spin" />
              <p className="text-sm font-bold text-slate-700">Generating monthly timesheet calculations...</p>
              <p className="text-xs text-slate-400">Processing attendance logs, overtime formulas, and agency billing</p>
            </div>
          )}

          {/* Empty State */}
          {!tsLoading && filteredReportWorkers.length === 0 && (
            <div className="p-16 text-center bg-white dark:bg-slate-900 rounded-2xl border flex flex-col items-center justify-center space-y-3">
              <div className="p-4 bg-purple-50 rounded-full text-purple-500">
                <Clock className="w-8 h-8" />
              </div>
              <p className="text-base font-bold text-slate-800">No Timesheet Records Found</p>
              <p className="text-xs text-slate-500 max-w-md">
                No supply labour timesheet entries were recorded for this selected month and filter. You can switch months, clear filters, or record daily timesheets in the Timesheets module.
              </p>
            </div>
          )}

          {/* Grouped View */}
          {!tsLoading && filteredReportWorkers.length > 0 && tsViewMode === 'grouped' && (
            <div className="space-y-6">
              {filteredReportGroups.map((group) => (
                <Card key={group.agency_name} className="border shadow-sm overflow-hidden">
                  <CardHeader className={`p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    group.is_independent ? 'bg-blue-50/50 dark:bg-blue-950/20' : 'bg-purple-50/50 dark:bg-purple-950/20'
                  }`}>
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-xl text-white ${group.is_independent ? 'bg-blue-600' : 'bg-purple-600'}`}>
                        {group.is_independent ? <Users className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base font-black text-slate-900 dark:text-white">
                            {group.agency_name}
                          </CardTitle>
                          <Badge variant="outline" className={`text-[10px] font-bold ${
                            group.is_independent ? 'bg-blue-100 text-blue-700 border-blue-200' : 'bg-purple-100 text-purple-700 border-purple-200'
                          }`}>
                            {group.is_independent ? 'Independent / Direct' : 'Supplier Agency'}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {group.worker_count} worker(s) assigned
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 self-end sm:self-auto text-xs font-semibold flex-wrap">
                      <span className="text-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border">
                        Days: <strong className="text-slate-900 dark:text-white">{group.total_days_worked}</strong>
                      </span>
                      <span className="text-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border">
                        Reg: <strong className="text-slate-900 dark:text-white">{group.total_regular_hours}h</strong>
                      </span>
                      <span className="text-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border">
                        OT: <strong className="text-amber-600">{group.total_ot_hours}h</strong>
                      </span>
                      <span className={`px-2.5 py-1 rounded-lg font-bold text-white ${group.is_independent ? 'bg-blue-600' : 'bg-purple-600'}`}>
                        Total: {formatOMR(group.total_cost)}
                      </span>
                    </div>
                  </CardHeader>

                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50/75 dark:bg-slate-900/50 text-[11px] font-bold text-slate-500 uppercase border-b">
                          <tr>
                            <th className="px-4 py-3 text-center w-10">#</th>
                            <th className="px-4 py-3">Worker</th>
                            <th className="px-4 py-3">Civil ID & Phone</th>
                            <th className="px-4 py-3">Projects</th>
                            <th className="px-3 py-3 text-center">Days</th>
                            <th className="px-3 py-3 text-right">Reg Hrs</th>
                            <th className="px-3 py-3 text-right">Normal OT</th>
                            <th className="px-3 py-3 text-right">Hol OT</th>
                            <th className="px-3 py-3 text-right">Total OT</th>
                            <th className="px-4 py-3 text-right">Fixed Gross</th>
                            <th className="px-4 py-3 text-right">OT Amount</th>
                            <th className="px-4 py-3 text-right font-black">Total Cost</th>
                            <th className="px-3 py-3 text-center">Log</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {group.workers.map((w, idx) => (
                            <tr key={w.employee_id} className="hover:bg-slate-50/50 transition-colors">
                              <td className="px-4 py-3 text-center text-slate-400 font-mono text-[10px]">
                                {idx + 1}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-bold text-slate-900 dark:text-white">{w.name_en}</div>
                                <div className="text-[10px] text-slate-400 font-mono">{w.emp_code} • {w.designation}</div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-mono text-slate-700">{w.civil_id || '-'}</div>
                                <div className="text-[10px] text-slate-400">{w.contact_phone || '-'}</div>
                              </td>
                              <td className="px-4 py-3">
                                {w.projects.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {w.projects.map(p => (
                                      <Badge key={p} variant="outline" className="text-[10px] py-0 px-1.5 bg-slate-50">
                                        {p}
                                      </Badge>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-slate-400 text-[10px]">General / None</span>
                                )}
                              </td>
                              <td className="px-3 py-3 text-center font-bold text-slate-800">
                                {w.days_worked}
                              </td>
                              <td className="px-3 py-3 text-right font-mono text-slate-700">
                                {w.regular_hours.toFixed(1)}
                              </td>
                              <td className="px-3 py-3 text-right font-mono text-amber-600">
                                {w.normal_ot_hours.toFixed(1)}
                              </td>
                              <td className="px-3 py-3 text-right font-mono text-amber-700">
                                {w.holiday_ot_hours.toFixed(1)}
                              </td>
                              <td className="px-3 py-3 text-right font-mono font-bold text-amber-600">
                                {w.total_ot_hours.toFixed(1)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                                {formatOMR(w.gross_salary)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-semibold text-amber-600">
                                {formatOMR(w.ot_cost)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-black text-purple-700 dark:text-purple-300">
                                {formatOMR(w.total_cost)}
                              </td>
                              <td className="px-3 py-3 text-center">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenDailyLog(w)}
                                  className="h-7 w-7 p-0 text-purple-600 hover:text-purple-800 hover:bg-purple-50"
                                  title="View Day-by-Day Log"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-slate-50 dark:bg-slate-900/70 border-t font-bold text-slate-900">
                          <tr>
                            <td colSpan={4} className="px-4 py-2.5 text-right text-[11px] uppercase">
                              Subtotal ({group.agency_name}):
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono">{group.total_days_worked}</td>
                            <td className="px-3 py-2.5 text-right font-mono">{group.total_regular_hours.toFixed(1)}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-amber-600">{group.total_normal_ot_hours.toFixed(1)}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-amber-700">{group.total_holiday_ot_hours.toFixed(1)}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-amber-600">{group.total_ot_hours.toFixed(1)}</td>
                            <td className="px-4 py-2.5 text-right font-mono">-</td>
                            <td className="px-4 py-2.5 text-right font-mono text-amber-600">{formatOMR(group.total_ot_cost)}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-purple-700 dark:text-purple-300">{formatOMR(group.total_cost)}</td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Unified List View */}
          {!tsLoading && filteredReportWorkers.length > 0 && tsViewMode === 'list' && (
            <Card className="border shadow-sm overflow-hidden">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/75 dark:bg-slate-900/50 text-[11px] font-bold text-slate-500 uppercase border-b">
                      <tr>
                        <th className="px-4 py-3 text-center w-10">#</th>
                        <th className="px-4 py-3">Worker</th>
                        <th className="px-4 py-3">Category / Agency</th>
                        <th className="px-4 py-3">Civil ID & Phone</th>
                        <th className="px-4 py-3">Projects</th>
                        <th className="px-3 py-3 text-center">Days</th>
                        <th className="px-3 py-3 text-right">Reg Hrs</th>
                        <th className="px-3 py-3 text-right">Normal OT</th>
                        <th className="px-3 py-3 text-right">Hol OT</th>
                        <th className="px-3 py-3 text-right">Total OT</th>
                        <th className="px-4 py-3 text-right">Fixed Gross</th>
                        <th className="px-4 py-3 text-right">OT Amount</th>
                        <th className="px-4 py-3 text-right font-black">Total Cost</th>
                        <th className="px-3 py-3 text-center">Log</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredReportWorkers.map((w, idx) => (
                        <tr key={w.employee_id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-3 text-center text-slate-400 font-mono text-[10px]">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 dark:text-white">{w.name_en}</div>
                            <div className="text-[10px] text-slate-400 font-mono">{w.emp_code} • {w.designation}</div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant="outline"
                              className={`text-[10px] font-bold ${
                                w.is_independent
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-purple-50 text-purple-700 border-purple-200'
                              }`}
                            >
                              {w.is_independent ? 'Independent' : w.supplier_name}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-mono text-slate-700">{w.civil_id || '-'}</div>
                            <div className="text-[10px] text-slate-400">{w.contact_phone || '-'}</div>
                          </td>
                          <td className="px-4 py-3">
                            {w.projects.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {w.projects.map(p => (
                                  <Badge key={p} variant="outline" className="text-[10px] py-0 px-1.5 bg-slate-50">
                                    {p}
                                  </Badge>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[10px]">General</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center font-bold text-slate-800">
                            {w.days_worked}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-slate-700">
                            {w.regular_hours.toFixed(1)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-amber-600">
                            {w.normal_ot_hours.toFixed(1)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-amber-700">
                            {w.holiday_ot_hours.toFixed(1)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold text-amber-600">
                            {w.total_ot_hours.toFixed(1)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                            {formatOMR(w.gross_salary)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-amber-600">
                            {formatOMR(w.ot_cost)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-black text-purple-700 dark:text-purple-300">
                            {formatOMR(w.total_cost)}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenDailyLog(w)}
                              className="h-7 w-7 p-0 text-purple-600 hover:text-purple-800 hover:bg-purple-50"
                              title="View Day-by-Day Log"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 dark:bg-slate-900/70 border-t font-bold text-slate-900">
                      <tr>
                        <td colSpan={5} className="px-4 py-2.5 text-right text-[11px] uppercase">
                          Grand Total ({filteredReportWorkers.length} Workers):
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono">
                          {filteredReportWorkers.reduce((acc, w) => acc + w.days_worked, 0)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {filteredReportWorkers.reduce((acc, w) => acc + w.regular_hours, 0).toFixed(1)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-amber-600">
                          {filteredReportWorkers.reduce((acc, w) => acc + w.normal_ot_hours, 0).toFixed(1)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-amber-700">
                          {filteredReportWorkers.reduce((acc, w) => acc + w.holiday_ot_hours, 0).toFixed(1)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-amber-600">
                          {filteredReportWorkers.reduce((acc, w) => acc + w.total_ot_hours, 0).toFixed(1)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">-</td>
                        <td className="px-4 py-2.5 text-right font-mono text-amber-600">
                          {formatOMR(filteredReportWorkers.reduce((acc, w) => acc + w.ot_cost, 0))}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-purple-700 dark:text-purple-300">
                          {formatOMR(filteredReportWorkers.reduce((acc, w) => acc + w.total_cost, 0))}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* ==================================================================== */}
      {/* MODAL: WORKER DAY-BY-DAY ATTENDANCE LOG */}
      {/* ==================================================================== */}
      <Dialog open={isDailyLogModalOpen} onOpenChange={setIsDailyLogModalOpen}>
        <DialogContent className="sm:max-w-[750px] p-0 overflow-hidden rounded-2xl">
          <DialogHeader className="p-6 pb-4 bg-purple-50/50 border-b">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-purple-600 text-white rounded-xl shadow-sm">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-black text-slate-900">
                    {selectedWorkerDailyLog?.name_en}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 font-mono">
                    {selectedWorkerDailyLog?.emp_code} • {selectedWorkerDailyLog?.designation} •{' '}
                    {selectedWorkerDailyLog?.is_independent ? 'Independent / Direct' : selectedWorkerDailyLog?.supplier_name}
                  </DialogDescription>
                </div>
              </div>

              <Badge variant="outline" className="text-xs font-mono font-bold bg-white px-2.5 py-1">
                Gross: {selectedWorkerDailyLog ? formatOMR(selectedWorkerDailyLog.gross_salary) : '0.000'}
              </Badge>
            </div>
          </DialogHeader>

          {selectedWorkerDailyLog && timesheetReport && (
            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Mini Stats Banner */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 bg-slate-50 rounded-xl border text-center">
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-semibold">Days Worked</p>
                  <p className="text-base font-black text-slate-800 mt-0.5">{selectedWorkerDailyLog.days_worked}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-semibold">Regular Hours</p>
                  <p className="text-base font-black text-slate-800 mt-0.5">{selectedWorkerDailyLog.regular_hours.toFixed(1)}h</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-semibold">Overtime Hours</p>
                  <p className="text-base font-black text-amber-600 mt-0.5">{selectedWorkerDailyLog.total_ot_hours.toFixed(1)}h</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-semibold">Total Amount</p>
                  <p className="text-base font-black text-purple-700 mt-0.5">{formatOMR(selectedWorkerDailyLog.total_cost)}</p>
                </div>
              </div>

              {/* Day-by-Day Table */}
              <div className="border rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-[10px] font-bold text-slate-500 uppercase border-b">
                    <tr>
                      <th className="px-3 py-2 text-center w-14">Day</th>
                      <th className="px-3 py-2">Date & Weekday</th>
                      <th className="px-3 py-2">Day Status</th>
                      <th className="px-3 py-2 text-right">Reg Hrs</th>
                      <th className="px-3 py-2 text-right">OT Hrs</th>
                      <th className="px-3 py-2">Assigned Project</th>
                      <th className="px-3 py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Array.from({ length: timesheetReport.daysInMonth }, (_, i) => i + 1).map(day => {
                      const log = selectedWorkerDailyLog.daily_records[day];
                      const isWorkingDay = log?.day_type === 'working_day';
                      const isWorkingHol = log?.day_type === 'working_holiday';
                      const isHolOT = log?.day_type === 'holiday_overtime';
                      const isAbsent = log?.day_type === 'absent';
                      const isOff = !log?.day_type || log?.day_type === 'rest_day';

                      return (
                        <tr key={day} className={`hover:bg-slate-50/60 ${isAbsent ? 'bg-red-50/30' : isWorkingHol ? 'bg-amber-50/20' : ''}`}>
                          <td className="px-3 py-2 text-center font-mono font-bold text-slate-400">
                            {String(day).padStart(2, '0')}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px]">
                            {log?.date} <span className="text-slate-400">({log?.day_of_week})</span>
                          </td>
                          <td className="px-3 py-2">
                            {isWorkingDay && (
                              <Badge variant="outline" className="text-[10px] py-0 bg-emerald-50 text-emerald-700 border-emerald-200">
                                Working Day
                              </Badge>
                            )}
                            {isWorkingHol && (
                              <Badge variant="outline" className="text-[10px] py-0 bg-amber-50 text-amber-700 border-amber-200">
                                Working Holiday
                              </Badge>
                            )}
                            {isHolOT && (
                              <Badge variant="outline" className="text-[10px] py-0 bg-purple-50 text-purple-700 border-purple-200">
                                Holiday OT
                              </Badge>
                            )}
                            {isAbsent && (
                              <Badge variant="outline" className="text-[10px] py-0 bg-red-50 text-red-700 border-red-200">
                                Absent
                              </Badge>
                            )}
                            {isOff && (
                              <span className="text-slate-300 text-[10px]">-</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {log && log.hours_worked > 0 ? log.hours_worked.toFixed(1) : '-'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-amber-600">
                            {log && log.overtime_hours > 0 ? log.overtime_hours.toFixed(1) : '-'}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {log?.project_name || '-'}
                          </td>
                          <td className="px-3 py-2 text-slate-400 text-[11px] truncate max-w-[140px]">
                            {log?.reason || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <DialogFooter className="p-4 px-6 bg-slate-50 border-t flex justify-end">
            <Button variant="outline" onClick={() => setIsDailyLogModalOpen(false)} className="rounded-xl">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================================================================== */}
      {/* MODAL 1: ADD / EDIT SUPPLY WORKER */}
      {/* ==================================================================== */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[550px] p-0 overflow-hidden rounded-2xl">
          <form onSubmit={handleSubmit}>
            <DialogHeader className="p-6 pb-4 bg-purple-50/50 border-b">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-purple-600 text-white rounded-xl shadow-sm">
                  <HardHat className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-black text-slate-900">
                    {editingWorker ? 'Edit Supply Labour Worker' : 'Add Supply Labour Worker'}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    Simplified record: Civil ID, Mobile, Fixed Gross rate, and Supplier Agency.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Full Name */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">
                  Full Name (English) <span className="text-red-500">*</span>
                </Label>
                <Input
                  required
                  placeholder="e.g. Suresh Kumar"
                  value={formData.name_en}
                  onChange={e => setFormData({ ...formData, name_en: e.target.value })}
                  className="rounded-xl h-10"
                />
              </div>

              {/* Civil ID & Mobile Number in 2 columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">
                    Civil ID Number <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    placeholder="e.g. 12345678"
                    value={formData.civil_id}
                    onChange={e => setFormData({ ...formData, civil_id: e.target.value })}
                    className="rounded-xl h-10 font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">
                    Mobile Phone Number <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    placeholder="e.g. +968 91234567"
                    value={formData.contact_phone}
                    onChange={e => setFormData({ ...formData, contact_phone: e.target.value })}
                    className="rounded-xl h-10"
                  />
                </div>
              </div>

              {/* Fixed Gross Salary & Supplier Agency in 2 columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">
                    Fixed Gross Monthly Salary (OMR) <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder="e.g. 180.000"
                    value={formData.gross_salary}
                    onChange={e => setFormData({ ...formData, gross_salary: e.target.value })}
                    className="rounded-xl h-10 font-mono font-bold"
                  />
                  <p className="text-[10px] text-slate-400">
                    Overtime rate will be: Gross / 240 OMR/hr
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-700">
                      Supplier Agency
                    </Label>
                    <button
                      type="button"
                      onClick={handleOpenCreateAgency}
                      className="text-[11px] text-purple-600 hover:text-purple-700 font-bold flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> New Agency
                    </button>
                  </div>
                  <Select
                    items={workerAgencyItems}
                    value={formData.supplier_name || '__none__'}
                    onValueChange={(val: string | null) => setFormData({ ...formData, supplier_name: (!val || val === '__none__') ? '' : val })}
                  >
                    <SelectTrigger className="rounded-xl h-10 w-full">
                      <SelectValue placeholder="Select supplier agency...">
                        {formData.supplier_name ? (workerAgencyItems[formData.supplier_name] || formData.supplier_name) : 'Direct / Independent (No Agency)'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Direct / Independent (No Agency)</SelectItem>
                      {allSupplierOptions.map(name => {
                        const agency = agencies.find(a => a.name.toLowerCase() === name.toLowerCase());
                        return (
                          <SelectItem key={name} value={name}>
                            {name} {agency && agency.status === 'inactive' ? '(Inactive)' : ''}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Bank Account (Optional) */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-slate-500" />
                  <span className="text-xs font-bold text-slate-700">Bank Account Details (Optional)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[11px] text-slate-500">Bank Name</Label>
                    <Input
                      placeholder="e.g. Bank Muscat"
                      value={formData.bank_name}
                      onChange={e => setFormData({ ...formData, bank_name: e.target.value })}
                      className="rounded-lg h-9 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-slate-500">Account / IBAN Number</Label>
                    <Input
                      placeholder="OM..."
                      value={formData.bank_iban}
                      onChange={e => setFormData({ ...formData, bank_iban: e.target.value })}
                      className="rounded-lg h-9 text-xs font-mono mt-1 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Status & Designation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Designation / Role</Label>
                  <Input
                    placeholder="e.g. Mason / Electrician / Helper"
                    value={formData.designation}
                    onChange={e => setFormData({ ...formData, designation: e.target.value })}
                    className="rounded-xl h-10"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Status</Label>
                  <Select
                    items={workerStatusItems}
                    value={formData.status}
                    onValueChange={(val: string | null) => setFormData({ ...formData, status: (val as 'active' | 'terminated') || 'active' })}
                  >
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue>
                        {workerStatusItems[formData.status] || 'Active (Available on Timesheets)'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active (Available on Timesheets)</SelectItem>
                      <SelectItem value="terminated">Inactive / Terminated</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <DialogFooter className="p-4 px-6 bg-slate-50 border-t flex flex-row items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
                disabled={submitting}
                className="rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingWorker ? 'Save Changes' : 'Add to Roster'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ==================================================================== */}
      {/* MODAL 2: ADD / EDIT SUPPLIER AGENCY */}
      {/* ==================================================================== */}
      <Dialog open={isAgencyModalOpen} onOpenChange={setIsAgencyModalOpen}>
        <DialogContent className="sm:max-w-[500px] p-0 overflow-hidden rounded-2xl">
          <form onSubmit={handleAgencySubmit}>
            <DialogHeader className="p-6 pb-4 bg-blue-50/50 border-b">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow-sm">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-black text-slate-900">
                    {editingAgency ? 'Edit Supplier Agency' : 'Add Supplier Agency'}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    Register a manpower vendor agency providing outsourced site workers.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Agency Name */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">
                  Agency Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  required
                  placeholder="e.g. Al Manahil Manpower Services LLC"
                  value={agencyFormData.name}
                  onChange={e => setAgencyFormData({ ...agencyFormData, name: e.target.value })}
                  className="rounded-xl h-10"
                />
              </div>

              {/* CR Number & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Commercial Reg. (CR)</Label>
                  <Input
                    placeholder="e.g. 1234567"
                    value={agencyFormData.cr_number}
                    onChange={e => setAgencyFormData({ ...agencyFormData, cr_number: e.target.value })}
                    className="rounded-xl h-10 font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Status</Label>
                  <Select
                    items={agencyStatusItems}
                    value={agencyFormData.status}
                    onValueChange={(val: any) => setAgencyFormData({ ...agencyFormData, status: val || 'active' })}
                  >
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue>
                        {agencyStatusItems[agencyFormData.status] || 'Active'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Contact Person & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Contact Person</Label>
                  <Input
                    placeholder="e.g. Said Al Harthy"
                    value={agencyFormData.contact_person}
                    onChange={e => setAgencyFormData({ ...agencyFormData, contact_person: e.target.value })}
                    className="rounded-xl h-10"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Contact Phone</Label>
                  <Input
                    placeholder="e.g. +968 91112222"
                    value={agencyFormData.contact_phone}
                    onChange={e => setAgencyFormData({ ...agencyFormData, contact_phone: e.target.value })}
                    className="rounded-xl h-10"
                  />
                </div>
              </div>

              {/* Email & Address */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Contact Email</Label>
                <Input
                  type="email"
                  placeholder="contact@agency.com"
                  value={agencyFormData.contact_email}
                  onChange={e => setAgencyFormData({ ...agencyFormData, contact_email: e.target.value })}
                  className="rounded-xl h-10"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Office / Yard Address</Label>
                <Input
                  placeholder="e.g. Way 2134, Al Ghubrah, Muscat"
                  value={agencyFormData.address}
                  onChange={e => setAgencyFormData({ ...agencyFormData, address: e.target.value })}
                  className="rounded-xl h-10"
                />
              </div>

              {/* Commercial Terms & Notes */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Notes & Payment Terms</Label>
                <Textarea
                  placeholder="e.g. Payment due within 30 days of monthly timesheet invoice verification..."
                  value={agencyFormData.notes}
                  onChange={e => setAgencyFormData({ ...agencyFormData, notes: e.target.value })}
                  className="rounded-xl min-h-[70px] text-xs"
                />
              </div>
            </div>

            <DialogFooter className="p-4 px-6 bg-slate-50 border-t flex flex-row items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAgencyModalOpen(false)}
                disabled={agencySubmitting}
                className="rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={agencySubmitting}
                className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl gap-2"
              >
                {agencySubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingAgency ? 'Save Agency' : 'Register Agency'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
