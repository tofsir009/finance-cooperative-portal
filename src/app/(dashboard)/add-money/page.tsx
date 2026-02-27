'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { CreditCard, Plus, Check, Loader2, Calendar } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface Member {
  id: string;
  memberId: string;
  nameEnglish: string;
  nameBangla: string;
  sharesCount: number;
  lastPaidMonth: string | null;
  status: string;
}

interface Holder {
  id: string;
  holderCode: string;
  holderName: string;
  balance: number;
}

interface PaymentEntry {
  memberId: string;
  amount: string;
  holderId: string;
  date: string;
  reference: string;
  otherEntityId?: string;
}

interface OtherEntity {
  id: string;
  name: string;
  balance: number;
}

interface PaymentRequest {
  id: string;
  amount: number;
  paymentDate: string;
  referenceNumber: string | null;
  requestType: string;
  description: string | null;
  member: {
    nameEnglish: string;
  };
  holder: {
    holderName: string;
  };
  createdAt: string;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('bn-BD', {
    style: 'currency',
    currency: 'BDT',
    minimumFractionDigits: 0,
  }).format(amount);
};

export default function AddMoneyPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [paymentEntries, setPaymentEntries] = useState<PaymentEntry[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [confirmationData, setConfirmationData] = useState<any>(null);
  const [sortFilter, setSortFilter] = useState('id_asc');

  const [otherEntities, setOtherEntities] = useState<OtherEntity[]>([]);

  // Extra payment state
  const [extraPayment, setExtraPayment] = useState({
    memberId: '',
    amount: '',
    holderId: '',
    date: new Date().toISOString().split('T')[0],
    description: '',
    reference: '',
    otherEntityId: '',
  });

  const today = new Date().toISOString().split('T')[0];
  const isAdmin =
    (session?.user as any)?.role === 'SUPER_ADMIN' ||
    (session?.user as any)?.role === 'ADMIN' ||
    (session?.user as any)?.role === 'FINANCE_ADMIN';

  const isMember = (session?.user as any)?.role === 'MEMBER';

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const promises = [
        fetch('/api/members'),
        fetch('/api/holders'),
        fetch('/api/holders/others/entities'),
      ];
      if (isAdmin) {
        promises.push(fetch('/api/payments/requests'));
      }

      const results = await Promise.all(promises);
      const membersData = await results[0].json();
      const holdersData = await results[1].json();
      const othersData = await results[2].json();

      let requestsData: any = null;
      if (isAdmin) {
        requestsData = await results[3].json();
      }

      if (membersData.success) {
        setMembers(membersData.data);
        // Initialize payment entries for each member
        setPaymentEntries(
          membersData.data.map((m: Member) => ({
            memberId: m.id,
            amount: '',
            holderId: holdersData.data[0]?.id || '',
            otherEntityId: '',
            date: today,
            reference: '',
          }))
        );
      }

      if (holdersData.success) {
        setHolders(holdersData.data);
      }

      if (othersData.success) {
        setOtherEntities(othersData.data);
      }

      if (isAdmin && requestsData?.success) {
        setPaymentRequests(requestsData.data);
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const updatePaymentEntry = (memberId: string, field: string, value: string) => {
    setPaymentEntries((prev) =>
      prev.map((entry) =>
        entry.memberId === memberId ? { ...entry, [field]: value } : entry
      )
    );
  };

  const getFilledEntries = () => {
    return paymentEntries.filter((entry) => entry.amount && parseFloat(entry.amount) > 0);
  };

  const handleSubmitContributions = async () => {
    const filledEntries = getFilledEntries();
    if (filledEntries.length === 0) {
      toast({
        title: 'No payments to submit',
        description: 'Please enter at least one payment amount',
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/payments/contributions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payments: filledEntries }),
      });

      const data = await res.json();

      if (data.success) {
        setConfirmationData(data.data);
        setConfirmationOpen(true);
        // Reset form
        setPaymentEntries(
          members.map((m) => ({
            memberId: m.id,
            amount: '',
            holderId: holders[0]?.id || '',
            entityName: '',
            date: today,
            reference: '',
          }))
        );
      } else {
        toast({
          title: 'Error',
          description: data.error || 'Failed to process payments',
          variant: 'destructive',
        });
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to process payments',
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitExtraPayment = async () => {
    if (!extraPayment.amount || !extraPayment.holderId || !extraPayment.description) {
      toast({
        title: 'Missing fields',
        description: 'Please fill all required fields',
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = { ...extraPayment };
      if (payload.memberId === 'GENERAL') {
        payload.memberId = '';
      }

      const endpoint = isAdmin ? '/api/payments/extra' : '/api/payments/requests';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (data.success) {
        toast({
          title: 'Success',
          description: 'Extra payment recorded successfully',
        });
        setExtraPayment({
          memberId: '',
          amount: '',
          holderId: '',
          date: today,
          description: '',
          reference: '',
          otherEntityId: '',
        });
      } else {
        toast({
          title: 'Error',
          description: data.error || 'Failed to record extra payment',
          variant: 'destructive',
        });
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to record extra payment',
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveRequest = async (id: string) => {
    try {
      const res = await fetch(`/api/payments/requests/${id}/approve`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Success', description: 'Request approved successfully.' });
        fetchData(); // Refresh list and balances
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to approve', variant: 'destructive' });
      }
    } catch (e) {
      toast({ title: 'Error', description: 'Failed to approve request', variant: 'destructive' });
    }
  };

  const handleRejectRequest = async (id: string) => {
    if (!confirm("Are you sure you want to reject this request?")) return;
    try {
      const res = await fetch(`/api/payments/requests/${id}/reject`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Success', description: 'Request rejected.' });
        fetchData();
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to reject', variant: 'destructive' });
      }
    } catch (e) {
      toast({ title: 'Error', description: 'Failed to reject request', variant: 'destructive' });
    }
  };

  if (!session) return null;

  if (isMember) {
    return (
      <div className="flex-1 space-y-4">
        <div className="flex items-center justify-between space-y-2">
          <h2 className="text-3xl font-bold tracking-tight">Request Add Money</h2>
        </div>
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Submit Payment Request</CardTitle>
            <CardDescription>
              Submit a payment request. A Finance Admin must approve it before it reflects in your account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>Payment Type *</Label>
              <Select
                value={extraPayment.memberId}
                onValueChange={(v) => setExtraPayment((prev) => ({ ...prev, memberId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={(session?.user as any)?.id}>Monthly Contribution</SelectItem>
                  <SelectItem value="GENERAL">Extra Payment (Organization)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Amount *</Label>
              <Input
                type="number"
                placeholder="Enter amount"
                value={extraPayment.amount}
                onChange={(e) => setExtraPayment((prev) => ({ ...prev, amount: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Paid To Holder *</Label>
              <Select
                value={extraPayment.holderId}
                onValueChange={(v) => setExtraPayment((prev) => ({ ...prev, holderId: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select holder" />
                </SelectTrigger>
                <SelectContent>
                  {holders.map((h) => (
                    <SelectItem key={h.id} value={h.id}>
                      {h.holderName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {holders.find(h => h.id === extraPayment.holderId)?.holderName === 'Others' && (
                <Select
                  value={extraPayment.otherEntityId}
                  onValueChange={(v) => setExtraPayment((prev) => ({ ...prev, otherEntityId: v }))}
                >
                  <SelectTrigger className="mt-2 text-xs">
                    <SelectValue placeholder="Select Entity" />
                  </SelectTrigger>
                  <SelectContent>
                    {otherEntities.length > 0 ? (
                      otherEntities.map((e) => (
                        <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                      ))
                    ) : (
                      <SelectItem value="none" disabled>No entities found</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-2">
              <Label>Payment Date *</Label>
              <Input
                type="date"
                value={extraPayment.date}
                max={today}
                onChange={(e) => setExtraPayment((prev) => ({ ...prev, date: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Reference Number</Label>
              <Input
                placeholder="Transaction ID / Receipt Number"
                value={extraPayment.reference}
                onChange={(e) => setExtraPayment((prev) => ({ ...prev, reference: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input
                placeholder="Brief description"
                value={extraPayment.description}
                onChange={(e) => setExtraPayment((prev) => ({ ...prev, description: e.target.value }))}
              />
            </div>
            <Button
              onClick={handleSubmitExtraPayment}
              disabled={submitting || !extraPayment.amount || !extraPayment.holderId || !extraPayment.memberId}
              className="w-full"
            >
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Submit Request
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Add Money</h1>
          <p className="text-muted-foreground">
            Record member contributions and extra payments
          </p>
        </div>
      </div>

      <Tabs defaultValue="contributions">
        <TabsList className="grid w-full grid-cols-3 lg:w-auto">
          <TabsTrigger value="contributions">Monthly Contributions</TabsTrigger>
          <TabsTrigger value="extra">Extra Payment</TabsTrigger>
          <TabsTrigger value="requests">Pending Requests</TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Pending Payment Requests</CardTitle>
              <CardDescription>
                Review and approve/reject money added by members.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {paymentRequests.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">No pending requests</div>
              ) : (
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Member</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Holder</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Details</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paymentRequests.map((req) => (
                        <TableRow key={req.id}>
                          <TableCell>{new Date(req.paymentDate).toLocaleDateString()}</TableCell>
                          <TableCell className="font-medium">{req.member.nameEnglish}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{req.requestType}</Badge>
                          </TableCell>
                          <TableCell>{req.holder.holderName}</TableCell>
                          <TableCell>{formatCurrency(req.amount)}</TableCell>
                          <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">
                            {req.referenceNumber && <div>Ref: {req.referenceNumber}</div>}
                            {req.description && <div className="truncate">{req.description}</div>}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="bg-green-50 text-green-600 hover:bg-green-100 dark:bg-green-900/20 dark:text-green-400"
                                onClick={() => handleApproveRequest(req.id)}
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={() => handleRejectRequest(req.id)}
                              >
                                Reject
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contributions" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <CardTitle>Member Contributions</CardTitle>
                  <CardDescription>
                    Enter payment amounts for members. The system will auto-assign to correct months.
                  </CardDescription>
                </div>
                <Select value={sortFilter} onValueChange={setSortFilter}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Sort members" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="id_asc">Member ID</SelectItem>
                    <SelectItem value="name_asc">Name (A-Z)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <>
                  <div className="rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[200px]">Member</TableHead>
                          <TableHead>Last Paid</TableHead>
                          <TableHead className="w-[120px]">Amount</TableHead>
                          <TableHead className="w-[150px]">Holder</TableHead>
                          <TableHead className="w-[120px]">Date</TableHead>
                          <TableHead className="w-[120px]">Ref#</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {[...members].sort((a, b) => {
                          if (sortFilter === 'name_asc') {
                            return a.nameEnglish.localeCompare(b.nameEnglish);
                          } else if (sortFilter === 'id_asc') {
                            return a.memberId.localeCompare(b.memberId);
                          }
                          return 0;
                        }).map((member) => {
                          const entry = paymentEntries.find((e) => e.memberId === member.id);
                          return (
                            <TableRow key={member.id}>
                              <TableCell>
                                <div>
                                  <p className="font-medium">{member.nameEnglish}</p>
                                  <p className="text-sm text-muted-foreground">{member.nameBangla}</p>
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge variant={member.lastPaidMonth ? 'secondary' : 'outline'}>
                                  {member.lastPaidMonth || 'Never'}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  placeholder="0"
                                  value={entry?.amount || ''}
                                  onChange={(e) =>
                                    updatePaymentEntry(member.id, 'amount', e.target.value)
                                  }
                                />
                              </TableCell>
                              <TableCell>
                                <Select
                                  value={entry?.holderId || ''}
                                  onValueChange={(v) =>
                                    updatePaymentEntry(member.id, 'holderId', v)
                                  }
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {holders.map((h) => (
                                      <SelectItem key={h.id} value={h.id}>
                                        {h.holderName}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                {holders.find(h => h.id === entry?.holderId)?.holderName === 'Others' && (
                                  <Select
                                    value={entry?.otherEntityId || ''}
                                    onValueChange={(v) => updatePaymentEntry(member.id, 'otherEntityId', v)}
                                  >
                                    <SelectTrigger className="mt-2 text-xs h-7">
                                      <SelectValue placeholder="Entity" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {otherEntities.length > 0 ? (
                                        otherEntities.map((e) => (
                                          <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                                        ))
                                      ) : (
                                        <SelectItem value="none" disabled>No entities found</SelectItem>
                                      )}
                                    </SelectContent>
                                  </Select>
                                )}
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="date"
                                  value={entry?.date || today}
                                  onChange={(e) =>
                                    updatePaymentEntry(member.id, 'date', e.target.value)
                                  }
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  placeholder="Optional"
                                  value={entry?.reference || ''}
                                  onChange={(e) =>
                                    updatePaymentEntry(member.id, 'reference', e.target.value)
                                  }
                                />
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="flex items-center justify-between pt-4">
                    <div className="text-sm text-muted-foreground">
                      {getFilledEntries().length} payment(s) to submit
                    </div>
                    <Button
                      onClick={handleSubmitContributions}
                      disabled={submitting || getFilledEntries().length === 0}
                      className="gap-2"
                    >
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Submit Payments
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="extra" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Extra Payment</CardTitle>
              <CardDescription>
                Record payments that are not monthly contributions
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Member (Optional)</Label>
                  <Select
                    value={extraPayment.memberId}
                    onValueChange={(v) =>
                      setExtraPayment((prev) => ({ ...prev, memberId: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="General / Organization" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GENERAL">General / Organization</SelectItem>
                      {members.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.nameEnglish}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Amount *</Label>
                  <Input
                    type="number"
                    placeholder="Enter amount"
                    value={extraPayment.amount}
                    onChange={(e) =>
                      setExtraPayment((prev) => ({ ...prev, amount: e.target.value }))
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label>Holder *</Label>
                  <Select
                    value={extraPayment.holderId}
                    onValueChange={(v) =>
                      setExtraPayment((prev) => ({ ...prev, holderId: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select holder" />
                    </SelectTrigger>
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
                  <Label>Date *</Label>
                  <Input
                    type="date"
                    value={extraPayment.date}
                    onChange={(e) =>
                      setExtraPayment((prev) => ({ ...prev, date: e.target.value }))
                    }
                  />
                </div>

                <div className="space-y-2 md:col-span-2">
                  <Label>Description * (min 5 characters)</Label>
                  <Textarea
                    placeholder="What is this payment for?"
                    value={extraPayment.description}
                    onChange={(e) =>
                      setExtraPayment((prev) => ({ ...prev, description: e.target.value }))
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label>Reference Number</Label>
                  <Input
                    placeholder="Optional"
                    value={extraPayment.reference}
                    onChange={(e) =>
                      setExtraPayment((prev) => ({ ...prev, reference: e.target.value }))
                    }
                  />
                </div>

                <div className="flex items-end">
                  <Button
                    onClick={handleSubmitExtraPayment}
                    disabled={submitting}
                    className="w-full"
                  >
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Record Payment
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Confirmation Dialog */}
      <Dialog open={confirmationOpen} onOpenChange={setConfirmationOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Check className="h-5 w-5 text-green-600" />
              Payments Recorded Successfully
            </DialogTitle>
            <DialogDescription>
              The following payments have been recorded
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {confirmationData?.map((item: any, idx: number) => (
              <div key={idx} className="rounded-lg border p-4">
                <p className="font-medium">{item.memberName} — {formatCurrency(item.totalAmount)}</p>
                <div className="mt-2 space-y-1">
                  {item.months?.map((m: any, i: number) => (
                    <p key={i} className="text-sm text-muted-foreground">
                      ✓ {m.month} — {formatCurrency(m.amount)} — {m.status}
                    </p>
                  ))}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Holder: {item.holder} | Date: {item.date}
                </p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
