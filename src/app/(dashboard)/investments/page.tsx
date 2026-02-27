'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TrendingUp, TrendingDown, Plus, Loader2, Eye } from 'lucide-react';
import Link from 'next/link';

interface Investment {
  id: string;
  investmentNumber: string;
  title: string;
  category: string;
  model: string;
  status: string;
  totalAssetValue: number;
  synerzyCapital: number;
  synerzyOwnershipPct: number;
  startDate: Date;
  hasExternalShares: boolean;
  netProfitLoss: number;
  lifetimeProfitLoss?: number | null;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('bn-BD', {
    style: 'currency',
    currency: 'BDT',
    minimumFractionDigits: 0,
  }).format(amount);
};

const getStatusBadge = (status: string) => {
  return <Badge variant={status === 'ACTIVE' ? 'default' : 'secondary'}>{status}</Badge>;
};

const getCategoryBadge = (category: string) => {
  const colors: Record<string, string> = {
    LAND: 'bg-amber-100 text-amber-800',
    PRODUCT: 'bg-blue-100 text-blue-800',
    SHOP: 'bg-green-100 text-green-800',
    SERVICE: 'bg-purple-100 text-purple-800',
    OTHER: 'bg-gray-100 text-gray-800',
  };
  return (
    <span className={`px-2 py-1 rounded-full text-xs font-medium ${colors[category] || colors.OTHER}`}>
      {category}
    </span>
  );
};

function PLCell({ investment }: { investment: Investment }) {
  // CLOSED: show lifetimeProfitLoss; ACTIVE: show netProfitLoss (unrealized)
  const value = investment.status === 'CLOSED'
    ? (investment.lifetimeProfitLoss ?? null)
    : investment.netProfitLoss;

  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">—</span>;
  }

  if (value === 0) {
    return <span className="text-muted-foreground tabular-nums">—</span>;
  }

  const isPositive = value > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums text-sm ${isPositive ? 'text-green-600' : 'text-red-600'}`}>
      {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
      {isPositive ? '+' : '−'}{formatCurrency(Math.abs(value))}
    </span>
  );
}

export default function InvestmentsPage() {
  const { data: session } = useSession();
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [loading, setLoading] = useState(true);

  const isAdmin = session?.user?.role === 'ADMIN' || session?.user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    fetchInvestments();
  }, []);

  const fetchInvestments = async () => {
    try {
      const res = await fetch('/api/investments');
      const data = await res.json();
      if (data.success) setInvestments(data.data);
    } catch (error) {
      console.error('Failed to fetch investments:', error);
    } finally {
      setLoading(false);
    }
  };

  const activeInvestments = investments.filter((i) => i.status === 'ACTIVE');
  const totalInvested = activeInvestments.reduce((sum, i) => sum + i.totalAssetValue, 0);
  const totalUnrealizedPL = activeInvestments.reduce((sum, i) => sum + (i.netProfitLoss ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Investments</h1>
          <p className="text-muted-foreground">
            Manage one-time and recurring investments
          </p>
        </div>
        {isAdmin && (
          <Link href="/investments/new">
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              New Investment
            </Button>
          </Link>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Investments</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{activeInvestments.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Asset Value</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalInvested)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Synerzy Capital</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(activeInvestments.reduce((sum, i) => sum + i.synerzyCapital, 0))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Unrealized P&L</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold flex items-center gap-1 ${totalUnrealizedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {totalUnrealizedPL >= 0 ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
              {totalUnrealizedPL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(totalUnrealizedPL))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Investments</CardTitle>
          <CardDescription>Click to view investment details</CardDescription>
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
                  <TableHead>ID</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Asset Value</TableHead>
                  <TableHead>Synerzy %</TableHead>
                  <TableHead>Net P&L</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {investments.map((investment) => (
                  <TableRow key={investment.id}>
                    <TableCell className="font-mono text-sm">{investment.investmentNumber}</TableCell>
                    <TableCell className="font-medium">{investment.title}</TableCell>
                    <TableCell>{getCategoryBadge(investment.category)}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{investment.model}</Badge>
                    </TableCell>
                    <TableCell>{formatCurrency(investment.totalAssetValue)}</TableCell>
                    <TableCell>{investment.synerzyOwnershipPct.toFixed(1)}%</TableCell>
                    <TableCell>
                      <PLCell investment={investment} />
                    </TableCell>
                    <TableCell>{getStatusBadge(investment.status)}</TableCell>
                    <TableCell className="text-right">
                      <Link href={`/investments/${investment.id}`}>
                        <Button variant="ghost" size="icon">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                    </TableCell>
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
