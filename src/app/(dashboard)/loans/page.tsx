'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  HandCoins, Plus, Loader2, AlertCircle, CheckCircle2, Clock, XCircle, Send,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription } from '@/components/ui/alert';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Loan {
  id: string;
  amount: number;
  issuedDate: string;
  dueDate: string;
  amountRepaid: number;
  status: string;
  member: { nameEnglish: string; memberId: string; id: string };
  fromHolder: { holderName: string };
}

interface LoanRequest {
  id: string;
  requestedAmount: number;
  purpose: string | null;
  status: string;
  rejectionReason: string | null;
  reviewedAt: string | null;
  loanId: string | null;
  createdAt: string;
  member: { id: string; memberId: string; nameEnglish: string; nameBangla: string };
}

interface EligibilityData {
  eligible: boolean;
  reason?: string;
  maxLoan?: number;
  membershipMonths?: number;
  totalContributed?: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatCurrency = (amount: number) => `৳${Number(amount).toLocaleString('en-IN')}`;

const getLoanStatusBadge = (status: string) => {
  const map: Record<string, { variant: 'default' | 'secondary' | 'destructive' | 'outline'; label: string }> = {
    ACTIVE:    { variant: 'default',     label: 'Active' },
    REPAID:    { variant: 'secondary',   label: 'Repaid' },
    OVERDUE:   { variant: 'destructive', label: 'Overdue' },
    CANCELLED: { variant: 'outline',     label: 'Cancelled' },
  };
  const cfg = map[status] ?? { variant: 'outline', label: status };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
};

const getRequestStatusBadge = (status: string) => {
  const map: Record<string, { cls: string; label: string; icon: React.ReactNode }> = {
    PENDING:   { cls: 'bg-yellow-100 text-yellow-800 border-yellow-200',  label: 'Pending',   icon: <Clock className="h-3 w-3" /> },
    APPROVED:  { cls: 'bg-green-100 text-green-800 border-green-200',     label: 'Approved',  icon: <CheckCircle2 className="h-3 w-3" /> },
    REJECTED:  { cls: 'bg-red-100 text-red-800 border-red-200',           label: 'Rejected',  icon: <XCircle className="h-3 w-3" /> },
    CANCELLED: { cls: 'bg-gray-100 text-gray-600 border-gray-200',        label: 'Cancelled', icon: <XCircle className="h-3 w-3" /> },
  };
  const cfg = map[status] ?? { cls: 'bg-gray-100 text-gray-600 border-gray-200', label: status, icon: null };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.cls}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function LoansPage() {
  const { data: session } = useSession();
  const { toast } = useToast();

  const [loans, setLoans] = useState<Loan[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [holders, setHolders] = useState<any[]>([]);
  const [loanRequests, setLoanRequests] = useState<LoanRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Admin — issue loan directly
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newLoan, setNewLoan] = useState({
    memberId: '', amount: '', fromHolderId: '', issuedDate: new Date().toISOString().split('T')[0],
  });
  const [eligibility, setEligibility] = useState<EligibilityData | null>(null);
  const [checkingEligibility, setCheckingEligibility] = useState(false);

  // Admin — repayment
  const [repaymentDialogOpen, setRepaymentDialogOpen] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);
  const [repayment, setRepayment] = useState({
    amount: '', toHolderId: '', repaymentDate: new Date().toISOString().split('T')[0],
  });

  // Admin — approve/reject request
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<LoanRequest | null>(null);
  const [approveForm, setApproveForm] = useState({
    fromHolderId: '', issuedDate: new Date().toISOString().split('T')[0],
  });
  const [rejectReason, setRejectReason] = useState('');

  // Member — request loan
  const [requestDialogOpen, setRequestDialogOpen] = useState(false);
  const [myEligibility, setMyEligibility] = useState<EligibilityData | null>(null);
  const [checkingMyEligibility, setCheckingMyEligibility] = useState(false);
  const [loanRequestForm, setLoanRequestForm] = useState({ amount: '', purpose: '' });

