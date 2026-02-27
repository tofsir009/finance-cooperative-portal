'use client';

import { useState, useEffect, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
    Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, ArrowLeft, Plus, TrendingUp, TrendingDown, Lock, Edit2, TrendingUp as ReinvestIcon, GitFork } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

interface Holder { id: string; holderCode: string; holderName: string; balance: number }
interface OtherEntity { id: string; name: string; balance: number }
interface Entry { id: string; entryType: string; amount: number; description: string; entryDate: string }

interface ShareholderPayout {
    id: string;
    investorName: string;
    profitShare: number;
}

interface Distribution {
    id: string; distributionMonth: string; totalIncome: number; totalExpenses: number;
    netProfit: number; synerzyShare: number; emergencyFundCut: number; synerzyNetToFund: number;
    distributedAt: string; reinvestedToCapital: boolean;
    shareholderPayouts?: ShareholderPayout[];
}

interface Shareholder {
    id: string;
    investorName: string;
    ownershipPct: number;
    capitalContributed: number;
    totalProfitReceived: number;
    totalLossAbsorbed: number;
}

interface Investment {
    id: string; investmentNumber: string; title: string; description: string;
    category: string; model: string; status: string; totalAssetValue: number;
    synerzyCapital: number; synerzyOwnershipPct: number; startDate: string;
    closeDate: string | null; emergencyFundTotal: number; hasExternalShares: boolean;
    totalIncome: number; totalExpenses: number; netProfitLoss: number;
    lifetimeProfitLoss: number | null;
    funding: { holder: { holderName: string }; amount: number }[];
    shareholders: Shareholder[];
    profitDistributions: Distribution[];
}

const formatCurrency = (n: number) =>
    new Intl.NumberFormat('bn-BD', { style: 'currency', currency: 'BDT', minimumFractionDigits: 0 }).format(n);

const formatDate = (d: string) => new Date(d).toLocaleDateString();
const formatMonth = (d: string) => new Date(d).toLocaleString('en-US', { month: 'long', year: 'numeric' });

// Mirror the close/route.ts formulas exactly for the preview
function computeClosePreview(investment: Investment, salePriceStr: string) {
    const salePrice = parseFloat(salePriceStr) || 0;
    const totalIncome = investment.totalIncome;
    const totalExpenses = investment.totalExpenses;
    const profitLoss = salePrice - investment.totalAssetValue + totalIncome - totalExpenses;
    const synerzyProfit = profitLoss * (investment.synerzyOwnershipPct / 100);
    const emergencyCut = synerzyProfit > 0 ? synerzyProfit * 0.10 : 0;
    const synerzyNet = synerzyProfit - emergencyCut;

    // Per-shareholder breakdown
    const shareholderBreakdown = investment.shareholders.map(sh => {
        const capitalReturn = sh.capitalContributed; // they get their capital back
        const profitShare = profitLoss > 0 ? profitLoss * (sh.ownershipPct / 100) : 0;
        return {
            name: sh.investorName,
            ownershipPct: sh.ownershipPct,
            capitalReturn,
            profitShare,
        };
    });

    return {
        salePrice,
        totalAssetValue: investment.totalAssetValue,
        totalIncome,
        totalExpenses,
        profitLoss,
        synerzyOwnershipPct: investment.synerzyOwnershipPct,
        synerzyProfit,
        emergencyCut,
        synerzyNet,
        shareholderBreakdown,
    };
}

