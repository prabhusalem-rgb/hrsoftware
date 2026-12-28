'use client';

// ============================================================
// Leave Management Page — Leave types, requests, balances.
// Includes leave settlement status tracking.
// ============================================================

import { useState, useMemo, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Plus, Pencil, Trash2, Search, CalendarDays, Check, X, ShieldCheck, ArrowUpRight, Download, CalendarX, Info, UserCheck, FileDown, Paperclip, ChevronLeft, ChevronRight, Filter } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { useCompany } from '@/components/providers/CompanyProvider';
import { useEmployees } from '@/hooks/queries/useEmployees';
import { useLeaves } from '@/hooks/queries/useLeaves';
import { useLeaveRequests } from '@/hooks/queries/useLeaveRequests';
import { useLeaveTypes } from '@/hooks/queries/useLeaveTypes';
import { useLeaveBalances } from '@/hooks/queries/useLeaveBalances';
import { useLeaveMutations } from '@/hooks/queries/useLeaveMutations';
import { Leave, LeaveType, LeaveBalance, LeaveStatus, SettlementStatus, Employee } from '@/types';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { checkLeaveEligibility } from '@/lib/leave-eligibility';
import { createClient } from '@/lib/supabase/client';
import { format } from 'date-fns';
import { downloadRejoiningReportPDF } from '@/lib/pdf-utils';
import { FileUpload } from '@/components/ui/file-upload';

const RejoinDialog = dynamic(() => import('@/components/employees/RejoinDialog').then(mod => mod.RejoinDialog), { ssr: false });

const statusColors: Record<LeaveStatus, string> = {
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  approved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  rejected: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  cancelled: 'bg-gray-100 text-gray-700 dark:bg-gray-900/30 dark:text-gray-400',
};

const settlementColors: Record<SettlementStatus, string> = {
  none: '', pending: 'bg-blue-100 text-blue-700', settled: 'bg-emerald-100 text-emerald-700',
  salary_hold: 'bg-red-100 text-red-700',
};

const safeFormatDate = (val: string | null | undefined, fmt = 'dd/MM/yyyy'): string => {
  if (!val) return '—';
  try {
    const d = new Date(val);
    return isNaN(d.getTime()) ? String(val) : format(d, fmt);
  } catch {
    return String(val);
  }
};

