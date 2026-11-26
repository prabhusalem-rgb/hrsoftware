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
  ExternalLink
} from 'lucide-react';
import { toast } from 'sonner';
import { formatOMR } from '@/lib/utils/currency';
import {
  getSupplyLabourWorkers,
  getSuppliersList,
  getSupplierAgencies,
  createSupplyLabourWorker,
  updateSupplyLabourWorker,
  deleteSupplyLabourWorker,
  createSupplierAgency,
  updateSupplierAgency,
  deleteSupplierAgency
} from './actions';
import { Employee, SupplierAgency } from '@/types';
import Link from 'next/link';

export default function SupplyLabourPage() {
  const { activeCompanyId, activeCompany, hasPermission, profile } = useCompany();
  const isSuperAdmin = profile?.role === 'super_admin';

  // Navigation tab
  const [activeTab, setActiveTab] = useState<'workers' | 'agencies'>('workers');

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
    return Array.from(set).sort();
  }, [agencies, suppliers]);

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
      <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as 'workers' | 'agencies')} className="space-y-6">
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
          </TabsList>

          {activeTab === 'workers' ? (
            <Button variant="outline" size="sm" onClick={handleExportCSV} className="gap-2 self-start sm:self-auto">
              <Download className="w-4 h-4" />
              Export CSV
            </Button>
          ) : (
            <p className="text-xs text-slate-400">
              Registered manpower vendor agencies for timesheet billing and contractor reporting
            </p>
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
      </Tabs>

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
                    value={formData.supplier_name || '__none__'}
                    onValueChange={(val: string | null) => setFormData({ ...formData, supplier_name: (!val || val === '__none__') ? '' : val })}
                  >
                    <SelectTrigger className="rounded-xl h-10 w-full">
                      <SelectValue placeholder="Select supplier agency...">
                        {formData.supplier_name ? formData.supplier_name : 'Direct / Independent (No Agency)'}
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
                    value={formData.status}
                    onValueChange={(val: string | null) => setFormData({ ...formData, status: (val as 'active' | 'terminated') || 'active' })}
                  >
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue>
                        {formData.status === 'active' ? 'Active (Available on Timesheets)' : 'Inactive / Terminated'}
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
                    value={agencyFormData.status}
                    onValueChange={(val: any) => setAgencyFormData({ ...agencyFormData, status: val || 'active' })}
                  >
                    <SelectTrigger className="h-10 rounded-xl w-full">
                      <SelectValue>
                        {agencyFormData.status === 'active' ? 'Active' : 'Inactive'}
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
