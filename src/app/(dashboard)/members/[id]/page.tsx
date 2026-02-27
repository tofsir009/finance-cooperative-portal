'use client';

import { useState, useEffect, use } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, Edit, Loader2, User, Calendar, Phone, Mail, MapPin, AlertCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const formatCurrency = (amount: number) => `৳${Number(amount).toLocaleString('en-IN')}`;

const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
        ACTIVE: 'default', LATE: 'secondary', WARNED: 'outline',
        RESTRICTED: 'destructive', CANCELLED: 'destructive', RELEASED: 'outline'
    };
    return <Badge variant={variants[status] || 'outline'}>{status}</Badge>;
};

export default function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const { data: session } = useSession();
    const router = useRouter();
    const { toast } = useToast();
    const [member, setMember] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [editOpen, setEditOpen] = useState(false);
    const [editForm, setEditForm] = useState<any>({});
    const [saving, setSaving] = useState(false);

    const [releaseOpen, setReleaseOpen] = useState(false);
    const [releasing, setReleasing] = useState(false);
    const [holders, setHolders] = useState<any[]>([]);
    const [selectedHolderId, setSelectedHolderId] = useState<string>('');

    const userRole = (session?.user as any)?.role;
    const isSuperAdmin = userRole === 'SUPER_ADMIN';
    const isAdmin = userRole === 'ADMIN' || isSuperAdmin;

    useEffect(() => {
        fetchMember();
        if (isAdmin) {
            fetchHolders();
        }
    }, [id, isAdmin]);

    const fetchHolders = async () => {
        try {
            const res = await fetch('/api/holders');
            const data = await res.json();
            if (data.success) {
                setHolders(data.data.filter((h: any) => h.isActive === true));
            }
        } catch (error) {
            console.error('Failed to load holders', error);
        }
    };

    const fetchMember = async () => {
        try {
            const res = await fetch(`/api/members/${id}`);
            const data = await res.json();
            if (data.success) {
                setMember(data.data);
                setEditForm({
                    nameEnglish: data.data.nameEnglish,
                    nameBangla: data.data.nameBangla,
                    fatherName: data.data.fatherName || '',
                    motherName: data.data.motherName || '',
                    mobile: data.data.mobile,
                    email: data.data.email,
                    profession: data.data.profession || '',
                    presentAddress: data.data.presentAddress || '',
                    permanentAddress: data.data.permanentAddress || '',
                    sharesCount: String(data.data.sharesCount),
                });
            } else {
                toast({ title: 'Member not found', variant: 'destructive' });
                router.push('/members');
            }
        } catch {
            toast({ title: 'Failed to load member', variant: 'destructive' });
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await fetch(`/api/members/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...editForm, sharesCount: parseInt(editForm.sharesCount) }),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Member updated successfully' });
                setEditOpen(false);
                fetchMember();
            } else {
                toast({ title: data.error || 'Failed to update', variant: 'destructive' });
            }
        } catch {
            toast({ title: 'Failed to update member', variant: 'destructive' });
        } finally {
            setSaving(false);
        }
    };

    const handleRelease = async () => {
        if (!selectedHolderId) {
            toast({ title: 'Please select a holder account to pay from', variant: 'destructive' });
            return;
        }
        setReleasing(true);
        try {
            const res = await fetch(`/api/members/${id}/release`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ holderId: selectedHolderId }),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Member released successfully' });
                setReleaseOpen(false);
                fetchMember();
            } else {
                toast({ title: data.error || 'Failed to release member', variant: 'destructive' });
            }
        } catch {
            toast({ title: 'Failed to release member', variant: 'destructive' });
        } finally {
            setReleasing(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (!member) return null;

    const totalPaid = member.contributions?.reduce((s: number, c: any) => s + Number(c.amountPaid), 0) || 0;
    const totalDue = member.contributions?.reduce((s: number, c: any) => s + Number(c.amountDue), 0) || 0;
    const outstanding = totalDue - totalPaid;

    return (
        <div className="space-y-6">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" onClick={() => router.push('/members')}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div className="flex-1">
                    <h1 className="text-3xl font-bold tracking-tight">{member.nameEnglish}</h1>
                    <p className="text-muted-foreground">{member.memberId} · {member.nameBangla}</p>
                </div>
                <div className="flex items-center gap-2">
                    {getStatusBadge(member.status)}
                    {isAdmin && (
                        <>
                            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                                <Edit className="h-4 w-4 mr-2" />
                                Edit
                            </Button>
                            {isSuperAdmin && member.status !== 'RELEASED' && totalPaid > 0 && (
                                <Button variant="destructive" size="sm" onClick={() => setReleaseOpen(true)}>
                                    Release
                                </Button>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid gap-4 md:grid-cols-3">
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium">Total Paid</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-green-600">{formatCurrency(totalPaid)}</div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium">Outstanding</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-red-600">{formatCurrency(outstanding)}</div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium">Shares</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{member.sharesCount}</div>
                    </CardContent>
                </Card>
            </div>

            <Tabs defaultValue="profile">
                <TabsList>
                    <TabsTrigger value="profile">Profile</TabsTrigger>
                    <TabsTrigger value="contributions">Contributions</TabsTrigger>
                    <TabsTrigger value="loans">Loans</TabsTrigger>
                    <TabsTrigger value="fines">Fines</TabsTrigger>
                    {member.nominees?.length > 0 && <TabsTrigger value="nominees">Nominees</TabsTrigger>}
                </TabsList>

                <TabsContent value="profile" className="space-y-4">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><User className="h-4 w-4" /> Personal Information</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                                <div>
                                    <dt className="text-muted-foreground">English Name</dt>
                                    <dd className="font-medium mt-1">{member.nameEnglish}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Bengali Name</dt>
                                    <dd className="font-medium mt-1">{member.nameBangla}</dd>
                                </div>
                                {member.fatherName && (
                                    <div>
                                        <dt className="text-muted-foreground">Father's Name</dt>
                                        <dd className="font-medium mt-1">{member.fatherName}</dd>
                                    </div>
                                )}
                                {member.motherName && (
                                    <div>
                                        <dt className="text-muted-foreground">Mother's Name</dt>
                                        <dd className="font-medium mt-1">{member.motherName}</dd>
                                    </div>
                                )}
                                {member.dateOfBirth && (
                                    <div>
                                        <dt className="text-muted-foreground flex items-center gap-1"><Calendar className="h-3 w-3" /> Date of Birth</dt>
                                        <dd className="font-medium mt-1">{new Date(member.dateOfBirth).toLocaleDateString()}</dd>
                                    </div>
                                )}
                                {member.profession && (
                                    <div>
                                        <dt className="text-muted-foreground">Profession</dt>
                                        <dd className="font-medium mt-1">{member.profession}</dd>
                                    </div>
                                )}
                                <div>
                                    <dt className="text-muted-foreground flex items-center gap-1"><Phone className="h-3 w-3" /> Mobile</dt>
                                    <dd className="font-medium mt-1">{member.mobile}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground flex items-center gap-1"><Mail className="h-3 w-3" /> Email</dt>
                                    <dd className="font-medium mt-1">{member.email}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Membership Start</dt>
                                    <dd className="font-medium mt-1">{new Date(member.membershipStart).toLocaleDateString()}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Role</dt>
                                    <dd className="mt-1"><Badge>{member.role}</Badge></dd>
                                </div>
                                {member.presentAddress && (
                                    <div className="md:col-span-2">
                                        <dt className="text-muted-foreground flex items-center gap-1"><MapPin className="h-3 w-3" /> Present Address</dt>
                                        <dd className="font-medium mt-1">{member.presentAddress}</dd>
                                    </div>
                                )}
                                {member.permanentAddress && (
                                    <div className="md:col-span-2">
                                        <dt className="text-muted-foreground flex items-center gap-1"><MapPin className="h-3 w-3" /> Permanent Address</dt>
                                        <dd className="font-medium mt-1">{member.permanentAddress}</dd>
                                    </div>
                                )}
                            </dl>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="contributions">
                    <Card>
                        <CardHeader>
                            <CardTitle>Contribution History</CardTitle>
                            <CardDescription>{member.contributions?.length || 0} records</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Month</TableHead>
                                        <TableHead>Due</TableHead>
                                        <TableHead>Paid</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Holder</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {member.contributions?.map((c: any) => (
                                        <TableRow key={c.id}>
                                            <TableCell className="font-medium">{c.cycle?.cycleName}</TableCell>
                                            <TableCell>{formatCurrency(c.amountDue)}</TableCell>
                                            <TableCell>{formatCurrency(c.amountPaid)}</TableCell>
                                            <TableCell>
                                                <Badge variant={
                                                    c.status === 'PAID' || c.status === 'ADVANCE' ? 'default' :
                                                        c.status === 'PARTIAL' || c.status === 'LATE' ? 'secondary' : 'outline'
                                                }>
                                                    {c.status}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>{c.paymentDate ? new Date(c.paymentDate).toLocaleDateString() : '—'}</TableCell>
                                            <TableCell>{c.holder?.holderName || '—'}</TableCell>
                                        </TableRow>
                                    ))}
                                    {!member.contributions?.length && (
                                        <TableRow>
                                            <TableCell colSpan={6} className="text-center text-muted-foreground py-6">
                                                No contribution records
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="loans">
                    <Card>
                        <CardHeader>
                            <CardTitle>Loans</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Amount</TableHead>
                                        <TableHead>Issued</TableHead>
                                        <TableHead>Due</TableHead>
                                        <TableHead>Repaid</TableHead>
                                        <TableHead>Status</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {member.loans?.map((loan: any) => (
                                        <TableRow key={loan.id}>
                                            <TableCell className="font-medium">{formatCurrency(loan.amount)}</TableCell>
                                            <TableCell>{new Date(loan.issuedDate).toLocaleDateString()}</TableCell>
                                            <TableCell>{new Date(loan.dueDate).toLocaleDateString()}</TableCell>
                                            <TableCell>{formatCurrency(loan.amountRepaid)}</TableCell>
                                            <TableCell>
                                                <Badge variant={loan.status === 'REPAID' ? 'default' : loan.status === 'OVERDUE' ? 'destructive' : 'secondary'}>
                                                    {loan.status}
                                                </Badge>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                    {!member.loans?.length && (
                                        <TableRow>
                                            <TableCell colSpan={5} className="text-center text-muted-foreground py-6">
                                                No loan records
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="fines">
                    <Card>
                        <CardHeader>
                            <CardTitle>Fines</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Reason</TableHead>
                                        <TableHead>Amount</TableHead>
                                        <TableHead>Month</TableHead>
                                        <TableHead>Status</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {member.fines?.map((fine: any) => (
                                        <TableRow key={fine.id}>
                                            <TableCell>{fine.fineReason}</TableCell>
                                            <TableCell>{formatCurrency(fine.fineAmount)}</TableCell>
                                            <TableCell>{fine.cycle?.cycleName}</TableCell>
                                            <TableCell>
                                                <Badge variant={fine.status === 'WAIVED' ? 'secondary' : fine.status === 'PAID' ? 'default' : 'destructive'}>
                                                    {fine.status}
                                                </Badge>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                    {!member.fines?.length && (
                                        <TableRow>
                                            <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                                                No fines
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                {member.nominees?.length > 0 && (
                    <TabsContent value="nominees">
                        <Card>
                            <CardHeader><CardTitle>Nominees</CardTitle></CardHeader>
                            <CardContent className="space-y-4">
                                {member.nominees.map((n: any) => (
                                    <div key={n.id} className="rounded-lg border p-4">
                                        <div className="grid grid-cols-2 gap-2 text-sm">
                                            <div><span className="text-muted-foreground">Name: </span>{n.nomineeName}</div>
                                            <div><span className="text-muted-foreground">Relationship: </span>{n.relationship}</div>
                                            <div><span className="text-muted-foreground">Share: </span>{n.sharePercentage}%</div>
                                            {n.mobile && <div><span className="text-muted-foreground">Mobile: </span>{n.mobile}</div>}
                                        </div>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                    </TabsContent>
                )}
            </Tabs>

            {/* Edit Dialog */}
            <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Edit Member</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Name (Bengali)</Label>
                                <Input value={editForm.nameBangla || ''} onChange={(e) => setEditForm({ ...editForm, nameBangla: e.target.value })} />
                            </div>
                            <div className="space-y-2">
                                <Label>Name (English)</Label>
                                <Input value={editForm.nameEnglish || ''} onChange={(e) => setEditForm({ ...editForm, nameEnglish: e.target.value })} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Father's Name</Label>
                                <Input value={editForm.fatherName || ''} onChange={(e) => setEditForm({ ...editForm, fatherName: e.target.value })} />
                            </div>
                            <div className="space-y-2">
                                <Label>Mother's Name</Label>
                                <Input value={editForm.motherName || ''} onChange={(e) => setEditForm({ ...editForm, motherName: e.target.value })} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Mobile</Label>
                                <Input value={editForm.mobile || ''} onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })} />
                            </div>
                            <div className="space-y-2">
                                <Label>Email</Label>
                                <Input type="email" value={editForm.email || ''} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Profession</Label>
                                <Input value={editForm.profession || ''} onChange={(e) => setEditForm({ ...editForm, profession: e.target.value })} />
                            </div>
                            <div className="space-y-2">
                                <Label>Shares</Label>
                                <Select value={editForm.sharesCount || '1'} onValueChange={(v) => setEditForm({ ...editForm, sharesCount: v })}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="1">1 Share</SelectItem>
                                        <SelectItem value="2">2 Shares</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Present Address</Label>
                            <Textarea value={editForm.presentAddress || ''} onChange={(e) => setEditForm({ ...editForm, presentAddress: e.target.value })} />
                        </div>
                        <div className="space-y-2">
                            <Label>Permanent Address</Label>
                            <Textarea value={editForm.permanentAddress || ''} onChange={(e) => setEditForm({ ...editForm, permanentAddress: e.target.value })} />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
                        <Button onClick={handleSave} disabled={saving}>
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Save Changes
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Release Dialog */}
            <Dialog open={releaseOpen} onOpenChange={setReleaseOpen} modal={false}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-destructive">
                            <AlertCircle className="h-5 w-5" />
                            Release Member
                        </DialogTitle>
                        <CardDescription>
                            Releasing a member will return 80% of their total deposit and keep 20% as Synerzy asset.
                            This action cannot be undone.
                        </CardDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-4">
                        <div className="grid grid-cols-2 gap-4 text-sm bg-muted p-4 rounded-lg">
                            <div>
                                <span className="text-muted-foreground block mb-1">Total Deposit</span>
                                <span className="font-semibold text-lg">{formatCurrency(totalPaid)}</span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block mb-1">Return Amount (80%)</span>
                                <span className="font-semibold text-lg text-green-600">{formatCurrency(totalPaid * 0.8)}</span>
                            </div>
                            <div className="col-span-2 border-t pt-2 mt-2">
                                <span className="text-muted-foreground block mb-1">Kept by Synerzy (20%)</span>
                                <span className="font-medium text-amber-600">{formatCurrency(totalPaid * 0.2)}</span>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Pay From (Holder Account)</Label>
                            <Select value={selectedHolderId} onValueChange={setSelectedHolderId}>
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Select an account" />
                                </SelectTrigger>
                                <SelectContent>
                                    {holders.map((h) => (
                                        <SelectItem key={h.id} value={h.id}>
                                            {h.holderName} (Bal: {formatCurrency(h.holderTransactions?.reduce((s: number, tx: any) => s + (tx.direction === 'IN' ? tx.amount : -tx.amount), 0) || 0)})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground pt-1">
                                An organizational expense named <strong>{member.nameEnglish}_release</strong> will be automatically created.
                            </p>
                        </div>
                    </div>

                    <div className="flex justify-end gap-2 mt-4">
                        <Button variant="outline" onClick={() => setReleaseOpen(false)} disabled={releasing}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={handleRelease} disabled={releasing || !selectedHolderId}>
                            {releasing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Confirm Release
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
