'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useSession } from 'next-auth/react';
import { Wallet, Building2, User, ArrowUpRight, ArrowDownRight, Loader2, Edit, Plus } from 'lucide-react';

interface Holder {
  id: string;
  holderCode: string;
  holderName: string;
  holderType: string;
  balance: number;
}

interface OtherEntity {
  id: string;
  name: string;
  balance: number;
}

interface Transaction {
  id: string;
  transactionType: string;
  direction: string;
  amount: number;
  description: string;
  transactionDate: string;
  runningBalance?: number;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('bn-BD', {
    style: 'currency',
    currency: 'BDT',
    minimumFractionDigits: 0,
  }).format(amount);
};

const getTransactionTypeBadge = (type: string) => {
  const types: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    CONTRIBUTION_IN: { label: 'Contribution', variant: 'default' },
    EXTRA_PAYMENT_IN: { label: 'Extra Payment', variant: 'default' },
    TRANSFER_IN: { label: 'Transfer In', variant: 'secondary' },
    TRANSFER_OUT: { label: 'Transfer Out', variant: 'destructive' },
    INVESTMENT_OUT: { label: 'Investment', variant: 'destructive' },
    INVESTMENT_RETURN_IN: { label: 'Investment Return', variant: 'default' },
    RECURRING_PROFIT_IN: { label: 'Profit', variant: 'default' },
    EXPENSE_OUT: { label: 'Expense', variant: 'destructive' },
    LOAN_OUT: { label: 'Loan', variant: 'destructive' },
    LOAN_REPAYMENT_IN: { label: 'Loan Repayment', variant: 'default' },
  };
  const t = types[type] || { label: type, variant: 'outline' };
  return <Badge variant={t.variant}>{t.label}</Badge>;
};