export default function LeavesPage() {
  const router = useRouter();
  const { activeCompanyId, activeCompany } = useCompany();
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [search, setSearch] = useState('');
  const [requestsStatusFilter, setRequestsStatusFilter] = useState<LeaveStatus | 'all'>('all');
  const [requestsPage, setRequestsPage] = useState<number>(1);
  const [historyPage, setHistoryPage] = useState<number>(1);
  const PAGE_SIZE = 25;
  const [employeeSearchOpen, setEmployeeSearchOpen] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogEmployeeSearchOpen, setDialogEmployeeSearchOpen] = useState(false);
  const [typeDialogOpen, setTypeDialogOpen] = useState(false);
  const [seedDialogOpen, setSeedDialogOpen] = useState(false);
  const [historyEmployeeId, setHistoryEmployeeId] = useState<string | null>(null);
  const [historyStatusFilter, setHistoryStatusFilter] = useState<LeaveStatus | 'all'>('all');
  const [historySettlementFilter, setHistorySettlementFilter] = useState<SettlementStatus | 'all'>('all');
  const [historyDateFrom, setHistoryDateFrom] = useState<string>('');
  const [historyDateTo, setHistoryDateTo] = useState<string>('');
  const [editing, setEditing] = useState<Leave | null>(null);
  const [rejoinLeave, setRejoinLeave] = useState<Leave | null>(null);
  const [rejoinEmployee, setRejoinEmployee] = useState<Employee | null>(null);
  const [generatingPdfId, setGeneratingPdfId] = useState<string | null>(null);
  const [form, setForm] = useState({ 
    employee_id: '', 
    leave_type_id: '', 
    start_date: '', 
    end_date: '', 
    days: 0, 
    notes: '', 
    settlement_status: 'none' as SettlementStatus,
    attachment_url: '',
    attachment_name: '',
  });
  const [typeForm, setTypeForm] = useState({ name: '', is_paid: true, max_days: 30, carry_forward_max: 0, company_id: activeCompanyId });
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [currentBalance, setCurrentBalance] = useState<LeaveBalance | null>(null);
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [lapseDialogOpen, setLapseDialogOpen] = useState(false);
  const [lapsingBalance, setLapsingBalance] = useState<LeaveBalance | null>(null);
  const [lapseDays, setLapseDays] = useState<string>('');
  const [lapseReason, setLapseReason] = useState<string>('');

  const { data: employeesData = [] } = useEmployees({ companyId: activeCompanyId });
  const { data: leavesData = [], isLoading: leavesLoading } = useLeaves(activeCompanyId);
  const { data: externalLeaveRequests = [] } = useLeaveRequests(activeCompanyId);
  const { data: typesData = [], isLoading: typesLoading } = useLeaveTypes(activeCompanyId);
  // All balances (used for form validation)
  const { data: allBalances = [], isLoading: balancesLoading } = useLeaveBalances(activeCompanyId, selectedYear);
  // Filtered balances for selected employee (fetched directly from server)
  const { data: filteredBalances = [], isLoading: filteredLoading } = useLeaveBalances(
    activeCompanyId,
    selectedYear,
    selectedEmployeeId || undefined
  );
  const { saveLeave, updateLeaveStatus, createLeaveType, deleteLeave, seedLeaveTypes, syncLeaveBalances, updateLapsedLeave } = useLeaveMutations(activeCompanyId);

  const leaves = leavesData;
  const leaveTypes = typesData;
  // allBalances: all employee balances (for form validation)
  // filteredBalances: only the selected employee's balances (from server-side filtered query)
  const employees = employeesData;

  // Fetch current balance for the selected employee & leave type
  useEffect(() => {
    if (!form.employee_id || !form.leave_type_id || !activeCompanyId) {
      setCurrentBalance(null);
      return;
    }

    const fetchBalance = async () => {
      setBalanceLoading(true);
      setCurrentBalance(null); // Clear previous
      const supabase = createClient();
      if (!supabase) {
        toast.error('Database connection failed');
        setBalanceLoading(false);
        return;
      }

      // First try allBalances cache
      const cached = allBalances.find(
        b => b.employee_id === form.employee_id &&
              b.leave_type_id === form.leave_type_id &&
              b.year === selectedYear
      );

      if (cached) {
        setCurrentBalance(cached);
        setBalanceLoading(false);
        return;
      }

      // If not in cache, fetch directly from server
      const { data, error } = await supabase
        .from('leave_balances')
        .select('*')
        .eq('employee_id', form.employee_id)
        .eq('leave_type_id', form.leave_type_id)
        .eq('year', selectedYear)
        .single();

      if (!error && data) {
        setCurrentBalance(data as LeaveBalance);
      } else {
        setCurrentBalance(null);
      }
      setBalanceLoading(false);
    };

    fetchBalance();
  }, [form.employee_id, form.leave_type_id, selectedYear, allBalances, activeCompanyId]);

  // Automatic Background Sync: Sync balances whenever the year or company changes
  useEffect(() => {
    if (activeCompanyId && selectedYear) {
      syncLeaveBalances.mutate({ year: selectedYear, silent: true });
    }
  }, [activeCompanyId, selectedYear]); // Trigger on year or company change

  const getEmpName = (id: string | undefined) => employees.find(e => e.id === id)?.name_en || id || 'Unknown';
  const getTypeName = (id: string | undefined) => leaveTypes.find(t => t.id === id)?.name || id || 'Unknown';

  // Live status counts for leave requests
  const pendingExternalRequests = useMemo(() => {
    return (externalLeaveRequests || []).filter((r: any) =>
      r.status === 'pending' || r.status === 'hr_approved' || r.status === 'ops_approved'
    );
  }, [externalLeaveRequests]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: leaves.length + pendingExternalRequests.length,
      pending: pendingExternalRequests.length,
      approved: 0,
      rejected: 0,
      cancelled: 0,
    };
    leaves.forEach(l => {
      if (counts[l.status as LeaveStatus] !== undefined) {
        counts[l.status as LeaveStatus]++;
      }
    });
    return counts;
  }, [leaves, pendingExternalRequests]);

  const filtered = useMemo(() => {
    const matchingLeaves = leaves.filter(l => {
      const matchesSearch = !search.trim() || getEmpName(l.employee_id).toLowerCase().includes(search.toLowerCase());
      const matchesStatus = requestsStatusFilter === 'all' || l.status === requestsStatusFilter;
      return matchesSearch && matchesStatus;
    });

    const includeExternal = requestsStatusFilter === 'all' || requestsStatusFilter === 'pending';
    if (!includeExternal || pendingExternalRequests.length === 0) {
      return matchingLeaves;
    }

    const matchingExternal = pendingExternalRequests
      .filter((r: any) => {
        if (!search.trim()) return true;
        const empName = r.employee?.name_en || getEmpName(r.employee_id);
        return empName.toLowerCase().includes(search.toLowerCase());
      })
      .map((r: any) => ({
        ...r,
        isExternalRequest: true,
      }));

    return [...matchingExternal, ...matchingLeaves];
  }, [leaves, pendingExternalRequests, search, requestsStatusFilter, employees]);

  const totalRequestsPages = Math.ceil(filtered.length / PAGE_SIZE) || 1;
  const paginatedRequests = useMemo(() => {
    const startIndex = (requestsPage - 1) * PAGE_SIZE;
    return filtered.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filtered, requestsPage]);

  const filteredTypes = leaveTypes;

  // === LEAVE HISTORY FILTERING ===
  const filteredHistory = useMemo(() => {
    let result = [...leaves];

    // Filter by employee
    if (historyEmployeeId) {
      result = result.filter(l => l.employee_id === historyEmployeeId);
    }

    // Filter by status
    if (historyStatusFilter !== 'all') {
      result = result.filter(l => l.status === historyStatusFilter);
    }

    // Filter by settlement status
    if (historySettlementFilter !== 'all') {
      result = result.filter(l => l.settlement_status === historySettlementFilter);
    }

    // Filter by date range (based on start_date)
    if (historyDateFrom) {
      result = result.filter(l => l.start_date >= historyDateFrom);
    }
    if (historyDateTo) {
      result = result.filter(l => l.end_date <= historyDateTo);
    }

    // Sort by start_date descending (most recent first)
    result.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());

    return result;
  }, [leaves, historyEmployeeId, historyStatusFilter, historySettlementFilter, historyDateFrom, historyDateTo]);

  const totalHistoryPages = Math.ceil(filteredHistory.length / PAGE_SIZE) || 1;
  const paginatedHistory = useMemo(() => {
    const startIndex = (historyPage - 1) * PAGE_SIZE;
    return filteredHistory.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filteredHistory, historyPage]);

  // Pagination UI helper
  const renderPaginationButtons = (
    currentPage: number,
    totalPages: number,
    onPageChange: (p: number) => void
  ) => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;
    if (totalPages <= maxVisible) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);

      if (start > 2) pages.push('ellipsis-start');
      for (let i = start; i <= end; i++) pages.push(i);
      if (end < totalPages - 1) pages.push('ellipsis-end');

      pages.push(totalPages);
    }

    return pages.map((page, idx) => {
      if (typeof page === 'string') {
        return (
          <span key={`ellipsis-${idx}`} className="px-2 text-muted-foreground text-xs select-none">
            •••
          </span>
        );
      }
      return (
        <Button
          key={page}
          variant={currentPage === page ? 'default' : 'outline'}
          size="sm"
          className={`h-8 w-8 text-xs font-semibold rounded-lg transition-all ${
            currentPage === page
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
              : 'hover:bg-slate-100 text-slate-600'
          }`}
          onClick={() => onPageChange(page)}
        >
          {page}
        </Button>
      );
    });
  };

  // CSV Export helper
  const generateLeaveHistoryCSV = (data: Leave[], employees: Employee[], leaveTypes: LeaveType[]) => {
    const headers = ['Employee Code', 'Employee Name', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status', 'Settlement Status', 'Return Date', 'Notes'];
    const rows = data.map(leave => {
      const emp = employees.find(e => e.id === leave.employee_id);
      const lt = leaveTypes.find(t => t.id === leave.leave_type_id);
      return [
        emp?.emp_code || '',
        emp?.name_en || '',
        lt?.name || '',
        leave.start_date,
        leave.end_date,
        leave.days.toString(),
        leave.status,
        leave.settlement_status,
        leave.return_date || '',  // Return date if employee has rejoined
        (leave.notes || '').replace(/[\r\n]+/g, ' '),
      ];
    });

    return [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
  };

  const handleOpenRejoin = (leave: Leave) => {
    const emp = employees.find(e => e.id === leave.employee_id) || null;
    setRejoinEmployee(emp);
    setRejoinLeave(leave);
  };

  const handleDownloadRejoiningReport = async (leave: Leave) => {
    const emp = employees.find(e => e.id === leave.employee_id);
    if (!emp) {
      toast.error('Employee details not found');
      return;
    }
    if (!activeCompany) {
      toast.error('Company details not loaded');
      return;
    }
    const lt = leaveTypes.find(t => t.id === leave.leave_type_id);
    const leaveWithTypeName = {
      ...leave,
      leave_types: { name: lt?.name || 'Annual Leave' }
    };
    try {
      setGeneratingPdfId(leave.id);
      await downloadRejoiningReportPDF({
        employee: emp,
        company: activeCompany,
        rejoinDate: leave.return_date || undefined,
        leave: leaveWithTypeName,
      });
      toast.success('Rejoining Report PDF downloaded');
    } catch (err: any) {
      console.error('Failed to generate rejoining report:', err);
      toast.error(err.message || 'Failed to generate Rejoining Report PDF');
    } finally {
      setGeneratingPdfId(null);
    }
  };

  const openNew = () => {
    setEditing(null);
    setForm({ 
      employee_id: '', 
      leave_type_id: '', 
      start_date: '', 
      end_date: '', 
      days: 0, 
      notes: '', 
      settlement_status: 'none',
      attachment_url: '',
      attachment_name: '',
    });
    setIsHalfDay(false);
    setCurrentBalance(null);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.employee_id || !form.leave_type_id || !form.start_date || !form.end_date) {
      toast.error('Please fill all required fields');
      return;
    }

    const startDate = new Date(form.start_date);
    const endDate = new Date(form.end_date);

    // Validate date range
    if (endDate < startDate) {
      toast.error('End date cannot be before start date');
      return;
    }

    // Check for overlapping leave requests for the same employee
    // Only check approved or pending leaves (rejected/cancelled are fine)
    const employeeExistingLeaves = leaves.filter(
      l => l.employee_id === form.employee_id &&
           (l.status === 'approved' || l.status === 'pending') &&
           l.id !== editing?.id // Exclude current leave if editing
    );

    const conflictingLeave = employeeExistingLeaves.find(leave => {
      const leaveStart = new Date(leave.start_date);
      const leaveEnd = new Date(leave.end_date);
      return startDate <= leaveEnd && endDate >= leaveStart;
    });

    if (conflictingLeave) {
      const conflictStart = format(new Date(conflictingLeave.start_date), 'dd/MM/yyyy');
      const conflictEnd = format(new Date(conflictingLeave.end_date), 'dd/MM/yyyy');
      toast.error(
        `Date conflict: Employee already has ${conflictingLeave.status} leave from ${conflictStart} to ${conflictEnd}. ` +
        `Cannot apply for overlapping dates.`
      );
      return;
    }

    // Calculate days (inclusive)
    const calculatedDays = isHalfDay ? 0.5 : (Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);

    // Use currentBalance from state (already fetched when leave type was selected)
    const balanceRecord = currentBalance;

    if (!balanceRecord) {
      toast.error('No leave balance configured for this employee, leave type, and year. Please click "Sync & Initialize Balances" to create records.');
      return;
    }

    // Calculate available days (add back current leave's days if editing an approved leave)
    let availableDays = balanceRecord.balance;
    if (editing && editing.status === 'approved' && editing.employee_id === form.employee_id && editing.leave_type_id === form.leave_type_id) {
      availableDays += editing.days;
    }

    // Get leave type to check if it's Annual Leave (which allows 3-day overdraft)
    const selectedType = leaveTypes.find(t => t.id === form.leave_type_id);
    const isAnnualLeave = selectedType?.name.toLowerCase().includes('annual');
    const overdraftDays = isAnnualLeave ? 3 : 0;
    const maxAllowedDays = availableDays + overdraftDays;

    // Validation: Check if days exceed allowed limit (balance + overdraft for Annual Leave)
    if (calculatedDays > maxAllowedDays) {
      if (overdraftDays > 0) {
        toast.error(`Cannot request ${calculatedDays} days. Maximum allowed for Annual Leave is ${maxAllowedDays.toFixed(1)} days (${availableDays.toFixed(1)} balance + 3-day overdraft).`);
      } else {
        toast.error(`Cannot request ${calculatedDays} days. Only ${availableDays.toFixed(1)} days available.`);
      }
      return;
    }

    await saveLeave.mutateAsync({ id: editing?.id, formData: { ...form, days: calculatedDays } });
    setDialogOpen(false);
    setCurrentBalance(null);
  };

  const handleApprove = async (id: string) => {
    await updateLeaveStatus.mutateAsync({ id, status: 'approved' });
  };

  const handleReject = async (id: string) => {
    await updateLeaveStatus.mutateAsync({ id, status: 'rejected' });
  };

  const handleDelete = async (id: string) => {
    await deleteLeave.mutateAsync(id);
  };

  const handleSaveType = async () => {
    if (!typeForm.name) { toast.error('Name is required'); return; }
    await createLeaveType.mutateAsync(typeForm);
    setTypeDialogOpen(false);
  };

  if ((leavesLoading || typesLoading || balancesLoading) && !leavesData) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Leave Management</h1>
          <p className="text-muted-foreground text-sm">Manage leave requests, types, and balances</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setSeedDialogOpen(true)} className="gap-2 border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800">
            <ShieldCheck className="w-4 h-4" /> Seed Omani Defaults
          </Button>
          <Button variant="outline" onClick={() => setTypeDialogOpen(true)} className="gap-2"><Plus className="w-4 h-4" /> Leave Type</Button>
          <Button onClick={openNew} className="gap-2"><Plus className="w-4 h-4" /> New Request</Button>
        </div>
      </div>

      <Tabs defaultValue="requests">
        <TabsList>
          <TabsTrigger value="requests" className="gap-2">
            Requests
            {statusCounts.pending > 0 && (
              <Badge className="h-5 px-1.5 text-[10px] font-bold bg-amber-500 hover:bg-amber-600 text-white border-0">
                {statusCounts.pending}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="balances">Balances</TabsTrigger>
          <TabsTrigger value="types">Leave Types</TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="mt-4">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Search Input */}
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by employee name..."
                    value={search}
                    onChange={e => {
                      setSearch(e.target.value);
                      setRequestsPage(1);
                    }}
                    className="pl-9 h-9 text-xs rounded-xl"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setRequestsPage(1);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Status Dropdown Filter */}
                <div className="w-full sm:w-52">
                  <Select
                    value={requestsStatusFilter}
                    onValueChange={(val: any) => {
                      setRequestsStatusFilter(val || 'all');
                      setRequestsPage(1);
                    }}
                  >
                    <SelectTrigger className="h-9 rounded-xl w-full text-xs">
                      <SelectValue placeholder="All Statuses">
                        {requestsStatusFilter === 'all'
                          ? `All Statuses (${statusCounts.all})`
                          : requestsStatusFilter === 'pending'
                          ? `Pending (${statusCounts.pending})`
                          : requestsStatusFilter === 'approved'
                          ? `Approved (${statusCounts.approved})`
                          : requestsStatusFilter === 'rejected'
                          ? `Rejected (${statusCounts.rejected})`
                          : `Cancelled (${statusCounts.cancelled})`}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        <span className="flex items-center justify-between w-full gap-2">
                          <span>All Statuses</span>
                          <span className="text-[10px] text-muted-foreground font-mono">({statusCounts.all})</span>
                        </span>
                      </SelectItem>
                      <SelectItem value="pending">
                        <span className="flex items-center justify-between w-full gap-2">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-500" />
                            Pending
                          </span>
                          <span className="text-[10px] text-amber-600 font-mono font-bold">({statusCounts.pending})</span>
                        </span>
                      </SelectItem>
                      <SelectItem value="approved">
                        <span className="flex items-center justify-between w-full gap-2">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Approved
                          </span>
                          <span className="text-[10px] text-emerald-600 font-mono font-bold">({statusCounts.approved})</span>
                        </span>
                      </SelectItem>
                      <SelectItem value="rejected">
                        <span className="flex items-center justify-between w-full gap-2">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-red-500" />
                            Rejected
                          </span>
                          <span className="text-[10px] text-red-600 font-mono font-bold">({statusCounts.rejected})</span>
                        </span>
                      </SelectItem>
                      <SelectItem value="cancelled">
                        <span className="flex items-center justify-between w-full gap-2">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                            Cancelled
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">({statusCounts.cancelled})</span>
                        </span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Quick Status Filter Pills with live counters */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                {(
                  [
                    { key: 'all', label: 'All Requests', count: statusCounts.all, dot: 'bg-slate-400' },
                    { key: 'pending', label: 'Pending', count: statusCounts.pending, dot: 'bg-amber-500' },
                    { key: 'approved', label: 'Approved', count: statusCounts.approved, dot: 'bg-emerald-500' },
                    { key: 'rejected', label: 'Rejected', count: statusCounts.rejected, dot: 'bg-red-500' },
                    { key: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled, dot: 'bg-slate-400' },
                  ] as const
                ).map(pill => {
                  const isActive = requestsStatusFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => {
                        setRequestsStatusFilter(pill.key);
                        setRequestsPage(1);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all shrink-0 ${
                        isActive
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />
                      <span>{pill.label}</span>
                      <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                        isActive
                          ? 'bg-white/20 text-white dark:bg-slate-900/20 dark:text-slate-900'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}>
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[60vh]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead><TableHead>Type</TableHead><TableHead>Dates</TableHead>
                      <TableHead>Days</TableHead><TableHead>Status</TableHead><TableHead>Settlement</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-12 text-slate-500">
                          No leave requests found matching your filter criteria.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedRequests.map((leave: any) => {
                      if (leave.isExternalRequest) {
                        const empName = leave.employee?.name_en || getEmpName(leave.employee_id);
                        const statusLabel =
                          leave.status === 'pending'
                            ? 'pending'
                            : leave.status === 'hr_approved'
                            ? 'HR Approved'
                            : 'Ops Approved';
                        return (
                          <TableRow key={`req-${leave.id}`}>
                            <TableCell className="font-medium text-sm">
                              <div className="flex flex-col gap-0.5">
                                <span>{empName}</span>
                                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-normal">
                                  Leave Request
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col gap-1 items-start">
                                <Badge variant="outline">{leave.leave_type}</Badge>
                                {leave.attachment_url && (
                                  <a
                                    href={leave.attachment_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 hover:underline"
                                    title={leave.attachment_name || 'View Attachment'}
                                  >
                                    <Paperclip className="w-3 h-3" />
                                    <span className="truncate max-w-[120px]">{leave.attachment_name || 'Attachment'}</span>
                                  </a>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm">{leave.start_date} → {leave.end_date}</TableCell>
                            <TableCell className="text-sm font-medium">{leave.days}</TableCell>
                            <TableCell>
                              <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-0">
                                {statusLabel}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <span className="text-xs text-muted-foreground">—</span>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 px-2.5 text-xs gap-1"
                                onClick={() => router.push(`/dashboard/leave-requests/${leave.id}/view`)}
                              >
                                Review
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      }
                      return (
                        <TableRow key={leave.id}>
                          <TableCell className="font-medium text-sm">{getEmpName(leave.employee_id)}</TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-1 items-start">
                              <Badge variant="outline">{getTypeName(leave.leave_type_id)}</Badge>
                              {leave.attachment_url && (
                                <a
                                  href={leave.attachment_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 hover:underline"
                                  title={leave.attachment_name || 'View Attachment'}
                                >
                                  <Paperclip className="w-3 h-3" />
                                  <span className="truncate max-w-[120px]">{leave.attachment_name || 'Attachment'}</span>
                                </a>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">{leave.start_date} → {leave.end_date}</TableCell>
                          <TableCell className="text-sm font-medium">{leave.days}</TableCell>
                          <TableCell>
                            {leave.return_date ? (
                              <Badge className="bg-blue-100 text-blue-700 border-0">
                                Returned {safeFormatDate(leave.return_date)}
                              </Badge>
                            ) : (
                              <Badge className={`${statusColors[leave.status as LeaveStatus]} border-0`}>{leave.status}</Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {leave.settlement_status !== 'none' && (
                              <Badge className={`${settlementColors[leave.settlement_status as SettlementStatus]} border-0`}>{leave.settlement_status.replace('_', ' ')}</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {leave.status === 'pending' && (
                              <>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-emerald-600" onClick={() => handleApprove(leave.id)}><Check className="w-3.5 h-3.5" /></Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600" onClick={() => handleReject(leave.id)}><X className="w-3.5 h-3.5" /></Button>
                              </>
                            )}
                            {leave.status === 'approved' && (
                              <>
                                {leave.return_date ? (
                                  <>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-8 px-2 text-xs text-blue-700 hover:bg-blue-50 border-blue-200 gap-1 font-medium"
                                      onClick={() => handleOpenRejoin(leave)}
                                      title="Edit Rejoining Date"
                                    >
                                      <UserCheck className="w-3.5 h-3.5" />
                                      Edit Rejoin
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                                      disabled={generatingPdfId === leave.id}
                                      onClick={() => handleDownloadRejoiningReport(leave)}
                                      title="Download Rejoining Report PDF"
                                    >
                                      {generatingPdfId === leave.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <FileDown className="w-3.5 h-3.5" />
                                      )}
                                    </Button>
                                  </>
                                ) : (
                                  <Button
                                    variant="default"
                                    size="sm"
                                    className="h-8 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1 shadow-sm font-medium"
                                    onClick={() => handleOpenRejoin(leave)}
                                    title="Record Employee Rejoin"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    Rejoin
                                  </Button>
                                )}
                              </>
                            )}
                            {leave.settlement_status === 'settled' ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-slate-300 cursor-not-allowed"
                                disabled
                                title="Cannot delete - settlement payment processed. Delete the settlement first."
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={() => handleDelete(leave.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  }))}
                  </TableBody>
                </Table>
              </div>

              {/* Requests Pagination Controls (25 records per page) */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-6 py-3.5 border-t bg-slate-50/50">
                <p className="text-xs text-muted-foreground">
                  Showing <span className="font-semibold text-foreground">{filtered.length === 0 ? 0 : (requestsPage - 1) * PAGE_SIZE + 1}</span> to{' '}
                  <span className="font-semibold text-foreground">{Math.min(filtered.length, requestsPage * PAGE_SIZE)}</span> of{' '}
                  <span className="font-semibold text-foreground">{filtered.length}</span> records
                  <span className="text-[11px] text-muted-foreground ml-1.5">(25 per page)</span>
                </p>

                {totalRequestsPages > 1 && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg"
                      onClick={() => setRequestsPage(p => Math.max(1, p - 1))}
                      disabled={requestsPage === 1}
                      title="Previous Page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>

                    {renderPaginationButtons(requestsPage, totalRequestsPages, setRequestsPage)}

                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg"
                      onClick={() => setRequestsPage(p => Math.min(totalRequestsPages, p + 1))}
                      disabled={requestsPage === totalRequestsPages}
                      title="Next Page"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ===== LEAVE HISTORY TAB ===== */}
        <TabsContent value="history" className="mt-4">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle>Leave History</CardTitle>
                  <p className="text-sm text-muted-foreground mt-1">
                    Comprehensive record of all leave requests across all years
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {/* Employee Filter */}
                  <Popover open={employeeSearchOpen} onOpenChange={setEmployeeSearchOpen}>
                    <PopoverTrigger className="w-full max-w-[280px]">
                      <div
                        role="combobox"
                        aria-expanded={employeeSearchOpen}
                        className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background hover:bg-accent hover:text-accent-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Search className="h-4 w-4 shrink-0 opacity-50" />
                          {historyEmployeeId ? (
                            <span className="truncate">
                              {employees.find(e => e.id === historyEmployeeId)?.name_en || employees.find(e => e.id === historyEmployeeId)?.emp_code}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">All employees</span>
                          )}
                        </div>
                      </div>
                    </PopoverTrigger>
                    <PopoverContent className="w-full max-w-[280px] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Search employee by name or code..." className="h-9" />
                        <CommandList>
                          <CommandEmpty>No employee found.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              value="all"
                              onSelect={() => {
                                setHistoryEmployeeId(null);
                                setEmployeeSearchOpen(false);
                              }}
                            >
                              <Check className={`mr-2 h-4 w-4 ${historyEmployeeId === null ? 'opacity-100' : 'opacity-0'}`} />
                              <div className="flex flex-col">
                                <span>All Employees</span>
                              </div>
                            </CommandItem>
                            {employees.map(emp => (
                              <CommandItem
                                key={emp.id}
                                value={`${emp.name_en} ${emp.emp_code}`}
                                onSelect={() => {
                                  setHistoryEmployeeId(emp.id);
                                  setEmployeeSearchOpen(false);
                                }}
                              >
                                <Check className={`mr-2 h-4 w-4 ${historyEmployeeId === emp.id ? 'opacity-100' : 'opacity-0'}`} />
                                <div className="flex flex-col">
                                  <span>{emp.name_en}</span>
                                  <span className="text-xs text-muted-foreground">{emp.emp_code}</span>
                                </div>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {historyEmployeeId && (
                    <Button variant="ghost" size="sm" onClick={() => setHistoryEmployeeId(null)}>
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {/* Filters Bar */}
              <div className="px-4 py-3 border-b bg-slate-50/50 flex flex-wrap gap-3 items-center">
                {/* Status Filter */}
                <Select
                  value={historyStatusFilter}
                  onValueChange={(v: any) => {
                    setHistoryStatusFilter(v);
                    setHistoryPage(1);
                  }}
                >
                  <SelectTrigger className="w-[140px] h-8 text-xs">
                    <SelectValue placeholder="All Statuses">
                      {historyStatusFilter === 'all'
                        ? 'All Statuses'
                        : historyStatusFilter.charAt(0).toUpperCase() + historyStatusFilter.slice(1)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>

                {/* Settlement Filter */}
                <Select
                  value={historySettlementFilter}
                  onValueChange={(v: any) => {
                    setHistorySettlementFilter(v);
                    setHistoryPage(1);
                  }}
                >
                  <SelectTrigger className="w-[160px] h-8 text-xs">
                    <SelectValue placeholder="All Settlements">
                      {historySettlementFilter === 'all'
                        ? 'All Settlements'
                        : historySettlementFilter === 'none'
                        ? 'Not Settled'
                        : historySettlementFilter === 'pending'
                        ? 'Pending'
                        : historySettlementFilter === 'settled'
                        ? 'Settled'
                        : 'Salary Hold'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Settlements</SelectItem>
                    <SelectItem value="none">Not Settled</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="settled">Settled</SelectItem>
                    <SelectItem value="salary_hold">Salary Hold</SelectItem>
                  </SelectContent>
                </Select>

                {/* Date Range */}
                <div className="flex items-center gap-2">
                  <Label className="text-xs text-muted-foreground whitespace-nowrap flex items-center gap-1">
                    <CalendarDays className="w-3 h-3" /> From:
                  </Label>
                  <div className="w-[140px]">
                    <DatePickerInput
                      value={historyDateFrom}
                      onChange={e => {
                        setHistoryDateFrom(e.target.value);
                        setHistoryPage(1);
                      }}
                      className="h-8 text-xs w-full"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-xs text-muted-foreground whitespace-nowrap flex items-center gap-1">
                    <CalendarDays className="w-3 h-3" /> To:
                  </Label>
                  <div className="w-[140px]">
                    <DatePickerInput
                      value={historyDateTo}
                      onChange={e => {
                        setHistoryDateTo(e.target.value);
                        setHistoryPage(1);
                      }}
                      className="h-8 text-xs w-full"
                    />
                  </div>
                </div>

                <div className="ml-auto flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setHistoryStatusFilter('all');
                      setHistorySettlementFilter('all');
                      setHistoryDateFrom('');
                      setHistoryDateTo('');
                      setHistoryPage(1);
                    }}
                    className="h-8 text-xs"
                  >
                    Clear Filters
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const csv = generateLeaveHistoryCSV(filteredHistory, employees, leaveTypes);
                      const blob = new Blob([csv], { type: 'text/csv' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `leave-history-${historyEmployeeId || 'all'}-${format(new Date(), 'yyyy-MM-dd')}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast.success('Export completed');
                    }}
                    className="h-8 text-xs gap-1.5"
                  >
                    <Download className="w-3 h-3" />
                    Export CSV
                  </Button>
                </div>
              </div>

              {/* Summary Stats */}
              <div className="px-4 py-3 border-b bg-gradient-to-r from-slate-50 to-white">
                <div className="flex items-center gap-6 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Total Records:</span>
                    <span className="font-bold text-slate-900">{filteredHistory.length}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Total Days:</span>
                    <span className="font-bold text-slate-900">{filteredHistory.reduce((sum, l) => sum + Number(l.days), 0).toFixed(1)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Approved:</span>
                    <span className="font-bold text-emerald-600">{filteredHistory.filter(l => l.status === 'approved').length}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Settled:</span>
                    <span className="font-bold text-blue-600">{filteredHistory.filter(l => l.settlement_status === 'settled').length}</span>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[60vh]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Employee</TableHead>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Leave Type</TableHead>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Period</TableHead>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Days</TableHead>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Status</TableHead>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Return / Rejoin</TableHead>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Settlement</TableHead>
                      <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredHistory.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-12 text-slate-500">
                          No leave history records found matching your filters.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedHistory.map((leave) => {
                      const emp = employees.find(e => e.id === leave.employee_id);
                      const lt = leaveTypes.find(t => t.id === leave.leave_type_id);
                      return (
                        <TableRow key={leave.id} className="hover:bg-slate-50/50">
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-900 text-sm">{getEmpName(leave.employee_id)}</span>
                              <span className="text-[10px] text-slate-400 font-mono">{emp?.emp_code}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-1 items-start">
                              <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                                {lt?.name || 'Unknown'}
                              </Badge>
                              {leave.attachment_url && (
                                <a
                                  href={leave.attachment_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[10px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 hover:underline"
                                  title={leave.attachment_name || 'View Attachment'}
                                >
                                  <Paperclip className="w-2.5 h-2.5" />
                                  <span className="truncate max-w-[110px]">{leave.attachment_name || 'Attachment'}</span>
                                </a>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">
                            <div className="flex flex-col">
                              <span>{safeFormatDate(leave.start_date)} — {safeFormatDate(leave.end_date)}</span>
                              <span className="text-[10px] text-slate-400">{safeFormatDate(leave.created_at)}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-sm font-bold text-slate-700">{leave.days}</TableCell>
                          <TableCell>
                            <Badge className={`${statusColors[leave.status]} border-0 rounded-lg px-2 py-0.5 text-[10px] font-bold`}>
                              {leave.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {leave.return_date ? (
                              <Badge className="bg-blue-100 text-blue-700 border-0 rounded-lg px-2 py-0.5 text-[10px] font-bold">
                                {safeFormatDate(leave.return_date)}
                              </Badge>
                            ) : leave.status === 'approved' ? (
                              <Badge variant="outline" className="border-amber-300 text-amber-700 bg-amber-50/50 rounded-lg px-2 py-0.5 text-[10px] font-medium">
                                Pending Rejoin
                              </Badge>
                            ) : (
                              <span className="text-slate-400 text-xs">-</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {leave.settlement_status !== 'none' && (
                              <Badge className={`${settlementColors[leave.settlement_status]} border-0 rounded-lg px-2 py-0.5 text-[10px] font-bold`}>
                                {leave.settlement_status.replace('_', ' ')}
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              {leave.status === 'approved' && (
                                <>
                                  {leave.return_date ? (
                                    <>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                                        onClick={() => handleOpenRejoin(leave)}
                                        title="Edit Rejoin Date"
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                                        disabled={generatingPdfId === leave.id}
                                        onClick={() => handleDownloadRejoiningReport(leave)}
                                        title="Download Rejoining Report PDF"
                                      >
                                        {generatingPdfId === leave.id ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <FileDown className="w-3.5 h-3.5" />
                                        )}
                                      </Button>
                                    </>
                                  ) : (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 px-2 text-[11px] text-emerald-700 border-emerald-300 hover:bg-emerald-50 gap-1 font-medium"
                                      onClick={() => handleOpenRejoin(leave)}
                                      title="Record Employee Rejoin"
                                    >
                                      <UserCheck className="w-3 h-3" />
                                      Rejoin
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    }))}
                  </TableBody>
                </Table>
              </div>

              {/* History Pagination Controls (25 records per page) */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-6 py-3.5 border-t bg-slate-50/50">
                <p className="text-xs text-muted-foreground">
                  Showing <span className="font-semibold text-foreground">{filteredHistory.length === 0 ? 0 : (historyPage - 1) * PAGE_SIZE + 1}</span> to{' '}
                  <span className="font-semibold text-foreground">{Math.min(filteredHistory.length, historyPage * PAGE_SIZE)}</span> of{' '}
                  <span className="font-semibold text-foreground">{filteredHistory.length}</span> history records
                  <span className="text-[11px] text-muted-foreground ml-1.5">(25 per page)</span>
                </p>

                {totalHistoryPages > 1 && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg"
                      onClick={() => setHistoryPage(p => Math.max(1, p - 1))}
                      disabled={historyPage === 1}
                      title="Previous Page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>

                    {renderPaginationButtons(historyPage, totalHistoryPages, setHistoryPage)}

                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-lg"
                      onClick={() => setHistoryPage(p => Math.min(totalHistoryPages, p + 1))}
                      disabled={historyPage === totalHistoryPages}
                      title="Next Page"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="balances" className="mt-4">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <CardTitle>Leave Balances</CardTitle>
                  <p className="text-sm text-muted-foreground mt-1">
                    {selectedEmployeeId
                      ? `Viewing ${selectedYear} balances`
                      : 'Select an employee to view balances'
                    }
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Popover open={employeeSearchOpen} onOpenChange={setEmployeeSearchOpen}>
                    <PopoverTrigger className="w-full max-w-md">
                      <div
                        role="combobox"
                        aria-expanded={employeeSearchOpen}
                        className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background hover:bg-accent hover:text-accent-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Search className="h-4 w-4 shrink-0 opacity-50" />
                          {selectedEmployeeId ? (
                            <span className="truncate">
                              {employees.find(e => e.id === selectedEmployeeId)?.name_en || employees.find(e => e.id === selectedEmployeeId)?.emp_code}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Select employee...</span>
                          )}
                        </div>
                      </div>
                    </PopoverTrigger>
                    <PopoverContent className="w-full max-w-md p-0" align="start">
                      <Command>
                        <CommandInput
                          placeholder="Search employee by name or code..."
                          className="h-9"
                        />
                        <CommandList>
                          <CommandEmpty>No employee found.</CommandEmpty>
                          <CommandGroup>
                            {employees.map(emp => (
                              <CommandItem
                                key={emp.id}
                                value={`${emp.name_en} ${emp.emp_code}`}
                                onSelect={() => {
                                  setSelectedEmployeeId(emp.id);
                                  setSearch('');
                                  setEmployeeSearchOpen(false);
                                }}
                              >
                                <Check
                                  className={`mr-2 h-4 w-4 ${
                                    selectedEmployeeId === emp.id ? 'opacity-100' : 'opacity-0'
                                  }`}
                                />
                                <div className="flex flex-col">
                                  <span>{emp.name_en}</span>
                                  <span className="text-xs text-muted-foreground">{emp.emp_code}</span>
                                </div>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {selectedEmployeeId && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedEmployeeId(null)}
                    >
                      Clear
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="year-select" className="text-sm font-medium whitespace-nowrap">
                      Year:
                    </Label>
                    <Select
                      value={selectedYear.toString()}
                      onValueChange={(v) => v && setSelectedYear(parseInt(v))}
                    >
                      <SelectTrigger className="w-32" id="year-select">
                        <SelectValue placeholder="Year" />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 10 }, (_, i) => {
                          const year = new Date().getFullYear() - 5 + i;
                          return (
                            <SelectItem key={year} value={year.toString()}>
                              {year}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[60vh]">
                <Table>
                  <TableHeader className="bg-slate-50/50">
                  <TableRow>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Employee Details</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Leave Type</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Opening</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Earned</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Used</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Lapsed</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400">Total Balance</TableHead>
                    <TableHead className="font-black text-[10px] uppercase tracking-widest text-slate-400 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!selectedEmployeeId ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-16 text-slate-500">
                        <div className="flex flex-col items-center gap-3">
                          <Search className="w-12 h-12 text-slate-300" />
                          <p className="font-medium text-base">Select an Employee</p>
                          <p className="text-sm text-slate-400 max-w-md">
                            Choose an employee from the dropdown above to view their leave balances
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : filteredLoading && filteredBalances.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-12">
                        <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
                      </TableCell>
                    </TableRow>
                  ) : filteredBalances.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-16 text-slate-500">
                        <div className="flex flex-col items-center gap-3">
                          <CalendarDays className="w-12 h-12 text-slate-300" />
                          <p className="font-medium text-base">No balance records for this employee</p>
                          <p className="text-sm text-slate-400 max-w-md">
                            Click "Sync & Initialize Balances" to create records for this employee.
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredBalances.map((bal) => {
                      const emp = employees.find(e => e.id === bal.employee_id);
                      const carriedForward = bal.carried_forward || 0;
                      // Safely compute total balance with fallback
                      let totalBalance: number;
                      if (typeof bal.balance === 'number' && !isNaN(bal.balance)) {
                        totalBalance = bal.balance;
                      } else {
                        // Fallback: compute from components if balance is null/undefined
                        totalBalance = (bal.entitled || 0) + carriedForward - (bal.used || 0) - (bal.lapsed || 0);
                      }

                      const isAnnualLeave = getTypeName(bal.leave_type_id).toLowerCase().includes('annual');

                      return (
                        <TableRow key={bal.id} className="hover:bg-slate-50/50 transition-colors">
                          <TableCell className="py-3">
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-900 text-sm">{getEmpName(bal.employee_id)}</span>
                              <span className="text-[10px] text-slate-400 font-bold tracking-widest leading-none mt-1 uppercase">{emp?.category?.replace('_', ' ')}</span>
                            </div>
                          </TableCell>
                          <TableCell><Badge variant="outline" className="rounded-full px-3 py-0.5 text-[10px] font-bold">{getTypeName(bal.leave_type_id)}</Badge></TableCell>
                          <TableCell className={`font-mono text-sm font-bold ${carriedForward < 0 ? 'text-red-500' : 'text-slate-400'}`}>{carriedForward}</TableCell>
                          <TableCell className="font-mono text-sm font-bold">{bal.entitled}</TableCell>
                          <TableCell className="font-mono text-sm font-bold text-red-500">{bal.used}</TableCell>
                          <TableCell className="font-mono text-sm font-bold text-slate-700">
                            <div className="flex items-center gap-1.5">
                              <span>{bal.lapsed || 0}</span>
                              {bal.lapsed_reason && (
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-4 w-4 p-0 text-slate-400 hover:text-slate-600">
                                      <Info className="h-3 w-3" />
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-60 p-2 text-xs">
                                    <p className="font-semibold text-slate-700">Lapsed Reason:</p>
                                    <p className="text-slate-600 mt-0.5">{bal.lapsed_reason}</p>
                                  </PopoverContent>
                                </Popover>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <Badge className={`${totalBalance < 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'} border-0 rounded-lg px-2 py-1 font-mono text-sm font-black w-fit`}>
                                {typeof totalBalance === 'number' ? totalBalance.toFixed(1) : '0.0'}
                              </Badge>
                              {carriedForward > 0 && (
                                <span className="text-[8px] font-black text-emerald-600 uppercase tracking-tighter mt-1 leading-none italic">Includes Carry-Forward</span>
                              )}
                              {carriedForward < 0 && (
                                <span className="text-[8px] font-black text-red-600 uppercase tracking-tighter mt-1 leading-none italic">Includes Prior Deficit</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            {isAnnualLeave && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-amber-600 hover:text-amber-700 hover:bg-amber-50 gap-1.5"
                                onClick={() => {
                                  setLapsingBalance(bal);
                                  setLapseDays((bal.lapsed || 0).toString());
                                  setLapseReason(bal.lapsed_reason || '');
                                  setLapseDialogOpen(true);
                                }}
                              >
                                <CalendarX className="w-4 h-4" />
                                Lapse Leave
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="types" className="mt-4">
          <Card className="border-0 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[60vh]">
                <Table>
                <TableHeader>
                  <TableRow><TableHead>Name</TableHead><TableHead>Paid</TableHead><TableHead>Max Days</TableHead><TableHead>Carry Forward Max</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTypes.map((type) => (
                    <TableRow key={type.id}>
                      <TableCell className="font-medium">{type.name}</TableCell>
                      <TableCell><Badge variant={type.is_paid ? 'default' : 'secondary'}>{type.is_paid ? 'Paid' : 'Unpaid'}</Badge></TableCell>
                      <TableCell>{type.max_days}</TableCell>
                      <TableCell>{type.carry_forward_max}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {filteredTypes.length === 0 && !typesLoading && (
                <div className="flex flex-col items-center justify-center p-12 border-2 border-dashed rounded-xl bg-slate-50/50 my-6">
                  <CalendarDays className="w-12 h-12 text-slate-300 mb-4" />
                  <h3 className="text-lg font-bold text-slate-900 mb-2">No Leave Types Configured</h3>
                  <p className="text-slate-500 text-sm mb-6 text-center max-w-md">
                    This company doesn't have any leave types yet.
                    Initialize the standard Omani Labour Law leave types (Sick, Annual, Maternity, etc.) with one click.
                  </p>
                  <Button
                    onClick={() => seedLeaveTypes.mutate()}
                    disabled={seedLeaveTypes.isPending}
                    className="gap-2"
                  >
                    {seedLeaveTypes.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Initialize Omani Standard Leave Types
                  </Button>
                </div>
              )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Leave Request Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? 'Edit Leave' : 'New Leave Request'}</DialogTitle><DialogDescription>Submit a leave request for an employee.</DialogDescription></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <Label>Employee *</Label>
              <Popover open={dialogEmployeeSearchOpen} onOpenChange={setDialogEmployeeSearchOpen}>
                <PopoverTrigger className="w-full">
                  <div
                    role="combobox"
                    aria-expanded={dialogEmployeeSearchOpen}
                    className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background hover:bg-accent hover:text-accent-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Search className="h-4 w-4 shrink-0 opacity-50" />
                      {form.employee_id ? (
                        <span className="truncate">
                          {employees.find(e => (e.id || '').trim() === (form.employee_id || '').trim())?.name_en || form.employee_id}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Select employee...</span>
                      )}
                    </div>
                  </div>
                </PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search employee by name or code..." className="h-9" />
                    <CommandList>
                      <CommandEmpty>No employee found.</CommandEmpty>
                      <CommandGroup>
                        {employees
                          .filter(e => e.status === 'active')
                          .map(emp => (
                            <CommandItem
                              key={emp.id}
                              value={`${emp.name_en} ${emp.emp_code}`}
                              onSelect={() => {
                                setForm({ ...form, employee_id: emp.id });
                                setDialogEmployeeSearchOpen(false);
                              }}
                            >
                              <Check className={`mr-2 h-4 w-4 ${form.employee_id === emp.id ? 'opacity-100' : 'opacity-0'}`} />
                              <div className="flex flex-col">
                                <span>{emp.name_en}</span>
                                <span className="text-xs text-muted-foreground">{emp.emp_code}</span>
                              </div>
                            </CommandItem>
                          ))
                        }
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-1.5">
              <Label>Leave Type *</Label>
              <Select value={form.leave_type_id} onValueChange={(v: string | null) => { if (v) setForm({...form, leave_type_id: v}); }}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select type">
                    {filteredTypes.find(t => (t.id || '').trim() === (form.leave_type_id || '').trim())?.name || form.leave_type_id}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {filteredTypes
                    .filter(leaveType => {
                      const employee = employees.find(e => e.id === form.employee_id);
                      const eligibility = checkLeaveEligibility(employee, leaveType);
                      return eligibility.eligible;
                    })
                    .map(t => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))
                  }
                </SelectContent>
              </Select>
              {/* Show eligibility warning if selected type is not eligible */}
              {form.employee_id && form.leave_type_id && (() => {
                const employee = employees.find(e => e.id === form.employee_id);
                const selectedType = filteredTypes.find(t => t.id === form.leave_type_id);
                if (selectedType && employee) {
                  const eligibility = checkLeaveEligibility(employee, selectedType);
                  if (!eligibility.eligible && eligibility.reason) {
                    return (
                      <p className="text-xs text-red-500 mt-1">
                        {eligibility.reason}
                      </p>
                    );
                  }
                }
                return null;
              })()}
              {/* Show available balance for selected leave type */}
              {form.employee_id && form.leave_type_id && (() => {
                const selectedType = filteredTypes.find(t => t.id === form.leave_type_id);
                if (!selectedType) return null;

                // Use the currentBalance state (fetched fresh from server)
                const balanceRecord = currentBalance;

                if (balanceLoading) {
                  return (
                    <div className="mt-2 p-3 bg-slate-50 rounded-md border border-slate-200">
                      <div className="flex items-center justify-center py-2">
                        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                        <span className="ml-2 text-sm text-muted-foreground">Loading balance...</span>
                      </div>
                    </div>
                  );
                }

                if (balanceRecord) {
                  // Calculate available: if editing an approved leave, add back its days (since they're already deducted)
                  let available = balanceRecord.balance;
                  if (editing && editing.status === 'approved' && editing.employee_id === form.employee_id && editing.leave_type_id === form.leave_type_id) {
                    available += editing.days;
                  }

                  const isAnnual = selectedType.name.toLowerCase().includes('annual');
                  const overdraft = isAnnual ? 3 : 0;
                  const maxAllowed = available + overdraft;
                  const appliedDays = form.days || 0;
                  const exceeds = appliedDays > maxAllowed;
                  const withinOverdraft = isAnnual && appliedDays > available && appliedDays <= maxAllowed;

                  return (
                    <div className="mt-2 p-3 bg-slate-50 rounded-md border border-slate-200">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-600">Available Balance:</span>
                        <span className={`font-bold ${available <= 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {available.toFixed(1)} days
                        </span>
                      </div>
                      {isAnnual && (
                        <div className="flex items-center justify-between text-sm mt-1">
                          <span className="text-slate-600">Overdraft Allowed:</span>
                          <span className="font-bold text-amber-600">+{overdraft} days</span>
                        </div>
                      )}
                      {appliedDays > 0 && (
                        <div className="flex items-center justify-between text-sm mt-1">
                          <span className="text-slate-600">Applying:</span>
                          <span className={`font-medium ${exceeds ? 'text-red-600' : withinOverdraft ? 'text-amber-600' : 'text-blue-600'}`}>
                            {appliedDays.toFixed(1)} days
                          </span>
                        </div>
                      )}
                      {exceeds && (
                        <p className="text-xs text-red-500 mt-2">
                          {isAnnual
                            ? `Cannot request more than ${maxAllowed.toFixed(1)} days (balance ${available.toFixed(1)} + 3-day overdraft).`
                            : `Cannot request more than available balance (${available.toFixed(1)} days).`
                          }
                        </p>
                      )}
                      {withinOverdraft && (
                        <p className="text-xs text-amber-600 mt-2">
                          ⚠️ Using overdraft allowance (${(appliedDays - available).toFixed(1)} days above balance)
                        </p>
                      )}
                      {isAnnual && available < 7.5 && available > 0 && !exceeds && !withinOverdraft && (
                        <p className="text-xs text-amber-600 mt-2">
                          ⚠️ Low balance remaining
                        </p>
                      )}
                    </div>
                  );
                }

                // No balance record found
                return (
                  <div className="mt-2 p-3 bg-amber-50 rounded-md border border-amber-200">
                    <p className="text-xs text-amber-700">
                      No balance record found for this employee and leave type in {selectedYear}.
                      <button
                        type="button"
                        onClick={() => {
                          // Navigate to balances tab and sync
                          document.querySelector('[data-value="balances"]')?.dispatchEvent(new MouseEvent('click'));
                        }}
                        className="underline ml-1 hover:text-amber-800"
                      >
                        Click here to sync balances
                      </button>
                    </p>
                  </div>
                );
              })()}
            </div>
            <div className="flex items-center space-x-2 py-1">
              <Checkbox
                id="is-half-day"
                checked={isHalfDay}
                onCheckedChange={(checked) => {
                  const val = !!checked;
                  setIsHalfDay(val);
                  if (val) {
                    const nextForm = {
                      ...form,
                      days: 0.5,
                    };
                    if (form.start_date) {
                      nextForm.end_date = form.start_date;
                    }
                    setForm(nextForm);
                  } else {
                    if (form.start_date && form.end_date) {
                      const start = new Date(form.start_date);
                      const end = new Date(form.end_date);
                      if (end >= start) {
                        const calculatedDays = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                        setForm({ ...form, days: calculatedDays });
                      }
                    }
                  }
                }}
              />
              <Label htmlFor="is-half-day" className="text-sm font-medium cursor-pointer">
                Half-Day Leave
              </Label>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Start Date *</Label>
                <DatePickerInput
                  value={form.start_date}
                  onChange={e => {
                    const newStart = e.target.value;
                    if (isHalfDay) {
                      setForm({
                        ...form,
                        start_date: newStart,
                        end_date: newStart,
                        days: 0.5,
                      });
                    } else {
                      setForm({ ...form, start_date: newStart });
                      // Recalculate days if end_date exists
                      if (newStart && form.end_date) {
                        const start = new Date(newStart);
                        const end = new Date(form.end_date);
                        if (end >= start) {
                          const days = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                          setForm(prev => ({ ...prev, days }));
                        }
                      }
                    }
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label>End Date *</Label>
                <DatePickerInput
                  value={form.end_date}
                  disabled={isHalfDay}
                  onChange={e => {
                    const newValue = e.target.value;
                    setForm({ ...form, end_date: newValue });
                    // Calculate days when end date changes
                    if (form.start_date && newValue) {
                      const start = new Date(form.start_date);
                      const end = new Date(newValue);
                      if (end >= start) {
                        const days = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                        setForm(prev => ({ ...prev, days }));
                      }
                    }
                  }}
                />
              </div>
            </div>
            <div className="space-y-1.5"><Label>Notes</Label><Input value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} /></div>
            <FileUpload
              value={form.attachment_url}
              fileName={form.attachment_name}
              onChange={(url, name) => setForm(prev => ({ ...prev, attachment_url: url, attachment_name: name }))}
              onRemove={() => setForm(prev => ({ ...prev, attachment_url: '', attachment_name: '' }))}
              label="Supporting Document (Optional)"
              description="Attach medical certificate, travel ticket, or leave letter (PDF, PNG, JPG, DOC up to 10MB)"
              folder="leaves"
            />
          </div>
          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="w-full sm:w-auto" disabled={saveLeave.isPending}>Cancel</Button>
            <Button onClick={handleSave} className="w-full sm:w-auto" disabled={saveLeave.isPending}>
              {saveLeave.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              {editing ? 'Update' : 'Submit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Leave Type Dialog */}
      <Dialog open={typeDialogOpen} onOpenChange={setTypeDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Leave Type</DialogTitle><DialogDescription>Create a new leave type for the company.</DialogDescription></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1.5"><Label>Name *</Label><Input value={typeForm.name} onChange={e => setTypeForm({...typeForm, name: e.target.value})} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label>Max Days</Label><Input type="number" value={typeForm.max_days} onChange={e => setTypeForm({...typeForm, max_days: parseInt(e.target.value) || 0})} /></div>
              <div className="space-y-1.5"><Label>Carry Forward Max</Label><Input type="number" value={typeForm.carry_forward_max} onChange={e => setTypeForm({...typeForm, carry_forward_max: parseInt(e.target.value) || 0})} /></div>
            </div>
          </div>
          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setTypeDialogOpen(false)} className="w-full sm:w-auto">Cancel</Button>
            <Button onClick={handleSaveType} className="w-full sm:w-auto">Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Seed Confirmation Dialog */}
      <AlertDialog open={seedDialogOpen} onOpenChange={setSeedDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Initialize Omani Standard Leave Types?</AlertDialogTitle>
            <AlertDialogDescription>
              This will add the standard leave types (Annual, Sick, Maternity, etc.) based on the Omani Labour Law (RD 53/2023). 
              If these types already exist, they will be duplicated.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => seedLeaveTypes.mutate()}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Lapse Leave Dialog */}
      <Dialog open={lapseDialogOpen} onOpenChange={setLapseDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lapse Annual Leave</DialogTitle>
            <DialogDescription>
              Configure lapsed leave days for {lapsingBalance ? getEmpName(lapsingBalance.employee_id) : 'employee'}.
              Lapsed days will reduce the total available leave balance.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="lapse-days">Lapsed Days *</Label>
              <Input
                id="lapse-days"
                type="number"
                step="0.5"
                min="0"
                placeholder="0.0"
                value={lapseDays}
                onChange={(e) => setLapseDays(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Enter the number of annual leave days to lapse (e.g. 5 or 10.5).
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="lapse-reason">Reason for Lapsing</Label>
              <Textarea
                id="lapse-reason"
                placeholder="e.g. Unused carried forward leave expired after calendar year"
                value={lapseReason}
                onChange={(e) => setLapseReason(e.target.value)}
                rows={3}
              />
            </div>
          </div>

          <DialogFooter className="flex justify-between items-center w-full">
            {lapsingBalance && (Number(lapsingBalance.lapsed || 0) > 0 || lapsingBalance.lapsed_reason) ? (
              <Button
                variant="destructive"
                type="button"
                disabled={updateLapsedLeave.isPending}
                onClick={() => {
                  updateLapsedLeave.mutate({
                    balanceId: lapsingBalance.id,
                    lapsed: 0,
                    lapsedReason: ''
                  }, {
                    onSuccess: () => {
                      setLapseDialogOpen(false);
                      setLapsingBalance(null);
                    }
                  });
                }}
              >
                Delete Lapse
              </Button>
            ) : <div />}
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setLapseDialogOpen(false);
                  setLapsingBalance(null);
                }}
              >
                Cancel
              </Button>
              <Button
                className="bg-amber-600 hover:bg-amber-700"
                disabled={updateLapsedLeave.isPending}
                onClick={() => {
                  if (!lapsingBalance) return;
                  const days = parseFloat(lapseDays);
                  if (isNaN(days) || days < 0) {
                    toast.error('Please enter a valid number of days');
                    return;
                  }
                  updateLapsedLeave.mutate({
                    balanceId: lapsingBalance.id,
                    lapsed: days,
                    lapsedReason: lapseReason
                  }, {
                    onSuccess: () => {
                      setLapseDialogOpen(false);
                      setLapsingBalance(null);
                    }
                  });
                }}
              >
                {updateLapsedLeave.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                Save Changes
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Instance Rejoin Dialog */}
      <RejoinDialog
        isOpen={Boolean(rejoinLeave)}
        onClose={() => {
          setRejoinLeave(null);
          setRejoinEmployee(null);
        }}
        employee={rejoinEmployee}
        leave={rejoinLeave}
      />
    </div>
  );
}
