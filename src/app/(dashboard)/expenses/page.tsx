'use client';

import { useState, useEffect } from 'react';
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
import { Plus, Search, Loader2, Edit } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface Expense {
  id: string;
  expenseName: string;
  description: string;
  amount: number;
  expenseDate: Date;
  holder: { id: string; holderName: string };
  createdBy: { id: string; nameEnglish: string };
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('bn-BD', {
    style: 'currency',
    currency: 'BDT',
    minimumFractionDigits: 0,
  }).format(amount);
};

interface OtherEntity {
  id: string;
  name: string;
  balance: number;
}

export default function ExpensesPage() {
  const { data: session } = useSession();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [holders, setHolders] = useState<any[]>([]);
  const [otherEntities, setOtherEntities] = useState<OtherEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { toast } = useToast();

  const [newExpense, setNewExpense] = useState({
    expenseName: '',
    description: '',
    amount: '',
    holderId: '',
    otherEntityId: '',
    date: new Date().toISOString().split('T')[0],
  });

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [submittingEdit, setSubmittingEdit] = useState(false);
  const [editExpense, setEditExpense] = useState({
    id: '',
    expenseName: '',
    description: '',
    amount: '',
    holderId: '',
    otherEntityId: '',
    date: new Date().toISOString().split('T')[0],
  });

  const isAdmin = (session?.user as any)?.role === 'ADMIN' || (session?.user as any)?.role === 'SUPER_ADMIN';
  const isSuperAdmin = (session?.user as any)?.role === 'SUPER_ADMIN';

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [expensesRes, holdersRes, othersRes] = await Promise.all([
        fetch('/api/expenses'),
        fetch('/api/holders'),
        fetch('/api/holders/others/entities'),
      ]);

      const expensesData = await expensesRes.json();
      const holdersData = await holdersRes.json();
      const othersData = await othersRes.json();

      if (expensesData.success) setExpenses(expensesData.data);
      if (holdersData.success) setHolders(holdersData.data);
      if (othersData.success) setOtherEntities(othersData.data);
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!newExpense.expenseName || !newExpense.amount || !newExpense.holderId) {
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newExpense),
      });

      const data = await res.json();
      if (data.success) {
        fetchData();
        setAddDialogOpen(false);
        setNewExpense({
          expenseName: '',
          description: '',
          amount: '',
          holderId: '',
          otherEntityId: '',
          date: new Date().toISOString().split('T')[0],
        });
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to add expense', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to add expense', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async () => {
    if (!editExpense.expenseName || !editExpense.amount || !editExpense.holderId) {
      return;
    }

    setSubmittingEdit(true);
    try {
      const fullExpenseName = editExpense.expenseName;

      const res = await fetch(`/api/expenses/${editExpense.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editExpense,
          expenseName: fullExpenseName
        }),
      });

      const data = await res.json();
      if (data.success) {
        toast({ title: 'Success', description: 'Expense updated successfully.' });
        fetchData();
        setEditDialogOpen(false);
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to update expense', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to update expense', variant: 'destructive' });
    } finally {
      setSubmittingEdit(false);
    }
  };

  const filteredExpenses = expenses.filter((e) =>
    e.expenseName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Expenses</h1>
          <p className="text-muted-foreground">
            Organizational expenses and withdrawals
          </p>
        </div>
        {isAdmin && (
          <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                Add Expense
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add New Expense</DialogTitle>
                <DialogDescription>
                  Record an organizational expense
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Expense Name *</Label>
                  <Input
                    placeholder="Enter expense name"
                    value={newExpense.expenseName}
                    onChange={(e) => setNewExpense({ ...newExpense, expenseName: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Amount *</Label>
                  <Input
                    type="number"
                    placeholder="Enter amount"
                    value={newExpense.amount}
                    onChange={(e) => setNewExpense({ ...newExpense, amount: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Holder *</Label>
                  <Select
                    value={newExpense.holderId}
                    onValueChange={(v) => setNewExpense({ ...newExpense, holderId: v })}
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
                  {holders.find(h => h.id === newExpense.holderId)?.holderName === 'Others' && (
                    <Select
                      value={newExpense.otherEntityId}
                      onValueChange={(v) => setNewExpense({ ...newExpense, otherEntityId: v })}
                    >
                      <SelectTrigger className="mt-2">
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
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={newExpense.date}
                    onChange={(e) => setNewExpense({ ...newExpense, date: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Description</Label>
                  <Textarea
                    placeholder="Optional description"
                    value={newExpense.description}
                    onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleSubmit} disabled={submitting}>
                    {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Add Expense
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardHeader>
          <div className="relative max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search expenses..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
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
                  <TableHead>Expense Name</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Holder</TableHead>
                  <TableHead>Recorded By</TableHead>
                  {isSuperAdmin && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredExpenses.map((expense) => (
                  <TableRow key={expense.id}>
                    <TableCell className="font-medium">{expense.expenseName}</TableCell>
                    <TableCell className="text-red-600">{formatCurrency(expense.amount)}</TableCell>
                    <TableCell>{new Date(expense.expenseDate).toLocaleDateString()}</TableCell>
                    <TableCell>{expense.holder?.holderName}</TableCell>
                    <TableCell>{expense.createdBy?.nameEnglish}</TableCell>
                    {isSuperAdmin && (
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditExpense({
                              id: expense.id,
                              expenseName: expense.expenseName,
                              description: expense.description || '',
                              amount: expense.amount.toString(),
                              holderId: expense.holder?.id || '',
                              otherEntityId: '',
                              date: new Date(expense.expenseDate).toISOString().split('T')[0],
                            });
                            setEditDialogOpen(true);
                          }}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Edit Expense Modal */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Expense</DialogTitle>
            <DialogDescription>
              Update expense details.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Expense Name *</Label>
              <Input
                value={editExpense.expenseName}
                onChange={(e) => setEditExpense({ ...editExpense, expenseName: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Amount *</Label>
              <Input
                type="number"
                value={editExpense.amount}
                onChange={(e) => setEditExpense({ ...editExpense, amount: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Holder *</Label>
              <Select
                value={editExpense.holderId}
                onValueChange={(v) => setEditExpense({ ...editExpense, holderId: v })}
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
              {holders.find(h => h.id === editExpense.holderId)?.holderName === 'Others' && (
                <Select
                  value={editExpense.otherEntityId}
                  onValueChange={(v) => setEditExpense({ ...editExpense, otherEntityId: v })}
                >
                  <SelectTrigger className="mt-2">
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
              <Label>Date</Label>
              <Input
                type="date"
                value={editExpense.date}
                onChange={(e) => setEditExpense({ ...editExpense, date: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={editExpense.description}
                onChange={(e) => setEditExpense({ ...editExpense, description: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleEditSubmit} disabled={submittingEdit}>
                {submittingEdit && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Changes
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