export default function HoldersPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [holders, setHolders] = useState<Holder[]>([]);
  const [selectedHolder, setSelectedHolder] = useState<Holder | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [txLoading, setTxLoading] = useState(false);

  const [otherEntities, setOtherEntities] = useState<OtherEntity[]>([]);
  const [entitiesLoading, setEntitiesLoading] = useState(false);
  const [entityModalOpen, setEntityModalOpen] = useState(false);
  const [editingEntity, setEditingEntity] = useState<OtherEntity | null>(null);
  const [entityFormData, setEntityFormData] = useState({ name: '', initialBalance: 0 });

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [editFormData, setEditFormData] = useState({ holderName: '', holderCode: '' });

  const isSuperAdmin = (session?.user as any)?.role === 'SUPER_ADMIN';

  useEffect(() => {
    fetchHolders();
  }, []);

  const fetchHolders = async () => {
    try {
      const res = await fetch('/api/holders');
      const data = await res.json();
      if (data.success) {
        setHolders(data.data);
        if (data.data.length > 0) {
          setSelectedHolder(data.data[0]);
        }
      }
    } catch (error) {
      console.error('Failed to fetch holders:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchTransactions = async (holderId: string) => {
    setTxLoading(true);
    try {
      const res = await fetch(`/api/holders/${holderId}/transactions`);
      const data = await res.json();
      if (data.success) {
        setTransactions(data.data);
      }
    } catch (error) {
      console.error('Failed to fetch transactions:', error);
    } finally {
      setTxLoading(false);
    }
  };

  const fetchOtherEntities = async () => {
    setEntitiesLoading(true);
    try {
      const res = await fetch('/api/holders/others/entities');
      const data = await res.json();
      if (data.success) {
        setOtherEntities(data.data);
      }
    } catch (error) {
      console.error('Failed to fetch other entities:', error);
    } finally {
      setEntitiesLoading(false);
    }
  };

  useEffect(() => {
    if (selectedHolder) {
      fetchTransactions(selectedHolder.id);
      if (selectedHolder.holderName === 'Others') {
        fetchOtherEntities();
      }
      setEditFormData({
        holderName: selectedHolder.holderName,
        holderCode: selectedHolder.holderCode,
      });
    }
  }, [selectedHolder]);

  const handleEditSubmit = async () => {
    if (!selectedHolder) return;
    setEditLoading(true);
    try {
      const res = await fetch(`/api/holders/${selectedHolder.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editFormData),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Success', description: 'Holder updated successfully.' });
        setIsEditModalOpen(false);
        fetchHolders(); // Refresh
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to update holder', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to update holder', variant: 'destructive' });
    } finally {
      setEditLoading(false);
    }
  };

  const handleEntitySubmit = async () => {
    setEditLoading(true);
    try {
      const url = editingEntity
        ? `/api/holders/others/entities/${editingEntity.id}`
        : '/api/holders/others/entities';

      const res = await fetch(url, {
        method: editingEntity ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entityFormData),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Success', description: editingEntity ? 'Entity updated' : 'Entity created' });
        setEntityModalOpen(false);
        fetchOtherEntities();
        fetchHolders();
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to save entity', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to save entity', variant: 'destructive' });
    } finally {
      setEditLoading(false);
    }
  };

  const handleDeleteEntity = async (id: string) => {
    if (!confirm('Are you sure you want to delete this entity?')) return;
    try {
      const res = await fetch(`/api/holders/others/entities/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Success', description: 'Entity deleted' });
        fetchOtherEntities();
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to delete entity', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to delete entity', variant: 'destructive' });
    }
  };

  const totalBalance = holders.reduce((sum, h) => sum + h.balance, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Holders</h1>
        <p className="text-muted-foreground">
          View all fund holders and their transaction history
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="col-span-1 md:col-span-3 lg:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Fund</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalBalance)}</div>
            <p className="text-xs text-muted-foreground">Across {holders.length} holders</p>
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Holders List */}
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle>All Holders</CardTitle>
              <CardDescription>Click to view transaction history</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {holders.map((holder) => (
                  <div
                    key={holder.id}
                    onClick={() => setSelectedHolder(holder)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border p-4 transition-colors ${selectedHolder?.id === holder.id
                      ? 'border-primary bg-primary/5'
                      : 'hover:bg-muted'
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`flex h-10 w-10 items-center justify-center rounded-full ${holder.holderType === 'BANK_ACCOUNT'
                        ? 'bg-blue-100 text-blue-600'
                        : 'bg-green-100 text-green-600'
                        }`}>
                        {holder.holderType === 'BANK_ACCOUNT' ? (
                          <Building2 className="h-5 w-5" />
                        ) : (
                          <User className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <p className="font-medium">{holder.holderName}</p>
                        <p className="text-sm text-muted-foreground">{holder.holderCode}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatCurrency(holder.balance)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Transaction History */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Transaction History</CardTitle>
                  <CardDescription className="flex items-center gap-2 mt-1">
                    {selectedHolder?.holderName || 'Select a holder'}
                    {isSuperAdmin && selectedHolder && (
                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setIsEditModalOpen(true)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                    )}
                  </CardDescription>
                </div>
                {selectedHolder && (
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground">Current Balance</p>
                    <p className="text-xl font-bold">{formatCurrency(selectedHolder.balance)}</p>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {selectedHolder?.holderName === 'Others' ? (
                <Tabs defaultValue="entities">
                  <div className="flex items-center justify-between mb-4">
                    <TabsList>
                      <TabsTrigger value="entities">Entities</TabsTrigger>
                      <TabsTrigger value="transactions">Transactions</TabsTrigger>
                    </TabsList>
                    {isSuperAdmin && (
                      <Button size="sm" onClick={() => {
                        setEditingEntity(null);
                        setEntityFormData({ name: '', initialBalance: 0 });
                        setEntityModalOpen(true);
                      }}>
                        <Plus className="mr-2 h-4 w-4" /> Add Entity
                      </Button>
                    )}
                  </div>

                  <TabsContent value="entities">
                    {entitiesLoading ? (
                      <div className="flex justify-center py-8"><Loader2 className="animate-spin h-6 w-6 text-muted-foreground" /></div>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Entity Name</TableHead>
                            <TableHead className="text-right">Balance</TableHead>
                            {isSuperAdmin && <TableHead className="text-right">Actions</TableHead>}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {otherEntities.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={isSuperAdmin ? 3 : 2} className="text-center text-muted-foreground">No entities found</TableCell>
                            </TableRow>
                          ) : (
                            otherEntities.map(entity => (
                              <TableRow key={entity.id}>
                                <TableCell className="font-medium">{entity.name}</TableCell>
                                <TableCell className="text-right">{formatCurrency(entity.balance)}</TableCell>
                                {isSuperAdmin && (
                                  <TableCell className="text-right">
                                    <Button variant="ghost" size="sm" onClick={() => {
                                      setEditingEntity(entity);
                                      setEntityFormData({ name: entity.name, initialBalance: entity.balance });
                                      setEntityModalOpen(true);
                                    }}>
                                      Edit
                                    </Button>
                                    <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => handleDeleteEntity(entity.id)}>
                                      Delete
                                    </Button>
                                  </TableCell>
                                )}
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    )}
                  </TabsContent>
                  <TabsContent value="transactions">
                    {/* Render transaction table below for Others */}
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {transactions.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center text-muted-foreground">
                              No transactions found
                            </TableCell>
                          </TableRow>
                        ) : (
                          transactions.map((tx) => (
                            <TableRow key={tx.id}>
                              <TableCell>
                                {new Date(tx.transactionDate).toLocaleDateString()}
                              </TableCell>
                              <TableCell>{getTransactionTypeBadge(tx.transactionType)}</TableCell>
                              <TableCell className="max-w-xs truncate">{tx.description}</TableCell>
                              <TableCell className="text-right">
                                <span className={`flex items-center justify-end gap-1 ${tx.direction === 'IN' ? 'text-green-600' : 'text-red-600'
                                  }`}>
                                  {tx.direction === 'IN' ? (
                                    <ArrowDownRight className="h-4 w-4" />
                                  ) : (
                                    <ArrowUpRight className="h-4 w-4" />
                                  )}
                                  {formatCurrency(tx.amount)}
                                </span>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </TabsContent>
                </Tabs>
              ) : selectedHolder && selectedHolder.holderName !== 'Others' ? (
                txLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {transactions.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground">
                            No transactions found
                          </TableCell>
                        </TableRow>
                      ) : (
                        transactions.map((tx) => (
                          <TableRow key={tx.id}>
                            <TableCell>
                              {new Date(tx.transactionDate).toLocaleDateString()}
                            </TableCell>
                            <TableCell>{getTransactionTypeBadge(tx.transactionType)}</TableCell>
                            <TableCell className="max-w-xs truncate">{tx.description}</TableCell>
                            <TableCell className="text-right">
                              <span className={`flex items-center justify-end gap-1 ${tx.direction === 'IN' ? 'text-green-600' : 'text-red-600'}`}>
                                {tx.direction === 'IN' ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                                {formatCurrency(tx.amount)}
                              </span>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                )
              ) : (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  Select a holder to view details
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Edit Modal */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Holder</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Holder Name</Label>
              <Input
                value={editFormData.holderName}
                onChange={(e) => setEditFormData({ ...editFormData, holderName: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Holder Code</Label>
              <Input
                value={editFormData.holderCode}
                onChange={(e) => setEditFormData({ ...editFormData, holderCode: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
            <Button onClick={handleEditSubmit} disabled={editLoading}>
              {editLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Entity Add/Edit Modal */}
      <Dialog open={entityModalOpen} onOpenChange={setEntityModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingEntity ? 'Edit Entity' : 'Add New Entity'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Entity Name *</Label>
              <Input
                placeholder="e.g. Bkash Agent 2"
                value={entityFormData.name}
                onChange={(e) => setEntityFormData({ ...entityFormData, name: e.target.value })}
              />
            </div>
            {!editingEntity && (
              <div className="space-y-2">
                <Label>Initial Balance</Label>
                <Input
                  type="number"
                  placeholder="0"
                  value={entityFormData.initialBalance || ''}
                  onChange={(e) => setEntityFormData({ ...entityFormData, initialBalance: parseFloat(e.target.value) || 0 })}
                />
                <p className="text-xs text-muted-foreground">
                  Adding an initial balance will automatically create an Extra Payment transaction into "Others" for tracking.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntityModalOpen(false)}>Cancel</Button>
            <Button onClick={handleEntitySubmit} disabled={editLoading || !entityFormData.name}>
              {editLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Entity
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
