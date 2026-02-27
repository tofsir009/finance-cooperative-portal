'use client';

import { useState, useEffect, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ArrowRight, Plus, Loader2, Check, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface Transfer {
  id: string;
  fromHolder: { holderName: string };
  toHolder: { holderName: string };
  amount: number;
  reason: string;
  status: string;
  transferDate: Date;
  initiatedBy: { nameEnglish: string };
  rejectionReason?: string;
}

interface Holder {
  id: string;
  holderCode: string;
  holderName: string;
  balance: number;
}

interface OtherEntity {
  id: string;
  name: string;
  balance: number;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('bn-BD', {
    style: 'currency',
    currency: 'BDT',
    minimumFractionDigits: 0,
  }).format(amount);
};

const getStatusBadge = (status: string) => {
  const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
    PENDING: 'secondary',
    APPROVED: 'default',
    REJECTED: 'destructive',
  };
  return <Badge variant={variants[status] || 'outline'}>{status}</Badge>;
};

export default function TransfersPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [otherEntities, setOtherEntities] = useState<OtherEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [newTransfer, setNewTransfer] = useState({
    fromHolderId: '',
    toHolderId: '',
    amount: '',
    reason: '',
    date: new Date().toISOString().split('T')[0],
    fromOtherEntityId: '',
    toOtherEntityId: '',
  });

  const canInitiate = session?.user?.role === 'ADMIN' || session?.user?.role === 'SUPER_ADMIN';
  const canApprove = session?.user?.role === 'FINANCE_ADMIN' || session?.user?.role === 'SUPER_ADMIN';
  const othersHolderId = useMemo(() => holders.find(h => h.holderCode === 'OTHERS')?.id ?? '', [holders]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [transfersRes, holdersRes, entitiesRes] = await Promise.all([
        fetch('/api/transfers'),
        fetch('/api/holders'),
        fetch('/api/holders/others/entities'),
      ]);

      const transfersData = await transfersRes.json();
      const holdersData = await holdersRes.json();
      const entitiesData = await entitiesRes.json();

      if (transfersData.success) setTransfers(transfersData.data);
      if (holdersData.success) setHolders(holdersData.data);
      if (entitiesData.success) setOtherEntities(entitiesData.data);
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!newTransfer.fromHolderId || !newTransfer.toHolderId || !newTransfer.amount || !newTransfer.reason) {
      toast({ title: 'Missing fields', variant: 'destructive' });
      return;
    }

    if (newTransfer.fromHolderId === newTransfer.toHolderId) {
      toast({ title: 'Cannot transfer to same holder', variant: 'destructive' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTransfer),
      });
      
      const data = await res.json();
      if (data.success) {
        fetchData();
        setAddDialogOpen(false);
        toast({ title: 'Transfer initiated successfully' });
        setNewTransfer({
          fromHolderId: '',
          toHolderId: '',
          amount: '',
          reason: '',
          date: new Date().toISOString().split('T')[0],
          fromOtherEntityId: '',
          toOtherEntityId: '',
        });
      } else {
        toast({ title: data.error || 'Failed to initiate transfer', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Failed to initiate transfer', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      const res = await fetch(`/api/transfers/${id}/approve`, { method: 'PUT' });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast({ title: 'Transfer approved' });
      } else {
        toast({ title: data.error || 'Failed to approve', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Failed to approve', variant: 'destructive' });
    }
  };

  const handleReject = async (id: string, reason: string) => {
    try {
      const res = await fetch(`/api/transfers/${id}/reject`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast({ title: 'Transfer rejected' });
      } else {
        toast({ title: data.error || 'Failed to reject', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Failed to reject', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Transfers</h1>
          <p className="text-muted-foreground">
            Manage fund transfers between holders
          </p>
        </div>
        {canInitiate && (
          <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                New Transfer
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Initiate Transfer</DialogTitle>
                <DialogDescription>
                  Move funds between holders
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>From Holder</Label>
                    <Select
                      value={newTransfer.fromHolderId}
                      onValueChange={(v) => setNewTransfer({ ...newTransfer, fromHolderId: v, fromOtherEntityId: '' })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        {holders.map((h) => (
                          <SelectItem key={h.id} value={h.id}>
                            {h.holderName} ({formatCurrency(h.balance)})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {newTransfer.fromHolderId === othersHolderId && othersHolderId && (
                      <Select
                        value={newTransfer.fromOtherEntityId}
                        onValueChange={(v) => setNewTransfer({ ...newTransfer, fromOtherEntityId: v })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select entity" />
                        </SelectTrigger>
                        <SelectContent>
                          {otherEntities.map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {e.name} ({formatCurrency(e.balance)})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>To Holder</Label>
                    <Select
                      value={newTransfer.toHolderId}
                      onValueChange={(v) => setNewTransfer({ ...newTransfer, toHolderId: v, toOtherEntityId: '' })}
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
                    {newTransfer.toHolderId === othersHolderId && othersHolderId && (
                      <Select
                        value={newTransfer.toOtherEntityId}
                        onValueChange={(v) => setNewTransfer({ ...newTransfer, toOtherEntityId: v })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select entity" />
                        </SelectTrigger>
                        <SelectContent>
                          {otherEntities.map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {e.name} ({formatCurrency(e.balance)})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Amount</Label>
                    <Input
                      type="number"
                      placeholder="Amount"
                      value={newTransfer.amount}
                      onChange={(e) => setNewTransfer({ ...newTransfer, amount: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Date</Label>
                    <Input
                      type="date"
                      value={newTransfer.date}
                      onChange={(e) => setNewTransfer({ ...newTransfer, date: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Reason</Label>
                  <Textarea
                    placeholder="Reason for transfer"
                    value={newTransfer.reason}
                    onChange={(e) => setNewTransfer({ ...newTransfer, reason: e.target.value })}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleSubmit} disabled={submitting}>
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Initiate
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardContent className="pt-6">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From</TableHead>
                  <TableHead></TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                  {canApprove && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {transfers.map((transfer) => (
                  <TableRow key={transfer.id}>
                    <TableCell>{transfer.fromHolder.holderName}</TableCell>
                    <TableCell><ArrowRight className="h-4 w-4" /></TableCell>
                    <TableCell>{transfer.toHolder.holderName}</TableCell>
                    <TableCell>{formatCurrency(transfer.amount)}</TableCell>
                    <TableCell className="max-w-xs truncate">{transfer.reason}</TableCell>
                    <TableCell>{getStatusBadge(transfer.status)}</TableCell>
                    <TableCell>{new Date(transfer.transferDate).toLocaleDateString()}</TableCell>
                    {canApprove && (
                      <TableCell className="text-right">
                        {transfer.status === 'PENDING' && (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => handleApprove(transfer.id)}
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => {
                                const reason = prompt('Rejection reason:');
                                if (reason) handleReject(transfer.id, reason);
                              }}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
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
    </div>
  );
}
