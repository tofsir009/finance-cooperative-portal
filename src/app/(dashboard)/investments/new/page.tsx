'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
import { Switch } from '@/components/ui/switch';
import { Loader2, Plus, Trash2, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

interface Holder {
    id: string;
    holderCode: string;
    holderName: string;
    balance: number;
}

interface FundingEntry {
    holderId: string;
    amount: string;
    entityId?: string;
}

interface OtherEntity {
    id: string;
    name: string;
    balance: number;
}

interface ShareholderEntry {
    name: string;
    capital: string;
    type: 'MEMBER' | 'EXTERNAL';
}

const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('bn-BD', { style: 'currency', currency: 'BDT', minimumFractionDigits: 0 }).format(amount);

export default function NewInvestmentPage() {
    const { data: session } = useSession();
    const router = useRouter();
    const searchParams = useSearchParams();
    const parentId = searchParams.get('parentId');
    const parentTitle = searchParams.get('parentTitle');
    const { toast } = useToast();
    const [holders, setHolders] = useState<Holder[]>([]);
    const [otherEntities, setOtherEntities] = useState<OtherEntity[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    const [form, setForm] = useState({
        title: '',
        description: '',
        category: '',
        model: '',
        totalAssetValue: '',
        synerzyCapital: '',
        startDate: new Date().toISOString().split('T')[0],
    });

    const [fundings, setFundings] = useState<FundingEntry[]>([{ holderId: '', amount: '' }]);
    const [hasExternalShares, setHasExternalShares] = useState(false);
    const [shareholders, setShareholders] = useState<ShareholderEntry[]>([{ name: '', capital: '', type: 'EXTERNAL' }]);

    const isAdmin = session?.user?.role === 'ADMIN' || session?.user?.role === 'SUPER_ADMIN';
    const othersHolderId = holders.find(h => h.holderCode === 'OTHERS')?.id ?? '';

    useEffect(() => {
        Promise.all([
            fetch('/api/holders').then(r => r.json()),
            fetch('/api/holders/others/entities').then(r => r.json()),
        ]).then(([holdersData, entitiesData]) => {
            if (holdersData.success) setHolders(holdersData.data);
            if (entitiesData.success) setOtherEntities(entitiesData.data);
        }).finally(() => setLoading(false));
    }, []);

    const totalFunding = fundings.reduce((s, f) => s + (parseFloat(f.amount) || 0), 0);
    const totalShareholder = hasExternalShares ? shareholders.reduce((s, sh) => s + (parseFloat(sh.capital) || 0), 0) : 0;
    const synerzyCapitalCalc = totalFunding;
    const totalAsset = totalFunding + totalShareholder;

    const handleSubmit = async () => {
        if (!form.title || !form.category || !form.model || !form.startDate) {
            toast({ title: 'Fill all required fields', variant: 'destructive' });
            return;
        }
        const validFundings = fundings.filter(f => f.holderId && parseFloat(f.amount) > 0);
        if (validFundings.length === 0) {
            toast({ title: 'Add at least one funding source', variant: 'destructive' });
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch('/api/investments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...form,
                    totalAssetValue: totalAsset || parseFloat(form.totalAssetValue),
                    synerzyCapital: synerzyCapitalCalc,
                    holderFundings: validFundings.map(f => ({ holderId: f.holderId, amount: parseFloat(f.amount), entityId: f.entityId || null })),
                    shareholders: hasExternalShares
                        ? shareholders.filter(s => s.name && parseFloat(s.capital) > 0).map(s => ({
                            name: s.name,
                            capital: parseFloat(s.capital),
                            type: s.type,
                        }))
                        : [],
                    parentInvestmentId: parentId || null,
                }),
            });
            const data = await res.json();
            if (data.success) {
                toast({ title: 'Investment created successfully' });
                router.push('/investments');
            } else {
                toast({ title: data.error || 'Failed to create investment', variant: 'destructive' });
            }
        } catch {
            toast({ title: 'Failed to create investment', variant: 'destructive' });
        } finally {
            setSubmitting(false);
        }
    };

    if (!isAdmin) {
        return <div className="text-center py-12 text-muted-foreground">Access denied</div>;
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center gap-4">
                <Link href="/investments">
                    <Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button>
                </Link>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">
                        {parentId ? 'Follow-on Investment' : 'New Investment'}
                    </h1>
                    <p className="text-muted-foreground">
                        {parentId ? `Linked to: ${parentTitle || parentId}` : 'Record a new investment'}
                    </p>
                </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                {/* Basic Info */}
                <Card>
                    <CardHeader><CardTitle>Basic Information</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label>Title *</Label>
                            <Input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Investment title" />
                        </div>
                        <div className="space-y-2">
                            <Label>Description</Label>
                            <Textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Optional description" />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label>Category *</Label>
                                <Select value={form.category} onValueChange={v => setForm(p => ({ ...p, category: v }))}>
                                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                                    <SelectContent>
                                        {['LAND', 'PRODUCT', 'SHOP', 'SERVICE', 'OTHER'].map(c => (
                                            <SelectItem key={c} value={c}>{c}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Model *</Label>
                                <Select value={form.model} onValueChange={v => setForm(p => ({ ...p, model: v }))}>
                                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ONE_TIME">One-Time</SelectItem>
                                        <SelectItem value="RECURRING">Recurring (Monthly)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Start Date *</Label>
                            <Input type="date" value={form.startDate} onChange={e => setForm(p => ({ ...p, startDate: e.target.value }))} />
                        </div>
                    </CardContent>
                </Card>

                {/* Funding Sources */}
                <Card>
                    <CardHeader>
                        <CardTitle>Funding Sources</CardTitle>
                        <CardDescription>Select holders and amounts to deduct</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {loading ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                            fundings.map((f, idx) => (
                                <div key={idx} className="space-y-2">
                                    <div className="flex gap-2 items-end">
                                        <div className="flex-1 space-y-2">
                                            <Label>Holder</Label>
                                            <Select value={f.holderId} onValueChange={v => setFundings(p => p.map((x, i) => i === idx ? { ...x, holderId: v, entityId: '' } : x))}>
                                                <SelectTrigger><SelectValue placeholder="Select holder" /></SelectTrigger>
                                                <SelectContent>
                                                    {holders.map(h => (
                                                        <SelectItem key={h.id} value={h.id}>{h.holderName} ({formatCurrency(h.balance)})</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="w-32 space-y-2">
                                            <Label>Amount</Label>
                                            <Input type="number" placeholder="0" value={f.amount} onChange={e => setFundings(p => p.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))} />
                                        </div>
                                        {fundings.length > 1 && (
                                            <Button variant="ghost" size="icon" onClick={() => setFundings(p => p.filter((_, i) => i !== idx))}>
                                                <Trash2 className="h-4 w-4 text-red-500" />
                                            </Button>
                                        )}
                                    </div>
                                    {f.holderId === othersHolderId && othersHolderId && (
                                        <Select value={f.entityId || ''} onValueChange={v => setFundings(p => p.map((x, i) => i === idx ? { ...x, entityId: v } : x))}>
                                            <SelectTrigger><SelectValue placeholder="Select Others entity" /></SelectTrigger>
                                            <SelectContent>
                                                {otherEntities.map(e => (
                                                    <SelectItem key={e.id} value={e.id}>{e.name} ({formatCurrency(e.balance)})</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                            ))
                        )}
                        <Button variant="outline" size="sm" className="gap-2" onClick={() => setFundings(p => [...p, { holderId: '', amount: '' }])}>
                            <Plus className="h-3 w-3" /> Add Source
                        </Button>

                        <div className="rounded-lg bg-muted p-3 space-y-1 text-sm">
                            <div className="flex justify-between"><span>Synerzy Capital:</span><span className="font-semibold">{formatCurrency(synerzyCapitalCalc)}</span></div>
                            {hasExternalShares && <div className="flex justify-between"><span>External Shareholders:</span><span className="font-semibold">{formatCurrency(totalShareholder)}</span></div>}
                            <div className="flex justify-between font-bold border-t pt-1 mt-1"><span>Total Asset Value:</span><span>{formatCurrency(totalAsset || 0)}</span></div>
                            {totalAsset > 0 && <div className="flex justify-between text-muted-foreground"><span>Synerzy Ownership:</span><span>{((synerzyCapitalCalc / totalAsset) * 100).toFixed(1)}%</span></div>}
                        </div>
                    </CardContent>
                </Card>

                {/* External Shareholders */}
                <Card className="lg:col-span-2">
                    <CardHeader>
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle>External Shareholders</CardTitle>
                                <CardDescription>Toggle if external parties co-invest</CardDescription>
                            </div>
                            <Switch checked={hasExternalShares} onCheckedChange={setHasExternalShares} />
                        </div>
                    </CardHeader>
                    {hasExternalShares && (
                        <CardContent className="space-y-4">
                            {shareholders.map((sh, idx) => (
                                <div key={idx} className="flex gap-2 items-end">
                                    <div className="flex-1 space-y-2">
                                        <Label>Name</Label>
                                        <Input value={sh.name} onChange={e => setShareholders(p => p.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} placeholder="Shareholder name" />
                                    </div>
                                    <div className="w-36 space-y-2">
                                        <Label>Capital (৳)</Label>
                                        <Input type="number" value={sh.capital} onChange={e => setShareholders(p => p.map((x, i) => i === idx ? { ...x, capital: e.target.value } : x))} placeholder="0" />
                                    </div>
                                    <div className="w-32 space-y-2">
                                        <Label>Type</Label>
                                        <Select value={sh.type} onValueChange={v => setShareholders(p => p.map((x, i) => i === idx ? { ...x, type: v as 'MEMBER' | 'EXTERNAL' } : x))}>
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="EXTERNAL">External</SelectItem>
                                                <SelectItem value="MEMBER">Member</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    {shareholders.length > 1 && (
                                        <Button variant="ghost" size="icon" onClick={() => setShareholders(p => p.filter((_, i) => i !== idx))}>
                                            <Trash2 className="h-4 w-4 text-red-500" />
                                        </Button>
                                    )}
                                </div>
                            ))}
                            <Button variant="outline" size="sm" className="gap-2" onClick={() => setShareholders(p => [...p, { name: '', capital: '', type: 'EXTERNAL' }])}>
                                <Plus className="h-3 w-3" /> Add Shareholder
                            </Button>
                        </CardContent>
                    )}
                </Card>
            </div>

            <div className="flex justify-end gap-4">
                <Link href="/investments">
                    <Button variant="outline">Cancel</Button>
                </Link>
                <Button onClick={handleSubmit} disabled={submitting} className="gap-2">
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create Investment
                </Button>
            </div>
        </div>
    );
}
