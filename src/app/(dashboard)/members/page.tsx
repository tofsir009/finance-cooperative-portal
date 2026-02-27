'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import { Search, UserPlus, Eye, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface Member {
  id: string;
  memberId: string;
  nameBangla: string;
  nameEnglish: string;
  email: string;
  mobile: string;
  role: string;
  status: string;
  sharesCount: number;
  membershipStart: string;
  lastPaidMonth: string | null;
  totalPaid: number;
  totalDue: number;
  dueAmount: number;
}

const getStatusBadge = (status: string) => {
  const variants: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
    ACTIVE: 'default',
    LATE: 'secondary',
    WARNED: 'outline',
    RESTRICTED: 'destructive',
    CANCELLED: 'destructive',
  };
  return <Badge variant={variants[status] || 'outline'}>{status}</Badge>;
};

const getRoleBadge = (role: string) => {
  const variants: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
    ADMIN: 'default',
    FINANCE_ADMIN: 'secondary',
    MEMBER: 'outline',
    SUPER_ADMIN: 'destructive',
  };
  return <Badge variant={variants[role] || 'outline'}>{role.replace('_', ' ')}</Badge>;
};

const formatCurrency = (amount: number) =>
  `৳${Number(amount).toLocaleString('en-IN')}`;

const initialForm = {
  nameBangla: '',
  nameEnglish: '',
  fatherName: '',
  motherName: '',
  email: '',
  mobile: '',
  profession: '',
  sharesCount: '1',
  membershipStart: new Date().toISOString().split('T')[0],
  presentAddress: '',
  permanentAddress: '',
  password: '',
};

export default function MembersPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { toast } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortFilter, setSortFilter] = useState('joining_asc');
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(initialForm);

  const isAdmin = session?.user?.role === 'ADMIN' || session?.user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    fetchMembers();
  }, []);

  const fetchMembers = async () => {
    try {
      const res = await fetch('/api/members');
      const data = await res.json();
      if (data.success) {
        setMembers(data.data);
      }
    } catch (error) {
      console.error('Failed to fetch members:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddMember = async () => {
    if (!form.nameBangla || !form.nameEnglish || !form.email || !form.mobile || !form.password) {
      toast({ title: 'Required fields missing', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nameBangla: form.nameBangla,
          nameEnglish: form.nameEnglish,
          fatherName: form.fatherName,
          motherName: form.motherName,
          email: form.email,
          mobile: form.mobile,
          profession: form.profession,
          sharesCount: parseInt(form.sharesCount),
          membershipStart: form.membershipStart,
          presentAddress: form.presentAddress,
          permanentAddress: form.permanentAddress,
          password: form.password,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: `Member ${data.data.memberId} created successfully` });
        setAddDialogOpen(false);
        setForm(initialForm);
        fetchMembers();
      } else {
        toast({ title: data.error || 'Failed to create member', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to create member', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredMembers = members.filter((member) => {
    const matchesSearch =
      member.nameEnglish.toLowerCase().includes(search.toLowerCase()) ||
      member.memberId.toLowerCase().includes(search.toLowerCase()) ||
      member.email.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || member.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const sortedAndFilteredMembers = [...filteredMembers].sort((a, b) => {
    if (sortFilter === 'joining_asc') {
      return new Date(a.membershipStart).getTime() - new Date(b.membershipStart).getTime();
    } else if (sortFilter === 'joining_desc') {
      return new Date(b.membershipStart).getTime() - new Date(a.membershipStart).getTime();
    } else if (sortFilter === 'name_asc') {
      return a.nameEnglish.localeCompare(b.nameEnglish);
    } else if (sortFilter === 'id_asc') {
      return a.memberId.localeCompare(b.memberId);
    }
    return 0;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Members</h1>
          <p className="text-muted-foreground">Manage all organization members</p>
        </div>
        {isAdmin && (
          <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <UserPlus className="h-4 w-4" />
                Add Member
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add New Member</DialogTitle>
                <DialogDescription>Enter the details for the new member</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Name (Bengali) *</Label>
                    <Input
                      placeholder="নাম বাংলায়"
                      value={form.nameBangla}
                      onChange={(e) => setForm({ ...form, nameBangla: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Name (English) *</Label>
                    <Input
                      placeholder="Name in English"
                      value={form.nameEnglish}
                      onChange={(e) => setForm({ ...form, nameEnglish: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Father's Name</Label>
                    <Input
                      placeholder="Father's name"
                      value={form.fatherName}
                      onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Mother's Name</Label>
                    <Input
                      placeholder="Mother's name"
                      value={form.motherName}
                      onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Email *</Label>
                    <Input
                      type="email"
                      placeholder="email@example.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Mobile *</Label>
                    <Input
                      placeholder="+8801XXXXXXXXX"
                      value={form.mobile}
                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Profession</Label>
                    <Input
                      placeholder="Profession"
                      value={form.profession}
                      onChange={(e) => setForm({ ...form, profession: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Shares</Label>
                    <Select value={form.sharesCount} onValueChange={(v) => setForm({ ...form, sharesCount: v })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 Share (৳3,000 first month)</SelectItem>
                        <SelectItem value="2">2 Shares (৳6,000 first month)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Membership Start Date</Label>
                  <Input
                    type="date"
                    value={form.membershipStart}
                    onChange={(e) => setForm({ ...form, membershipStart: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Present Address</Label>
                  <Textarea
                    placeholder="Present address"
                    value={form.presentAddress}
                    onChange={(e) => setForm({ ...form, presentAddress: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Initial Password *</Label>
                  <Input
                    type="password"
                    placeholder="Set initial password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleAddMember} disabled={submitting}>
                  {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Add Member
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search members..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8"
              />
            </div>
            <div className="flex gap-2">
              <Select value={sortFilter} onValueChange={setSortFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="joining_asc">Joining (Oldest)</SelectItem>
                  <SelectItem value="joining_desc">Joining (Newest)</SelectItem>
                  <SelectItem value="name_asc">Name (A-Z)</SelectItem>
                  <SelectItem value="id_asc">Member ID</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="LATE">Late</SelectItem>
                  <SelectItem value="WARNED">Warned</SelectItem>
                  <SelectItem value="RESTRICTED">Restricted</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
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
                  <TableHead>Member ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Shares</TableHead>
                  <TableHead>Last Paid</TableHead>
                  <TableHead>Total Paid</TableHead>
                  <TableHead>Due Amount</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedAndFilteredMembers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                      No members found
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedAndFilteredMembers.map((member) => (
                    <TableRow key={member.id} className="cursor-pointer hover:bg-muted/50">
                      <TableCell className="font-medium">{member.memberId}</TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">{member.nameEnglish}</p>
                          <p className="text-sm text-muted-foreground">{member.nameBangla}</p>
                        </div>
                      </TableCell>
                      <TableCell>{getRoleBadge(member.role)}</TableCell>
                      <TableCell>{getStatusBadge(member.status)}</TableCell>
                      <TableCell>{member.sharesCount}</TableCell>
                      <TableCell>{member.lastPaidMonth || 'Never'}</TableCell>
                      <TableCell>{formatCurrency(member.totalPaid)}</TableCell>
                      <TableCell>
                        <span className={member.dueAmount > 0 ? 'font-medium text-red-600' : 'text-muted-foreground'}>
                          {formatCurrency(member.dueAmount)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => router.push(`/members/${member.id}`)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