  const [submitting, setSubmitting] = useState(false);

  const role = session?.user?.role;
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const isFinanceAdmin = role === 'FINANCE_ADMIN';
  const isMember = role === 'MEMBER';
  const canManage = isAdmin || isFinanceAdmin;

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    try {
      const requests: Promise<Response>[] = [
        fetch('/api/loans'),
        fetch('/api/loans/requests'),
      ];
      if (canManage) {
        requests.push(fetch('/api/members'), fetch('/api/holders'));
      }

      const responses = await Promise.all(requests);
      const [loansData, requestsData, membersData, holdersData] = await Promise.all(
        responses.map((r) => r.json())
      );

      if (loansData?.success) setLoans(loansData.data);
      if (requestsData?.success) setLoanRequests(requestsData.data);
      if (membersData?.success) setMembers(membersData.data);
      if (holdersData?.success) setHolders(holdersData.data);
    } catch {
      console.error('Failed to fetch loans data');
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Eligibility checks ─────────────────────────────────────────────────────

  const checkEligibility = async (memberId: string) => {
    if (!memberId) return;
    setCheckingEligibility(true);
    setEligibility(null);
    try {
      const res = await fetch(`/api/loans/eligibility/${memberId}`);
      const data = await res.json();
      setEligibility(data.success ? data.data : { eligible: false, reason: data.error });
    } catch { /* ignore */ } finally { setCheckingEligibility(false); }
  };

  const checkMyEligibility = async () => {
    if (!session?.user?.id) return;
    setCheckingMyEligibility(true);
    setMyEligibility(null);
    try {
      const res = await fetch(`/api/loans/eligibility/${session.user.id}`);
      const data = await res.json();
      setMyEligibility(data.success ? data.data : { eligible: false, reason: data.error });
    } catch { /* ignore */ } finally { setCheckingMyEligibility(false); }
  };

  // Open member request dialog and auto-check eligibility
  const openRequestDialog = () => {
    setLoanRequestForm({ amount: '', purpose: '' });
    setMyEligibility(null);
    setRequestDialogOpen(true);
    checkMyEligibility();
  };

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleCreateLoan = async () => {
    if (!newLoan.memberId || !newLoan.amount || !newLoan.fromHolderId) {
      toast({ title: 'Fill all required fields', variant: 'destructive' }); return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newLoan, amount: parseFloat(newLoan.amount) }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Loan issued successfully' });
        setAddDialogOpen(false);
        setNewLoan({ memberId: '', amount: '', fromHolderId: '', issuedDate: new Date().toISOString().split('T')[0] });
        setEligibility(null);
        fetchData();
      } else {
        toast({ title: data.error || 'Failed to issue loan', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to issue loan', variant: 'destructive' }); }
    finally { setSubmitting(false); }
  };

  const handleRepayment = async () => {
    if (!repayment.amount || !repayment.toHolderId || !selectedLoan) {
      toast({ title: 'Fill all required fields', variant: 'destructive' }); return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/loans/${selectedLoan.id}/repayments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: parseFloat(repayment.amount),
          toHolderId: repayment.toHolderId,
          repaymentDate: repayment.repaymentDate,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Repayment recorded successfully' });
        setRepaymentDialogOpen(false);
        setRepayment({ amount: '', toHolderId: '', repaymentDate: new Date().toISOString().split('T')[0] });
        setSelectedLoan(null);
        fetchData();
      } else {
        toast({ title: data.error || 'Failed to record repayment', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to record repayment', variant: 'destructive' }); }
    finally { setSubmitting(false); }
  };

  const handleSubmitLoanRequest = async () => {
    if (!loanRequestForm.amount || !loanRequestForm.purpose.trim()) {
      toast({ title: 'Please fill in all fields', variant: 'destructive' }); return;
    }
    const amount = parseFloat(loanRequestForm.amount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: 'Enter a valid amount', variant: 'destructive' }); return;
    }
    if (myEligibility?.maxLoan && amount > myEligibility.maxLoan) {
      toast({ title: `Amount exceeds your maximum eligible loan of ${formatCurrency(myEligibility.maxLoan)}`, variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/loans/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestedAmount: amount, purpose: loanRequestForm.purpose }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Loan request submitted successfully', description: 'An admin will review your request.' });
        setRequestDialogOpen(false);
        setLoanRequestForm({ amount: '', purpose: '' });
        fetchData();
      } else {
        toast({ title: data.error || 'Failed to submit request', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to submit request', variant: 'destructive' }); }
    finally { setSubmitting(false); }
  };

  const handleCancelRequest = async (requestId: string) => {
    try {
      const res = await fetch(`/api/loans/requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel' }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Loan request cancelled' });
        fetchData();
      } else {
        toast({ title: data.error || 'Failed to cancel request', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to cancel request', variant: 'destructive' }); }
  };

  const handleApproveRequest = async () => {
    if (!selectedRequest || !approveForm.fromHolderId) {
      toast({ title: 'Select a holder to disburse from', variant: 'destructive' }); return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/loans/requests/${selectedRequest.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'approve',
          fromHolderId: approveForm.fromHolderId,
          issuedDate: approveForm.issuedDate,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Loan request approved and loan issued' });
        setApproveDialogOpen(false);
        setSelectedRequest(null);
        setApproveForm({ fromHolderId: '', issuedDate: new Date().toISOString().split('T')[0] });
        fetchData();
      } else {
        toast({ title: data.error || 'Failed to approve request', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to approve request', variant: 'destructive' }); }
    finally { setSubmitting(false); }
  };

  const handleRejectRequest = async () => {
    if (!selectedRequest || !rejectReason.trim()) {
      toast({ title: 'Provide a rejection reason', variant: 'destructive' }); return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/loans/requests/${selectedRequest.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reject', rejectionReason: rejectReason }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Loan request rejected' });
        setRejectDialogOpen(false);
        setSelectedRequest(null);
        setRejectReason('');
        fetchData();
      } else {
        toast({ title: data.error || 'Failed to reject request', variant: 'destructive' });
      }
    } catch { toast({ title: 'Failed to reject request', variant: 'destructive' }); }
    finally { setSubmitting(false); }
  };

  // ── Derived ────────────────────────────────────────────────────────────────

  const activeLoans = loans.filter((l) => l.status === 'ACTIVE' || l.status === 'OVERDUE');
  const totalOutstanding = activeLoans.reduce((sum, l) => sum + (Number(l.amount) - Number(l.amountRepaid)), 0);
  const pendingRequests = loanRequests.filter((r) => r.status === 'PENDING');

  // For members — show only their own loans
  const myLoans = isMember
    ? loans.filter((l) => l.member.id === session?.user?.id)
    : loans;

  const hasPendingRequest = isMember && loanRequests.some((r) => r.status === 'PENDING');

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Loans</h1>
          <p className="text-muted-foreground">Interest-free loans for members (max 3 month repayment)</p>
        </div>

        <div className="flex gap-2">
          {/* Admin: Issue Loan Directly */}
          {isAdmin && (
            <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2"><Plus className="h-4 w-4" />Issue Loan</Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Issue Loan</DialogTitle>
                  <DialogDescription>Interest-free. Must be repaid within 3 months.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div className="space-y-2">
                    <Label>Member *</Label>
                    <Select value={newLoan.memberId} onValueChange={(v) => {
                      setNewLoan({ ...newLoan, memberId: v });
                      checkEligibility(v);
                    }}>
                      <SelectTrigger><SelectValue placeholder="Select member" /></SelectTrigger>
                      <SelectContent>
                        {members.map((m) => (
                          <SelectItem key={m.id} value={m.id}>{m.nameEnglish} ({m.memberId})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {checkingEligibility && (
                    <p className="text-sm text-muted-foreground flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />Checking eligibility…
                    </p>
                  )}
                  {eligibility && (
                    <Alert variant={eligibility.eligible ? 'default' : 'destructive'}>
                      {eligibility.eligible ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                      <AlertDescription>
                        {eligibility.eligible
                          ? `Eligible. Max loan: ${formatCurrency(eligibility.maxLoan!)}`
                          : eligibility.reason}
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="space-y-2">
                    <Label>Amount *</Label>
                    <Input
                      type="number"
                      placeholder="Enter amount"
                      value={newLoan.amount}
                      onChange={(e) => setNewLoan({ ...newLoan, amount: e.target.value })}
                    />
                    {eligibility?.maxLoan && (
                      <p className="text-xs text-muted-foreground">Max: {formatCurrency(eligibility.maxLoan)}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>From Holder *</Label>
                    <Select value={newLoan.fromHolderId} onValueChange={(v) => setNewLoan({ ...newLoan, fromHolderId: v })}>
                      <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                      <SelectContent>
                        {holders.map((h) => (
                          <SelectItem key={h.id} value={h.id}>{h.holderName} ({formatCurrency(h.balance)})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Issue Date</Label>
                    <Input
                      type="date"
                      value={newLoan.issuedDate}
                      onChange={(e) => setNewLoan({ ...newLoan, issuedDate: e.target.value })}
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setAddDialogOpen(false)}>Cancel</Button>
                    <Button
                      onClick={handleCreateLoan}
                      disabled={submitting || (eligibility != null && !eligibility.eligible)}
                    >
                      {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Issue Loan
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          )}

          {/* Member: Request Loan */}
          {isMember && (
            <Button
              className="gap-2"
              onClick={openRequestDialog}
              disabled={hasPendingRequest}
              variant={hasPendingRequest ? 'outline' : 'default'}
            >
              <Send className="h-4 w-4" />
              {hasPendingRequest ? 'Request Pending…' : 'Request Loan'}
            </Button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Loans</CardTitle>
            <HandCoins className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{activeLoans.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Outstanding</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">{formatCurrency(totalOutstanding)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {canManage ? 'Pending Requests' : 'Total Issued'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <div className="flex items-center gap-2">
                <div className="text-2xl font-bold">{pendingRequests.length}</div>
                {pendingRequests.length > 0 && (
                  <Badge variant="destructive" className="text-xs">{pendingRequests.length} new</Badge>
                )}
              </div>
            ) : (
              <div className="text-2xl font-bold">
                {formatCurrency(loans.reduce((sum, l) => sum + Number(l.amount), 0))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Admin: Pending Requests Banner */}
      {canManage && pendingRequests.length > 0 && (
        <Alert>
          <Clock className="h-4 w-4" />
          <AlertDescription>
            <strong>{pendingRequests.length} loan request{pendingRequests.length > 1 ? 's' : ''}</strong> awaiting your review. See the &quot;Requests&quot; tab below.
          </AlertDescription>
        </Alert>
      )}

      {/* Member: own pending request notice */}
      {isMember && hasPendingRequest && (
        <Alert>
          <Clock className="h-4 w-4" />
          <AlertDescription>
            You have a pending loan request awaiting admin review. You will be notified once it is processed.
          </AlertDescription>
        </Alert>
      )}

      {/* Tabs */}
      <Tabs defaultValue={canManage && pendingRequests.length > 0 ? 'requests' : 'loans'}>
        <TabsList>
          <TabsTrigger value="loans">
            {isMember ? 'My Loans' : 'All Loans'}
          </TabsTrigger>
          {(canManage || isMember) && (
            <TabsTrigger value="requests" className="relative">
              {canManage ? 'Loan Requests' : 'My Requests'}
              {canManage && pendingRequests.length > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center h-4 w-4 rounded-full bg-red-500 text-white text-[10px] font-bold">
                  {pendingRequests.length}
                </span>
              )}
            </TabsTrigger>
          )}
        </TabsList>

        {/* ── Loans Tab ── */}
        <TabsContent value="loans">
          <Card>
            <CardHeader>
              <CardTitle>{isMember ? 'My Loans' : 'All Loans'}</CardTitle>
              <CardDescription>Interest-free member loans — 3 month repayment window</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      {!isMember && <TableHead>Member</TableHead>}
                      <TableHead>Amount</TableHead>
                      <TableHead>Repaid</TableHead>
                      <TableHead>Outstanding</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Due</TableHead>
                      {!isMember && <TableHead>Holder</TableHead>}
                      <TableHead>Status</TableHead>
                      {isAdmin && <TableHead className="text-right">Action</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {myLoans.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={isAdmin ? 9 : isMember ? 5 : 8} className="text-center text-muted-foreground py-8">
                          {isMember ? 'You have no loans yet.' : 'No loans yet.'}
                        </TableCell>
                      </TableRow>
                    ) : myLoans.map((loan) => (
                      <TableRow key={loan.id}>
                        {!isMember && (
                          <TableCell>
                            <div>
                              <p className="font-medium">{loan.member.nameEnglish}</p>
                              <p className="text-sm text-muted-foreground">{loan.member.memberId}</p>
                            </div>
                          </TableCell>
                        )}
                        <TableCell className="font-medium">{formatCurrency(loan.amount)}</TableCell>
                        <TableCell className="text-green-600">{formatCurrency(loan.amountRepaid)}</TableCell>
                        <TableCell className="text-orange-600">
                          {formatCurrency(Number(loan.amount) - Number(loan.amountRepaid))}
                        </TableCell>
                        <TableCell>{new Date(loan.issuedDate).toLocaleDateString()}</TableCell>
                        <TableCell>{new Date(loan.dueDate).toLocaleDateString()}</TableCell>
                        {!isMember && <TableCell>{loan.fromHolder.holderName}</TableCell>}
                        <TableCell>{getLoanStatusBadge(loan.status)}</TableCell>
                        {isAdmin && (
                          <TableCell className="text-right">
                            {(loan.status === 'ACTIVE' || loan.status === 'OVERDUE') && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedLoan(loan);
                                  setRepaymentDialogOpen(true);
                                }}
                              >
                                Record Repayment
                              </Button>
                            )}
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Requests Tab ── */}
        {(canManage || isMember) && (
          <TabsContent value="requests">
            <Card>
              <CardHeader>
                <CardTitle>{canManage ? 'Loan Requests' : 'My Loan Requests'}</CardTitle>
                <CardDescription>
                  {canManage
                    ? 'Review and act on member loan requests'
                    : 'Track the status of your loan requests'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : loanRequests.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <HandCoins className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">
                      {isMember ? 'You have not submitted any loan requests yet.' : 'No loan requests yet.'}
                    </p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {canManage && <TableHead>Member</TableHead>}
                        <TableHead>Requested</TableHead>
                        <TableHead>Purpose</TableHead>
                        <TableHead>Submitted</TableHead>
                        <TableHead>Status</TableHead>
                        {canManage && <TableHead className="text-right">Actions</TableHead>}
                        {isMember && <TableHead className="text-right">Action</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loanRequests.map((req) => (
                        <TableRow key={req.id}>
                          {canManage && (
                            <TableCell>
                              <div>
                                <p className="font-medium">{req.member.nameEnglish}</p>
                                <p className="text-sm text-muted-foreground">{req.member.memberId}</p>
                              </div>
                            </TableCell>
                          )}
                          <TableCell className="font-medium text-blue-700">
                            {formatCurrency(req.requestedAmount)}
                          </TableCell>
                          <TableCell className="max-w-[200px]">
                            <p className="truncate text-sm" title={req.purpose ?? ''}>
                              {req.purpose || <span className="text-muted-foreground italic">No purpose stated</span>}
                            </p>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {new Date(req.createdAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              {getRequestStatusBadge(req.status)}
                              {req.status === 'REJECTED' && req.rejectionReason && (
                                <p className="text-xs text-red-600 max-w-[150px] truncate" title={req.rejectionReason}>
                                  {req.rejectionReason}
                                </p>
                              )}
                            </div>
                          </TableCell>
                          {/* Admin actions */}
                          {canManage && (
                            <TableCell className="text-right">
                              {req.status === 'PENDING' && isAdmin && (
                                <div className="flex justify-end gap-2">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-green-600 border-green-300 hover:bg-green-50"
                                    onClick={() => {
                                      setSelectedRequest(req);
                                      setApproveForm({ fromHolderId: '', issuedDate: new Date().toISOString().split('T')[0] });
                                      setApproveDialogOpen(true);
                                    }}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-red-600 border-red-300 hover:bg-red-50"
                                    onClick={() => {
                                      setSelectedRequest(req);
                                      setRejectReason('');
                                      setRejectDialogOpen(true);
                                    }}
                                  >
                                    <XCircle className="h-3.5 w-3.5 mr-1" />Reject
                                  </Button>
                                </div>
                              )}
                              {req.status !== 'PENDING' && (
                                <span className="text-xs text-muted-foreground">
                                  {req.reviewedAt ? new Date(req.reviewedAt).toLocaleDateString() : '—'}
                                </span>
                              )}
                            </TableCell>
                          )}
                          {/* Member: cancel pending */}
                          {isMember && (
                            <TableCell className="text-right">
                              {req.status === 'PENDING' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-muted-foreground hover:text-red-600"
                                  onClick={() => handleCancelRequest(req.id)}
                                >
                                  Cancel
                                </Button>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* ── Member: Request Loan Dialog ── */}
      <Dialog open={requestDialogOpen} onOpenChange={setRequestDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Request a Loan</DialogTitle>
            <DialogDescription>
              Submit a loan request. An admin will review and issue it if approved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Eligibility check */}
            {checkingMyEligibility ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />Checking your eligibility…
              </div>
            ) : myEligibility ? (
              <Alert variant={myEligibility.eligible ? 'default' : 'destructive'}>
                {myEligibility.eligible
                  ? <CheckCircle2 className="h-4 w-4" />
                  : <AlertCircle className="h-4 w-4" />}
                <AlertDescription>
                  {myEligibility.eligible ? (
                    <div className="space-y-1">
                      <p className="font-medium">You are eligible for a loan!</p>
                      <p className="text-sm">
                        Maximum amount: <span className="font-semibold">{formatCurrency(myEligibility.maxLoan!)}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Based on 80% of your total contributions of {formatCurrency(myEligibility.totalContributed!)}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="font-medium">Not eligible</p>
                      <p className="text-sm mt-0.5">{myEligibility.reason}</p>
                    </div>
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            {/* Form — only show if eligible */}
            {myEligibility?.eligible && (
              <>
                <div className="space-y-2">
                  <Label>Requested Amount *</Label>
                  <Input
                    type="number"
                    placeholder="Enter amount"
                    value={loanRequestForm.amount}
                    onChange={(e) => setLoanRequestForm({ ...loanRequestForm, amount: e.target.value })}
                    max={myEligibility.maxLoan}
                  />
                  <p className="text-xs text-muted-foreground">
                    Maximum: {formatCurrency(myEligibility.maxLoan!)}
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Purpose / Reason *</Label>
                  <Textarea
                    placeholder="Briefly explain why you need this loan…"
                    value={loanRequestForm.purpose}
                    onChange={(e) => setLoanRequestForm({ ...loanRequestForm, purpose: e.target.value })}
                    rows={3}
                    maxLength={500}
                  />
                  <p className="text-xs text-muted-foreground text-right">
                    {loanRequestForm.purpose.length}/500
                  </p>
                </div>

                <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  <p>• Loans are interest-free and must be repaid within <strong>3 months</strong>.</p>
                  <p>• Once submitted, your request will be reviewed by an admin.</p>
                  <p>• You may only have one active or pending loan at a time.</p>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setRequestDialogOpen(false)}>Cancel</Button>
                  <Button onClick={handleSubmitLoanRequest} disabled={submitting}>
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Submit Request
                  </Button>
                </div>
              </>
            )}

            {/* If not eligible, just close */}
            {myEligibility && !myEligibility.eligible && (
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setRequestDialogOpen(false)}>Close</Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Admin: Approve Request Dialog ── */}
      <Dialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Approve Loan Request</DialogTitle>
            <DialogDescription>
              {selectedRequest && (
                <>Approving <strong>{formatCurrency(selectedRequest.requestedAmount)}</strong> for{' '}
                <strong>{selectedRequest.member.nameEnglish}</strong></>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {selectedRequest?.purpose && (
              <div className="rounded-md bg-muted/50 px-3 py-2 text-sm">
                <p className="text-xs font-medium text-muted-foreground mb-1">Member&apos;s reason:</p>
                <p>{selectedRequest.purpose}</p>
              </div>
            )}

            <div className="space-y-2">
              <Label>Disburse from Holder *</Label>
              <Select
                value={approveForm.fromHolderId}
                onValueChange={(v) => setApproveForm({ ...approveForm, fromHolderId: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                <SelectContent>
                  {holders.map((h) => (
                    <SelectItem key={h.id} value={h.id}>
                      {h.holderName} ({formatCurrency(h.balance)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Issue Date</Label>
              <Input
                type="date"
                value={approveForm.issuedDate}
                onChange={(e) => setApproveForm({ ...approveForm, issuedDate: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setApproveDialogOpen(false)}>Cancel</Button>
              <Button
                onClick={handleApproveRequest}
                disabled={submitting || !approveForm.fromHolderId}
                className="bg-green-600 hover:bg-green-700"
              >
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Approve & Issue Loan
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Admin: Reject Request Dialog ── */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reject Loan Request</DialogTitle>
            <DialogDescription>
              {selectedRequest && (
                <>Rejecting request from <strong>{selectedRequest.member.nameEnglish}</strong> for{' '}
                <strong>{formatCurrency(selectedRequest.requestedAmount)}</strong></>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Rejection Reason *</Label>
              <Textarea
                placeholder="Explain why this request is being rejected…"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRejectDialogOpen(false)}>Cancel</Button>
              <Button
                variant="destructive"
                onClick={handleRejectRequest}
                disabled={submitting || !rejectReason.trim()}
              >
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Reject Request
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Admin: Record Repayment Dialog ── */}
      <Dialog open={repaymentDialogOpen} onOpenChange={setRepaymentDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Repayment</DialogTitle>
            <DialogDescription>
              {selectedLoan && (
                <>Loan of {formatCurrency(selectedLoan.amount)} to {selectedLoan.member.nameEnglish}.{' '}
                Remaining: {formatCurrency(Number(selectedLoan.amount) - Number(selectedLoan.amountRepaid))}</>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Amount *</Label>
              <Input
                type="number"
                placeholder="Repayment amount"
                value={repayment.amount}
                onChange={(e) => setRepayment({ ...repayment, amount: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Received at Holder *</Label>
              <Select
                value={repayment.toHolderId}
                onValueChange={(v) => setRepayment({ ...repayment, toHolderId: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                <SelectContent>
                  {holders.map((h) => (
                    <SelectItem key={h.id} value={h.id}>{h.holderName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Date</Label>
              <Input
                type="date"
                value={repayment.repaymentDate}
                onChange={(e) => setRepayment({ ...repayment, repaymentDate: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRepaymentDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleRepayment} disabled={submitting}>
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Record
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