export default function InvestmentDetailPage() {
    const { id } = useParams<{ id: string }>();
    const { data: session } = useSession();
    const router = useRouter();
    const { toast } = useToast();

    const [investment, setInvestment] = useState<Investment | null>(null);
    const [entries, setEntries] = useState<Entry[]>([]);
    const [holders, setHolders] = useState<Holder[]>([]);
    const [otherEntities, setOtherEntities] = useState<OtherEntity[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    // Entry dialog
    const [entryOpen, setEntryOpen] = useState(false);
    const [entryForm, setEntryForm] = useState({ entryType: 'INCOME', amount: '', description: '', entryDate: new Date().toISOString().split('T')[0] });

    // Distribute dialog
    const [distOpen, setDistOpen] = useState(false);
    const [distForm, setDistForm] = useState({ distributionMonth: '', destinationHolderId: '', reinvestSynerzyShare: false, destinationEntityId: '' });

    // Close dialog
    const [closeOpen, setCloseOpen] = useState(false);
    const [closeForm, setCloseForm] = useState({ finalSalePrice: '', closeDate: new Date().toISOString().split('T')[0], destinationHolderId: '' });

    // Edit dialog (SUPER_ADMIN)
    const [editOpen, setEditOpen] = useState(false);
    const [editForm, setEditForm] = useState({ title: '', description: '', category: '', model: '', startDate: '' });

    // Reinvest dialog (SUPER_ADMIN)
    const [reinvestOpen, setReinvestOpen] = useState(false);
    const [reinvestForm, setReinvestForm] = useState({ amount: '', holderId: '', date: new Date().toISOString().split('T')[0], description: '' });

    // Partial Return dialog (SUPER_ADMIN)
    const [partialReturnOpen, setPartialReturnOpen] = useState(false);
    const [partialReturnForm, setPartialReturnForm] = useState({ amount: '', destinationHolderId: '', date: new Date().toISOString().split('T')[0], description: '' });

    const role = session?.user?.role;
    const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
    const isSuperAdmin = role === 'SUPER_ADMIN';
    // Finance admin can add entries and distribute but cannot close
    const isFinanceAdmin = role === 'FINANCE_ADMIN';
    const canEdit = isAdmin || isFinanceAdmin; // can add entries, distribute profit
    const canCreate = isAdmin; // can create new / reinvest capital / follow-on
    // Only super admin can close
    const canClose = isSuperAdmin;
    const othersHolderId = holders.find(h => h.holderCode === 'OTHERS')?.id ?? '';

    const load = async () => {
        try {
            const [invRes, entriesRes, holdersRes, entitiesRes] = await Promise.all([
                fetch('/api/investments'),
                fetch(`/api/investments/${id}/entries`),
                fetch('/api/holders'),
                fetch('/api/holders/others/entities'),
            ]);
            const invData = await invRes.json();
            const entriesData = await entriesRes.json();
            const holdersData = await holdersRes.json();
            const entitiesData = await entitiesRes.json();
            if (invData.success) {
                const inv = invData.data.find((i: Investment) => i.id === id);
                setInvestment(inv || null);
            }
            if (entriesData.success) setEntries(entriesData.data);
            if (holdersData.success) setHolders(holdersData.data);
            if (entitiesData.success) setOtherEntities(entitiesData.data);
        } catch { /* ignore */ }
        finally { setLoading(false); }
    };

    useEffect(() => { load(); }, [id]);

    // Close dialog P&L preview — computed live from sale price input
    const closePreview = useMemo(() => {
        if (!investment || !closeForm.finalSalePrice) return null;
        return computeClosePreview(investment, closeForm.finalSalePrice);
    }, [investment, closeForm.finalSalePrice]);

    const submitEntry = async () => {
        if (!entryForm.amount || !entryForm.description) {
            toast({ title: 'Fill all fields', variant: 'destructive' }); return;
        }
        setSubmitting(true);
        try {
            const res = await fetch(`/api/investments/${id}/entries`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entryForm),
            });
            const data = await res.json();
            if (data.success) { toast({ title: 'Entry recorded' }); setEntryOpen(false); load(); setEntryForm({ entryType: 'INCOME', amount: '', description: '', entryDate: new Date().toISOString().split('T')[0] }); }
            else toast({ title: data.error, variant: 'destructive' });
        } finally { setSubmitting(false); }
    };

    const submitDistribute = async () => {
        if (!distForm.distributionMonth || (!distForm.destinationHolderId && !distForm.reinvestSynerzyShare)) {
            toast({ title: 'Select month and either a holder or enable reinvest', variant: 'destructive' }); return;
        }
        setSubmitting(true);
        try {
            const res = await fetch(`/api/investments/${id}/distribute`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(distForm),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Profit distributed successfully' });
                setDistOpen(false);
                load();
            } else toast({ title: data.error, variant: 'destructive' });
        } finally { setSubmitting(false); }
    };

    const submitClose = async () => {
        if (!closeForm.finalSalePrice || !closeForm.destinationHolderId) {
            toast({ title: 'Fill all fields', variant: 'destructive' }); return;
        }
        if (!confirm('Are you sure you want to close this investment? This cannot be undone.')) return;
        setSubmitting(true);
        try {
            const res = await fetch(`/api/investments/${id}/close`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(closeForm),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Investment closed successfully' });
                setCloseOpen(false);
                load();
            } else toast({ title: data.error, variant: 'destructive' });
        } finally { setSubmitting(false); }
    };

    const submitEdit = async () => {
        if (!editForm.title || !editForm.category) {
            toast({ title: 'Fill required fields', variant: 'destructive' }); return;
        }
        setSubmitting(true);
        try {
            const res = await fetch(`/api/investments/${id}`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editForm),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Investment updated' });
                setEditOpen(false);
                load();
            } else toast({ title: data.error, variant: 'destructive' });
        } finally { setSubmitting(false); }
    };

    const submitReinvest = async () => {
        if (!reinvestForm.amount || !reinvestForm.holderId) {
            toast({ title: 'Fill all fields', variant: 'destructive' }); return;
        }
        setSubmitting(true);
        try {
            const res = await fetch(`/api/investments/${id}/reinvest`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reinvestForm),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Re-investment successful' });
                setReinvestOpen(false);
                setReinvestForm({ amount: '', holderId: '', date: new Date().toISOString().split('T')[0], description: '' });
                load();
            } else toast({ title: data.error, variant: 'destructive' });
        } finally { setSubmitting(false); }
    };

    const submitPartialReturn = async () => {
        if (!partialReturnForm.amount || !partialReturnForm.destinationHolderId) {
            toast({ title: 'Fill all required fields', variant: 'destructive' }); return;
        }
        setSubmitting(true);
        try {
            const res = await fetch(`/api/investments/${id}/partial-return`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
                    amount: partialReturnForm.amount,
                    holderId: partialReturnForm.destinationHolderId,
                    date: partialReturnForm.date,
                    description: partialReturnForm.description
                }),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Partial return successful' });
                setPartialReturnOpen(false);
                setPartialReturnForm({ amount: '', destinationHolderId: '', date: new Date().toISOString().split('T')[0], description: '' });
                load();
            } else toast({ title: data.error, variant: 'destructive' });
        } finally { setSubmitting(false); }
    };

    if (loading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;
    if (!investment) return <div className="text-center py-12 text-muted-foreground">Investment not found</div>;

    const isClosed = investment.status === 'CLOSED';

    // Compute P&L from entries (already available in investment object via API)
    const totalIncome = investment.totalIncome;
    const totalExpenses = investment.totalExpenses;
    const netPnL = investment.netProfitLoss;

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Link href="/investments"><Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-3xl font-bold tracking-tight">{investment.title}</h1>
                            <Badge variant={isClosed ? 'secondary' : 'default'}>{investment.status}</Badge>
                            {isSuperAdmin && !isClosed && (
                                <Button variant="ghost" size="sm" onClick={() => {
                                    setEditForm({
                                        title: investment.title,
                                        description: investment.description || '',
                                        category: investment.category,
                                        model: investment.model,
                                        startDate: new Date(investment.startDate).toISOString().split('T')[0],
                                    });
                                    setEditOpen(true);
                                }}>
                                    <Edit2 className="h-4 w-4" />
                                </Button>
                            )}
                        </div>
                        <p className="text-muted-foreground">{investment.investmentNumber} • {investment.category} • {investment.model}</p>
                    </div>
                </div>
                {canEdit && !isClosed && (
                    <div className="flex gap-2 flex-wrap justify-end">
                        {canCreate && isSuperAdmin && (
                            <Link href={`/investments/new?parentId=${investment.id}&parentTitle=${encodeURIComponent(investment.title)}`}>
                                <Button variant="outline" className="gap-2">
                                    <GitFork className="h-4 w-4" /> Follow-on
                                </Button>
                            </Link>
                        )}
                        {canCreate && isSuperAdmin && (
                            <>
                                <Button variant="outline" className="bg-primary/5 hover:bg-primary/10 text-primary border-primary/20 gap-2" onClick={() => setReinvestOpen(true)}>
                                    <ReinvestIcon className="h-4 w-4" /> Add Capital
                                </Button>
                                {investment.model === 'ONE_TIME' && (
                                    <Button variant="outline" className="text-orange-600 border-orange-200 hover:bg-orange-50 hover:text-orange-700 gap-2" onClick={() => setPartialReturnOpen(true)}>
                                        <TrendingDown className="h-4 w-4" /> Return Capital
                                    </Button>
                                )}
                            </>
                        )}
                        <Button variant="outline" onClick={() => setEntryOpen(true)} className="gap-2">
                            <Plus className="h-4 w-4" /> Add Entry
                        </Button>
                        {investment.model === 'RECURRING' && (
                            <Button variant="outline" onClick={() => setDistOpen(true)}>Distribute Profit</Button>
                        )}
                        {canClose && investment.model === 'ONE_TIME' && (
                            <Button variant="destructive" onClick={() => setCloseOpen(true)} className="gap-2">
                                <Lock className="h-4 w-4" /> Close Investment
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Summary Cards */}
            <div className="grid gap-4 md:grid-cols-4">
                <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Total Asset Value</CardTitle></CardHeader>
                    <CardContent><div className="text-2xl font-bold">{formatCurrency(investment.totalAssetValue)}</div></CardContent>
                </Card>
                <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Synerzy Capital</CardTitle></CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{formatCurrency(investment.synerzyCapital)}</div>
                        <p className="text-xs text-muted-foreground">{investment.synerzyOwnershipPct.toFixed(1)}% ownership</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Net P&L</CardTitle></CardHeader>
                    <CardContent>
                        <div className={`text-2xl font-bold flex items-center gap-1 ${netPnL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {netPnL >= 0 ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
                            {formatCurrency(netPnL)}
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Emergency Fund</CardTitle></CardHeader>
                    <CardContent><div className="text-2xl font-bold">{formatCurrency(investment.emergencyFundTotal)}</div></CardContent>
                </Card>
            </div>

            {/* P&L Summary Strip */}
            <div className={`grid gap-3 ${isClosed ? 'sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-3'}`}>
                <div className="rounded-lg border bg-green-50 dark:bg-green-950/20 p-3">
                    <p className="text-xs text-muted-foreground font-medium">Total Income</p>
                    <p className="mt-1 text-lg font-bold text-green-600">+{formatCurrency(totalIncome)}</p>
                </div>
                <div className="rounded-lg border bg-red-50 dark:bg-red-950/20 p-3">
                    <p className="text-xs text-muted-foreground font-medium">Total Expenses</p>
                    <p className="mt-1 text-lg font-bold text-red-600">−{formatCurrency(totalExpenses)}</p>
                </div>
                <div className={`rounded-lg border p-3 ${netPnL >= 0 ? 'bg-emerald-50 dark:bg-emerald-950/20' : 'bg-rose-50 dark:bg-rose-950/20'}`}>
                    <p className="text-xs text-muted-foreground font-medium">Net P&L (Entries)</p>
                    <p className={`mt-1 text-lg font-bold flex items-center gap-1 ${netPnL >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {netPnL >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                        {netPnL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(netPnL))}
                    </p>
                </div>
                {isClosed && (
                    <>
                        <div className="rounded-lg border bg-muted/50 p-3">
                            <p className="text-xs text-muted-foreground font-medium">Closed On</p>
                            <p className="mt-1 text-lg font-bold">{investment.closeDate ? formatDate(investment.closeDate) : '—'}</p>
                        </div>
                        <div className={`rounded-lg border p-3 ${(investment.lifetimeProfitLoss ?? 0) >= 0 ? 'bg-emerald-50 dark:bg-emerald-950/20' : 'bg-rose-50 dark:bg-rose-950/20'}`}>
                            <p className="text-xs text-muted-foreground font-medium">Lifetime P&L</p>
                            <p className={`mt-1 text-lg font-bold flex items-center gap-1 ${(investment.lifetimeProfitLoss ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {(investment.lifetimeProfitLoss ?? 0) >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                                {(investment.lifetimeProfitLoss ?? 0) >= 0 ? '+' : '−'}{formatCurrency(Math.abs(investment.lifetimeProfitLoss ?? 0))}
                            </p>
                        </div>
                    </>
                )}
            </div>

            <Tabs defaultValue="entries">
                <TabsList>
                    <TabsTrigger value="entries">Income & Expenses</TabsTrigger>
                    <TabsTrigger value="distributions">Distributions</TabsTrigger>
                    <TabsTrigger value="shareholders">Shareholders</TabsTrigger>
                    <TabsTrigger value="funding">Funding</TabsTrigger>
                </TabsList>

                <TabsContent value="entries">
                    <Card>
                        <CardHeader>
                            <CardTitle>Income & Expense Ledger</CardTitle>
                            <CardDescription>All financial entries for this investment</CardDescription>
                        </CardHeader>
                        <CardContent>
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
                                    {entries.map(e => (
                                        <TableRow key={e.id}>
                                            <TableCell>{formatDate(e.entryDate)}</TableCell>
                                            <TableCell>
                                                <Badge variant={e.entryType === 'INCOME' ? 'default' : 'destructive'}>{e.entryType}</Badge>
                                            </TableCell>
                                            <TableCell>{e.description}</TableCell>
                                            <TableCell className={`text-right font-medium ${e.entryType === 'INCOME' ? 'text-green-600' : 'text-red-600'}`}>
                                                {e.entryType === 'INCOME' ? '+' : '-'}{formatCurrency(e.amount)}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                    {entries.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No entries yet</TableCell></TableRow>}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="distributions">
                    <Card>
                        <CardHeader><CardTitle>Profit Distributions</CardTitle></CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Month</TableHead>
                                        <TableHead>Total Income</TableHead>
                                        <TableHead>Total Expenses</TableHead>
                                        <TableHead>Net Profit</TableHead>
                                        <TableHead>Synerzy Net</TableHead>
                                        <TableHead>Emergency Fund</TableHead>
                                        <TableHead>Shareholder Payouts</TableHead>
                                        <TableHead>Notes</TableHead>
                                        <TableHead>Distributed At</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {(investment.profitDistributions || []).map(d => {
                                        const shareholderTotal = (d.shareholderPayouts || []).reduce((s, p) => s + p.profitShare, 0);
                                        return (
                                            <TableRow key={d.id}>
                                                <TableCell>{formatMonth(d.distributionMonth)}</TableCell>
                                                <TableCell className="text-green-600">{formatCurrency(d.totalIncome)}</TableCell>
                                                <TableCell className="text-red-600">{formatCurrency(d.totalExpenses)}</TableCell>
                                                <TableCell className="font-semibold">{formatCurrency(d.netProfit)}</TableCell>
                                                <TableCell>{formatCurrency(d.synerzyNetToFund)}</TableCell>
                                                <TableCell>{formatCurrency(d.emergencyFundCut)}</TableCell>
                                                <TableCell>
                                                    {shareholderTotal > 0 ? (
                                                        <span className="text-blue-600 font-medium">{formatCurrency(shareholderTotal)}</span>
                                                    ) : (
                                                        <span className="text-muted-foreground">—</span>
                                                    )}
                                                </TableCell>
                                                <TableCell>
                                                    {d.reinvestedToCapital && (
                                                        <Badge variant="outline" className="text-xs text-primary border-primary/30">Reinvested</Badge>
                                                    )}
                                                </TableCell>
                                                <TableCell>{formatDate(d.distributedAt)}</TableCell>
                                            </TableRow>
                                        );
                                    })}
                                    {(investment.profitDistributions || []).length === 0 && (
                                        <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground">No distributions yet</TableCell></TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="shareholders">
                    <Card>
                        <CardHeader><CardTitle>Shareholders</CardTitle></CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Name</TableHead>
                                        <TableHead>Capital</TableHead>
                                        <TableHead>Ownership %</TableHead>
                                        <TableHead>Total Profit Received</TableHead>
                                        <TableHead>Loss Absorbed</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {investment.shareholders.map(sh => (
                                        <TableRow key={sh.id}>
                                            <TableCell className="font-medium">{sh.investorName}</TableCell>
                                            <TableCell>{formatCurrency(sh.capitalContributed)}</TableCell>
                                            <TableCell>{sh.ownershipPct.toFixed(1)}%</TableCell>
                                            <TableCell className="text-green-600">{formatCurrency(sh.totalProfitReceived)}</TableCell>
                                            <TableCell className={sh.totalLossAbsorbed > 0 ? 'text-red-600' : 'text-muted-foreground'}>
                                                {sh.totalLossAbsorbed > 0 ? `−${formatCurrency(sh.totalLossAbsorbed)}` : '—'}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                    {investment.shareholders.length === 0 && (
                                        <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Synerzy is sole investor</TableCell></TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="funding">
                    <Card>
                        <CardHeader><CardTitle>Funding Sources</CardTitle></CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Holder</TableHead>
                                        <TableHead className="text-right">Amount</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {investment.funding.map((f, i) => (
                                        <TableRow key={i}>
                                            <TableCell>{f.holder.holderName}</TableCell>
                                            <TableCell className="text-right font-medium">{formatCurrency(f.amount)}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Add Entry Dialog */}
            <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Add Income / Expense Entry</DialogTitle></DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Type</Label>
                            <Select value={entryForm.entryType} onValueChange={v => setEntryForm(p => ({ ...p, entryType: v }))}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="INCOME">Income</SelectItem>
                                    <SelectItem value="EXPENSE">Expense</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Amount (৳)</Label>
                            <Input type="number" value={entryForm.amount} onChange={e => setEntryForm(p => ({ ...p, amount: e.target.value }))} placeholder="0" />
                        </div>
                        <div className="space-y-2">
                            <Label>Description</Label>
                            <Textarea value={entryForm.description} onChange={e => setEntryForm(p => ({ ...p, description: e.target.value }))} placeholder="What is this for?" />
                        </div>
                        <div className="space-y-2">
                            <Label>Date</Label>
                            <Input type="date" value={entryForm.entryDate} onChange={e => setEntryForm(p => ({ ...p, entryDate: e.target.value }))} />
                        </div>
                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={() => setEntryOpen(false)}>Cancel</Button>
                            <Button onClick={submitEntry} disabled={submitting}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Save Entry
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Distribute Profit Dialog */}
            <Dialog open={distOpen} onOpenChange={setDistOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Distribute Monthly Profit</DialogTitle>
                        <DialogDescription>Calculate and distribute profit based on income/expense entries for the selected month.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Distribution Month</Label>
                            <Input type="month" value={distForm.distributionMonth} onChange={e => setDistForm(p => ({ ...p, distributionMonth: e.target.value }))} />
                        </div>
                        <div className="flex items-center justify-between rounded-lg border p-3">
                            <div>
                                <p className="text-sm font-medium">Reinvest Synerzy's Share</p>
                                <p className="text-xs text-muted-foreground">Instead of depositing to a holder, add profit back to this investment's capital</p>
                            </div>
                            <Switch
                                checked={distForm.reinvestSynerzyShare}
                                onCheckedChange={v => setDistForm(p => ({ ...p, reinvestSynerzyShare: v, destinationHolderId: v ? '' : p.destinationHolderId, destinationEntityId: v ? '' : p.destinationEntityId }))}
                            />
                        </div>
                        {!distForm.reinvestSynerzyShare && (
                            <div className="space-y-2">
                                <Label>Deposit to Holder</Label>
                                <Select value={distForm.destinationHolderId} onValueChange={v => setDistForm(p => ({ ...p, destinationHolderId: v, destinationEntityId: '' }))}>
                                    <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                                    <SelectContent>
                                        {holders.map(h => <SelectItem key={h.id} value={h.id}>{h.holderName}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                {distForm.destinationHolderId === othersHolderId && othersHolderId && (
                                    <Select value={distForm.destinationEntityId} onValueChange={v => setDistForm(p => ({ ...p, destinationEntityId: v }))}>
                                        <SelectTrigger><SelectValue placeholder="Select Others entity" /></SelectTrigger>
                                        <SelectContent>
                                            {otherEntities.map(e => <SelectItem key={e.id} value={e.id}>{e.name} ({formatCurrency(e.balance)})</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>
                        )}
                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={() => setDistOpen(false)}>Cancel</Button>
                            <Button onClick={submitDistribute} disabled={submitting}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                                {distForm.reinvestSynerzyShare ? 'Reinvest Profit' : 'Distribute'}
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Close Investment Dialog — improved preview */}
            <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Close Investment</DialogTitle>
                        <DialogDescription>Enter the final sale price. P&L will be calculated and funds returned to the selected holder.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Final Sale Price (৳)</Label>
                            <Input type="number" value={closeForm.finalSalePrice} onChange={e => setCloseForm(p => ({ ...p, finalSalePrice: e.target.value }))} placeholder="0" />
                        </div>
                        <div className="space-y-2">
                            <Label>Close Date</Label>
                            <Input type="date" value={closeForm.closeDate} onChange={e => setCloseForm(p => ({ ...p, closeDate: e.target.value }))} />
                        </div>
                        <div className="space-y-2">
                            <Label>Return Funds to Holder</Label>
                            <Select value={closeForm.destinationHolderId} onValueChange={v => setCloseForm(p => ({ ...p, destinationHolderId: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                                <SelectContent>
                                    {holders.map(h => <SelectItem key={h.id} value={h.id}>{h.holderName}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Detailed P&L preview */}
                        {closePreview && (
                            <div className="rounded-lg border bg-muted/30 p-4 space-y-2 text-sm">
                                <p className="font-semibold text-sm mb-2">Close Preview</p>
                                <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                                    <span className="text-muted-foreground">Asset Value:</span>
                                    <span className="text-right font-mono">{formatCurrency(closePreview.totalAssetValue)}</span>
                                    <span className="text-muted-foreground">Sale Price:</span>
                                    <span className="text-right font-mono">{formatCurrency(closePreview.salePrice)}</span>
                                    <span className="text-muted-foreground">Entry Income:</span>
                                    <span className="text-right font-mono text-green-600">+{formatCurrency(closePreview.totalIncome)}</span>
                                    <span className="text-muted-foreground">Entry Expenses:</span>
                                    <span className="text-right font-mono text-red-600">−{formatCurrency(closePreview.totalExpenses)}</span>
                                    <span className="font-semibold border-t pt-1">Gross P&L:</span>
                                    <span className={`text-right font-mono font-semibold border-t pt-1 ${closePreview.profitLoss >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                        {closePreview.profitLoss >= 0 ? '+' : '−'}{formatCurrency(Math.abs(closePreview.profitLoss))}
                                    </span>
                                    <span className="text-muted-foreground">Synerzy Share ({closePreview.synerzyOwnershipPct.toFixed(1)}%):</span>
                                    <span className={`text-right font-mono ${closePreview.synerzyProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                        {closePreview.synerzyProfit >= 0 ? '+' : '−'}{formatCurrency(Math.abs(closePreview.synerzyProfit))}
                                    </span>
                                    {closePreview.emergencyCut > 0 && (
                                        <>
                                            <span className="text-muted-foreground">Emergency Cut (10%):</span>
                                            <span className="text-right font-mono text-amber-600">−{formatCurrency(closePreview.emergencyCut)}</span>
                                        </>
                                    )}
                                    <span className="font-bold border-t pt-1">Synerzy Net to Fund:</span>
                                    <span className={`text-right font-mono font-bold border-t pt-1 ${closePreview.synerzyNet >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                        {closePreview.synerzyNet >= 0 ? '+' : '−'}{formatCurrency(Math.abs(closePreview.synerzyNet))}
                                    </span>
                                </div>

                                {/* Per-shareholder breakdown */}
                                {closePreview.shareholderBreakdown.length > 0 && (
                                    <div className="mt-3 pt-3 border-t">
                                        <p className="font-semibold text-xs mb-2 text-muted-foreground uppercase tracking-wide">External Shareholders</p>
                                        <table className="w-full text-xs">
                                            <thead>
                                                <tr className="text-muted-foreground">
                                                    <th className="text-left pb-1">Name</th>
                                                    <th className="text-right pb-1">Own%</th>
                                                    <th className="text-right pb-1">Capital Return</th>
                                                    <th className="text-right pb-1">Profit Share</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {closePreview.shareholderBreakdown.map((sh, i) => (
                                                    <tr key={i}>
                                                        <td className="py-0.5">{sh.name}</td>
                                                        <td className="text-right py-0.5">{sh.ownershipPct.toFixed(1)}%</td>
                                                        <td className="text-right py-0.5 font-mono">{formatCurrency(sh.capitalReturn)}</td>
                                                        <td className={`text-right py-0.5 font-mono ${sh.profitShare >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                                            {sh.profitShare >= 0 ? '+' : '−'}{formatCurrency(Math.abs(sh.profitShare))}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={() => setCloseOpen(false)}>Cancel</Button>
                            <Button variant="destructive" onClick={submitClose} disabled={submitting}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Close Investment
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Edit Investment Dialog */}
            <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Edit Investment</DialogTitle></DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Title *</Label>
                            <Input value={editForm.title} onChange={e => setEditForm(p => ({ ...p, title: e.target.value }))} />
                        </div>
                        <div className="space-y-2">
                            <Label>Description</Label>
                            <Textarea value={editForm.description} onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))} />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Category</Label>
                                <Select value={editForm.category} onValueChange={v => setEditForm(p => ({ ...p, category: v }))}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {['LAND', 'PRODUCT', 'SHOP', 'SERVICE', 'OTHER'].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Model</Label>
                                <Select value={editForm.model} onValueChange={v => setEditForm(p => ({ ...p, model: v }))}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ONE_TIME">One-Time</SelectItem>
                                        <SelectItem value="RECURRING">Recurring</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Start Date</Label>
                            <Input type="date" value={editForm.startDate} onChange={e => setEditForm(p => ({ ...p, startDate: e.target.value }))} />
                        </div>
                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
                            <Button onClick={submitEdit} disabled={submitting}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Save Changes
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Re-invest Dialog */}
            <Dialog open={reinvestOpen} onOpenChange={setReinvestOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Re-invest Capital</DialogTitle>
                        <DialogDescription>Add more funds to this active investment.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Amount (৳) *</Label>
                            <Input type="number" value={reinvestForm.amount} onChange={e => setReinvestForm(p => ({ ...p, amount: e.target.value }))} placeholder="0" />
                        </div>
                        <div className="space-y-2">
                            <Label>Fund from Holder *</Label>
                            <Select value={reinvestForm.holderId} onValueChange={v => setReinvestForm(p => ({ ...p, holderId: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                                <SelectContent>
                                    {holders.map(h => <SelectItem key={h.id} value={h.id}>{h.holderName} ({formatCurrency(h.balance)})</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Date</Label>
                            <Input type="date" value={reinvestForm.date} onChange={e => setReinvestForm(p => ({ ...p, date: e.target.value }))} />
                        </div>
                        <div className="space-y-2">
                            <Label>Description</Label>
                            <Input value={reinvestForm.description} onChange={e => setReinvestForm(p => ({ ...p, description: e.target.value }))} placeholder="E.g., Second phase funding" />
                        </div>
                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={() => setReinvestOpen(false)}>Cancel</Button>
                            <Button onClick={submitReinvest} disabled={submitting}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Process Re-investment
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Partial Return Dialog */}
            <Dialog open={partialReturnOpen} onOpenChange={setPartialReturnOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Return Capital Strategically</DialogTitle>
                        <DialogDescription>Withdraw invested capital to a holder without fully closing the investment.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label>Amount (৳) *</Label>
                            <Input type="number" value={partialReturnForm.amount} onChange={e => setPartialReturnForm(p => ({ ...p, amount: e.target.value }))} placeholder="0" />
                        </div>
                        <div className="space-y-2">
                            <Label>Return Funds to Holder *</Label>
                            <Select value={partialReturnForm.destinationHolderId} onValueChange={v => setPartialReturnForm(p => ({ ...p, destinationHolderId: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                                <SelectContent>
                                    {holders.map(h => <SelectItem key={h.id} value={h.id}>{h.holderName}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Date</Label>
                            <Input type="date" value={partialReturnForm.date} onChange={e => setPartialReturnForm(p => ({ ...p, date: e.target.value }))} />
                        </div>
                        <div className="space-y-2">
                            <Label>Description</Label>
                            <Input value={partialReturnForm.description} onChange={e => setPartialReturnForm(p => ({ ...p, description: e.target.value }))} placeholder="E.g., Early capital return" />
                        </div>
                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={() => setPartialReturnOpen(false)}>Cancel</Button>
                            <Button onClick={submitPartialReturn} disabled={submitting}>
                                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Process Return
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
