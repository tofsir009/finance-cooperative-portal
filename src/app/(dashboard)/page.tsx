'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Wallet,
  Users,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  CreditCard,
  AlertTriangle,
  Building2,
  HandCoins,
  MessageSquare,
  Vote,
  ChevronRight,
  CircleDollarSign,
  Activity,
  ExternalLink,
  BarChart3,
} from 'lucide-react';
import Link from 'next/link';

// ─── Types ────────────────────────────────────────────────────────────────────

interface HolderBalance {
  id: string;
  code: string;
  name: string;
  type: string;
  balance: number;
}

interface RecentTransaction {
  id: string;
  type: string;
  amount: number;
  description: string;
  date: string;
  holder: string;
}

interface CurrentCycle {
  id: string;
  name: string;
  expected: number;
  collected: number;
}

interface MemberDueItem {
  id: string;
  memberId: string;
  nameEnglish: string;
  status: string;
  dueAmount: number;
}

interface InvestmentItem {
  id: string;
  investmentNumber: string;
  title: string;
  category: string;
  totalAssetValue: number;
  synerzyCapital: number;
  startDate: string;
  status: string;
}

interface InvestmentWithPL {
  id: string;
  investmentNumber: string;
  title: string;
  category: string;
  totalAssetValue: number;
  synerzyCapital: number;
  synerzyOwnershipPct: number;
  startDate: string;
  status: string;
  totalIncome: number;
  totalExpenses: number;
  netProfitLoss: number;
  plPct: number;
}

interface ClosedInvestment {
  id: string;
  investmentNumber: string;
  title: string;
  synerzyCapital: number;
  lifetimeProfitLoss: number | null;
  closeDate: string | null;
}

interface DashboardData {
  totalBalance: number;
  holderBalances: HolderBalance[];
  memberCount: number;
  activeInvestmentsCount: number;
  totalInvested: number;
  investmentsList: InvestmentItem[];
  investmentsWithPL: InvestmentWithPL[];
  closedInvestments: ClosedInvestment[];
  totalUnrealizedPL: number;
  totalRealizedPL: number;
  emergencyFund: number;
  totalLiquidFund: number;
  totalDueAmount: number;
  memberDueList: MemberDueItem[];
  activeLoansCount: number;
  totalLoanOutstanding: number;
  currentCycle: CurrentCycle | null;
  recentTransactions: RecentTransaction[];
}

interface MemberSummary {
  memberId: string;
  nameEnglish: string;
  sharesCount: number;
  status: string;
  totalContributed: number;
  totalDue: number;
  outstandingContributions: number;
  finesOutstanding: number;
  activeLoans: { id: string; amount: number; repaid: number; dueDate: string; outstanding: number }[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatCurrency = (amount: number) => {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.abs(amount));
  return `৳${formatted}`;
};

const txTypeLabel: Record<string, string> = {
  CONTRIBUTION_IN: 'Contribution',
  EXTRA_PAYMENT_IN: 'Extra Payment',
  TRANSFER_IN: 'Transfer In',
  TRANSFER_OUT: 'Transfer Out',
  INVESTMENT_OUT: 'Investment',
  INVESTMENT_RETURN_IN: 'Return',
  RECURRING_PROFIT_IN: 'Profit',
  EXPENSE_OUT: 'Expense',
  LOAN_OUT: 'Loan',
  LOAN_REPAYMENT_IN: 'Repayment',
  EMERGENCY_FUND_OUT: 'Emergency',
};

const statusColors: Record<string, string> = {
  ACTIVE: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
  LATE: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400',
  WARNED: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
  RESTRICTED: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  CANCELLED: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${statusColors[status] ?? 'bg-gray-100 text-gray-800'}`}>
      {status}
    </span>
  );
}

// P&L value display helper
function PLValue({ value, showPct, pct }: { value: number; showPct?: boolean; pct?: number }) {
  const isPositive = value >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${isPositive ? 'text-green-600' : 'text-red-600'}`}>
      {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
      {isPositive ? '+' : '−'}{formatCurrency(Math.abs(value))}
      {showPct && pct !== undefined && (
        <span className="ml-1 text-xs opacity-75">({isPositive ? '+' : ''}{pct.toFixed(1)}%)</span>
      )}
    </span>
  );
}

// ─── Clickable Stat Card ──────────────────────────────────────────────────────

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  onClick?: () => void;
  valueClass?: string;
  iconBg?: string;
  badge?: string;
}

function StatCard({ title, value, subtitle, icon, onClick, valueClass, iconBg, badge }: StatCardProps) {
  return (
    <Card
      className={`relative overflow-hidden transition-all duration-150 ${onClick ? 'cursor-pointer hover:shadow-md hover:ring-2 hover:ring-primary/25 active:scale-[0.98]' : ''}`}
      onClick={onClick}
    >
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className={`rounded-full p-1.5 ${iconBg ?? 'bg-muted'}`}>
          {icon}
        </div>
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold tracking-tight ${valueClass ?? ''}`}>
          {value}
        </div>
        {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
        {badge && onClick && (
          <span className="mt-1.5 inline-flex items-center gap-0.5 text-xs font-medium text-primary">
            {badge} <ChevronRight className="h-3 w-3" />
          </span>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [memberSummary, setMemberSummary] = useState<MemberSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [dueSheetOpen, setDueSheetOpen] = useState(false);
  const [investSheetOpen, setInvestSheetOpen] = useState(false);
  const [plSheetOpen, setPlSheetOpen] = useState(false);

  const role = session?.user?.role ?? 'MEMBER';
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'FINANCE_ADMIN';
  const isMember = role === 'MEMBER';

  const fetchData = useCallback(async () => {
    try {
      const reqs: Promise<Response>[] = [fetch('/api/dashboard')];
      if (isMember && session?.user?.id) {
        reqs.push(fetch(`/api/dashboard/member/${session.user.id}`));
      }
      const responses = await Promise.all(reqs);
      const [dashRes, memberRes] = await Promise.all(responses.map((r) => r.json()));
      if (dashRes.success) setData(dashRes.data);
      if (memberRes?.success) setMemberSummary(memberRes.data);
    } catch (err) {
      console.error('Dashboard fetch error', err);
    } finally {
      setLoading(false);
    }
  }, [isMember, session?.user?.id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const totalBalance = data?.totalBalance ?? 0;
  const holderBalances = data?.holderBalances ?? [];
  const recentTransactions = data?.recentTransactions ?? [];
  const currentCycle = data?.currentCycle;
  const collectedPct = currentCycle?.expected
    ? Math.min(100, Math.round((currentCycle.collected / currentCycle.expected) * 100))
    : 0;

  const totalUnrealizedPL = data?.totalUnrealizedPL ?? 0;
  const totalRealizedPL = data?.totalRealizedPL ?? 0;
  const combinedPL = totalUnrealizedPL + totalRealizedPL;
  const investmentsWithPL = data?.investmentsWithPL ?? [];
  const closedInvestments = data?.closedInvestments ?? [];

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">
            Welcome back,{' '}
            <span className="font-medium text-foreground">{session?.user?.name}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Link href="/add-money">
              <Button className="gap-2">
                <CreditCard className="h-4 w-4" />
                Add Money
              </Button>
            </Link>
          )}
          {isMember && (
            <Link href="/add-money">
              <Button variant="outline" className="gap-2">
                <CreditCard className="h-4 w-4" />
                Request Payment
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* ── Member Personal Summary (MEMBER role only) ── */}
      {isMember && memberSummary && (
        <div className="rounded-xl border bg-gradient-to-br from-primary/5 via-background to-primary/10 p-5">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            <h2 className="font-semibold">My Financial Summary</h2>
            <Badge variant="outline" className="ml-auto font-mono text-xs">{memberSummary.memberId}</Badge>
            <StatusBadge status={memberSummary.status} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border bg-background/70 p-3 backdrop-blur-sm">
              <p className="text-xs text-muted-foreground">Total Contributed</p>
              <p className="mt-1 text-xl font-bold text-green-600">{formatCurrency(memberSummary.totalContributed)}</p>
            </div>
            <div className="rounded-lg border bg-background/70 p-3 backdrop-blur-sm">
              <p className="text-xs text-muted-foreground">Due Amount</p>
              <p className={`mt-1 text-xl font-bold ${memberSummary.outstandingContributions > 0 ? 'text-red-600' : 'text-muted-foreground'}`}>
                {formatCurrency(memberSummary.outstandingContributions)}
              </p>
              {memberSummary.outstandingContributions > 0 && (
                <p className="mt-0.5 text-xs text-red-500">Payment overdue</p>
              )}
            </div>
            <div className="rounded-lg border bg-background/70 p-3 backdrop-blur-sm">
              <p className="text-xs text-muted-foreground">Active Loans</p>
              {memberSummary.activeLoans.length === 0 ? (
                <p className="mt-1 text-xl font-bold text-muted-foreground">None</p>
              ) : (
                <>
                  <p className="mt-1 text-xl font-bold text-orange-600">
                    {formatCurrency(memberSummary.activeLoans.reduce((s, l) => s + l.outstanding, 0))}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{memberSummary.activeLoans.length} loan(s)</p>
                </>
              )}
            </div>
            <div className="rounded-lg border bg-background/70 p-3 backdrop-blur-sm">
              <p className="text-xs text-muted-foreground">Shares Held</p>
              <p className="mt-1 text-xl font-bold">{memberSummary.sharesCount}</p>
              {memberSummary.finesOutstanding > 0 && (
                <p className="mt-0.5 text-xs text-red-500">Fine: {formatCurrency(memberSummary.finesOutstanding)}</p>
              )}
            </div>
          </div>

          {/* Quick action buttons */}
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/add-money">
              <Button size="sm" variant="default" className="gap-1.5 text-xs">
                <CreditCard className="h-3.5 w-3.5" />
                Request Payment
              </Button>
            </Link>
            <Link href="/discussions">
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <MessageSquare className="h-3.5 w-3.5" />
                Discussions
              </Button>
            </Link>
            <Link href="/polls">
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <Vote className="h-3.5 w-3.5" />
                Polls
              </Button>
            </Link>
            <Link href="/loans">
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <HandCoins className="h-3.5 w-3.5" />
                Loan Request
              </Button>
            </Link>
            <Link href="/members">
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <Users className="h-3.5 w-3.5" />
                Members
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* ── Stat Cards (7 cards) ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard
          title="Total Liquid Fund"
          value={formatCurrency(data?.totalLiquidFund ?? 0)}
          subtitle="All Holders + Emergency Fund"
          icon={<Wallet className="h-4 w-4 text-blue-600" />}
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="Holder Balances"
          value={formatCurrency(totalBalance)}
          subtitle={`${holderBalances.length} holder${holderBalances.length !== 1 ? 's' : ''}`}
          icon={<Building2 className="h-4 w-4 text-slate-600" />}
          iconBg="bg-slate-50 dark:bg-slate-950/40"
        />
        <StatCard
          title="Members"
          value={String(data?.memberCount ?? 0)}
          subtitle="Total registered"
          icon={<Users className="h-4 w-4 text-violet-600" />}
          iconBg="bg-violet-50 dark:bg-violet-950/40"
          onClick={() => router.push('/members')}
          badge="View all"
        />
        <StatCard
          title="Investments"
          value={String(data?.activeInvestmentsCount ?? 0)}
          subtitle={`${formatCurrency(data?.totalInvested ?? 0)} deployed`}
          icon={<TrendingUp className="h-4 w-4 text-emerald-600" />}
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
          onClick={() => setInvestSheetOpen(true)}
          badge="View details"
        />
        <StatCard
          title="Emergency Fund"
          value={formatCurrency(data?.emergencyFund ?? 0)}
          subtitle="10% from profits"
          icon={<ShieldCheck className="h-4 w-4 text-amber-600" />}
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="Total Due"
          value={formatCurrency(data?.totalDueAmount ?? 0)}
          subtitle={`${data?.memberDueList?.length ?? 0} member${(data?.memberDueList?.length ?? 0) !== 1 ? 's' : ''} pending`}
          icon={<AlertTriangle className="h-4 w-4 text-red-600" />}
          iconBg="bg-red-50 dark:bg-red-950/40"
          valueClass={(data?.totalDueAmount ?? 0) > 0 ? 'text-red-600' : ''}
          onClick={(data?.totalDueAmount ?? 0) > 0 ? () => setDueSheetOpen(true) : undefined}
          badge={(data?.totalDueAmount ?? 0) > 0 ? 'View breakdown' : undefined}
        />
        <StatCard
          title="Active Loans"
          value={String(data?.activeLoansCount ?? 0)}
          subtitle={`${formatCurrency(data?.totalLoanOutstanding ?? 0)} outstanding`}
          icon={<HandCoins className="h-4 w-4 text-orange-600" />}
          iconBg="bg-orange-50 dark:bg-orange-950/40"
          onClick={() => router.push('/loans')}
          badge="View loans"
        />
        {/* Investment P&L Card */}
        <Card
          className="relative overflow-hidden transition-all duration-150 cursor-pointer hover:shadow-md hover:ring-2 hover:ring-primary/25 active:scale-[0.98] sm:col-span-2"
          onClick={() => setPlSheetOpen(true)}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Investment P&L</CardTitle>
            <div className="rounded-full p-1.5 bg-teal-50 dark:bg-teal-950/40">
              <BarChart3 className="h-4 w-4 text-teal-600" />
            </div>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold tracking-tight flex items-center gap-1 ${combinedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {combinedPL >= 0 ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
              {combinedPL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(combinedPL))}
            </div>
            <div className="mt-1.5 flex gap-3 text-xs text-muted-foreground">
              <span>
                Unrealized:{' '}
                <span className={totalUnrealizedPL >= 0 ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                  {totalUnrealizedPL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(totalUnrealizedPL))}
                </span>
              </span>
              <span>·</span>
              <span>
                Realized:{' '}
                <span className={totalRealizedPL >= 0 ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                  {totalRealizedPL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(totalRealizedPL))}
                </span>
              </span>
            </div>
            <span className="mt-1.5 inline-flex items-center gap-0.5 text-xs font-medium text-primary">
              View breakdown <ChevronRight className="h-3 w-3" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* ── Current Cycle Collection Progress ── */}
      {currentCycle ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CircleDollarSign className="h-5 w-5 text-primary" />
                  {currentCycle.name} — Collection Progress
                </CardTitle>
                <CardDescription className="mt-0.5">Current contribution cycle</CardDescription>
              </div>
              <Badge
                variant={collectedPct >= 100 ? 'default' : collectedPct >= 75 ? 'secondary' : 'outline'}
                className="shrink-0 text-sm"
              >
                {collectedPct}%
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <Progress value={collectedPct} className="mb-4 h-2.5" />
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg bg-muted/50 p-3 text-center">
                <p className="text-xs text-muted-foreground">Expected</p>
                <p className="mt-1 text-lg font-bold">{formatCurrency(currentCycle.expected)}</p>
              </div>
              <div className="rounded-lg bg-green-50 p-3 text-center dark:bg-green-950/20">
                <p className="text-xs text-muted-foreground">Collected</p>
                <p className="mt-1 text-lg font-bold text-green-600">{formatCurrency(currentCycle.collected)}</p>
              </div>
              <div className="rounded-lg bg-orange-50 p-3 text-center dark:bg-orange-950/20">
                <p className="text-xs text-muted-foreground">Remaining</p>
                <p className="mt-1 text-lg font-bold text-orange-600">
                  {formatCurrency(Math.max(0, currentCycle.expected - currentCycle.collected))}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-6">
            <p className="text-center text-sm text-muted-foreground">
              No contribution cycle found for the current month.
            </p>
          </CardContent>
        </Card>
      )}

      {/* ── Two-Column: Holder Balances + Recent Activity ── */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Holder Balances */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-5 w-5 text-muted-foreground" />
              Holder Balances
            </CardTitle>
            <CardDescription>Real-time balances across fund holders</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {holderBalances.map((holder) => {
                const pct = totalBalance > 0 ? (holder.balance / totalBalance) * 100 : 0;
                return (
                  <div key={holder.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${holder.type === 'BANK_ACCOUNT' ? 'bg-blue-500' : 'bg-emerald-500'
                            }`}
                        />
                        <span className="font-medium truncate">{holder.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {holder.type === 'BANK_ACCOUNT' ? 'Bank' : 'Person'}
                        </span>
                      </div>
                      <span className="ml-3 shrink-0 font-semibold tabular-nums">
                        {formatCurrency(holder.balance)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-1.5 rounded-full transition-all ${holder.type === 'BANK_ACCOUNT' ? 'bg-blue-400' : 'bg-emerald-400'
                          }`}
                        style={{ width: `${Math.max(pct, 1)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {holderBalances.length === 0 && (
                <p className="text-sm text-muted-foreground">No holders found</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Recent Activity */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-5 w-5 text-muted-foreground" />
              Recent Activity
            </CardTitle>
            <CardDescription>Latest financial transactions</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentTransactions.map((tx) => {
                const label = txTypeLabel[tx.type] ?? tx.type.replace(/_/g, ' ');
                const isOut = tx.type.endsWith('_OUT');
                return (
                  <div key={tx.id} className="flex items-center gap-3">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${isOut
                          ? 'bg-red-100 text-red-600 dark:bg-red-900/30'
                          : 'bg-green-100 text-green-600 dark:bg-green-900/30'
                        }`}
                    >
                      {isOut ? (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{tx.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(tx.date).toLocaleDateString('en-GB')} · {tx.holder}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={`text-sm font-semibold tabular-nums ${isOut ? 'text-red-600' : 'text-green-600'
                          }`}
                      >
                        {isOut ? '−' : '+'}{formatCurrency(tx.amount)}
                      </p>
                      <p className="text-xs text-muted-foreground">{label}</p>
                    </div>
                  </div>
                );
              })}
              {recentTransactions.length === 0 && (
                <p className="py-4 text-center text-sm text-muted-foreground">No transactions yet</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Due Amount Drill-Down Sheet ── */}
      <Sheet open={dueSheetOpen} onOpenChange={setDueSheetOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader className="mb-4">
            <SheetTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-red-500" />
              Members with Outstanding Dues
            </SheetTitle>
            <SheetDescription>
              {data?.memberDueList?.length ?? 0} member
              {(data?.memberDueList?.length ?? 0) !== 1 ? 's' : ''} ·{' '}
              <span className="font-semibold text-red-600">
                {formatCurrency(data?.totalDueAmount ?? 0)}
              </span>{' '}
              total outstanding
            </SheetDescription>
          </SheetHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Due Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.memberDueList ?? []).map((m) => (
                <TableRow
                  key={m.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => {
                    setDueSheetOpen(false);
                    router.push(`/members/${m.id}`);
                  }}
                >
                  <TableCell>
                    <p className="font-medium text-sm">{m.nameEnglish}</p>
                    <p className="text-xs text-muted-foreground font-mono">{m.memberId}</p>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={m.status} />
                  </TableCell>
                  <TableCell className="text-right font-semibold text-red-600 tabular-nums">
                    {formatCurrency(m.dueAmount)}
                  </TableCell>
                </TableRow>
              ))}
              {(data?.memberDueList?.length ?? 0) === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                    All members are up to date 🎉
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <div className="mt-4">
            <Link href="/members">
              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={() => setDueSheetOpen(false)}
              >
                <ExternalLink className="h-4 w-4" />
                View All Members
              </Button>
            </Link>
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Investments Drill-Down Sheet ── */}
      <Sheet open={investSheetOpen} onOpenChange={setInvestSheetOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader className="mb-4">
            <SheetTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-emerald-500" />
              Active Investments
            </SheetTitle>
            <SheetDescription>
              {data?.activeInvestmentsCount ?? 0} active ·{' '}
              <span className="font-semibold text-emerald-600">
                {formatCurrency(data?.totalInvested ?? 0)}
              </span>{' '}
              total deployed
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-3">
            {(data?.investmentsList ?? []).map((inv) => (
              <div
                key={inv.id}
                className="flex cursor-pointer items-start justify-between rounded-lg border p-3 transition-colors hover:bg-muted/50"
                onClick={() => {
                  setInvestSheetOpen(false);
                  router.push(`/investments/${inv.id}`);
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs text-muted-foreground">{inv.investmentNumber}</span>
                    <Badge variant="outline" className="text-xs">{inv.category}</Badge>
                  </div>
                  <p className="mt-0.5 font-medium truncate">{inv.title}</p>
                  <p className="text-xs text-muted-foreground">
                    Started {new Date(inv.startDate).toLocaleDateString('en-GB')}
                  </p>
                </div>
                <div className="ml-4 shrink-0 text-right">
                  <p className="font-semibold text-emerald-600 tabular-nums">
                    {formatCurrency(inv.totalAssetValue)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Synerzy: {formatCurrency(inv.synerzyCapital)}
                  </p>
                  <ChevronRight className="ml-auto mt-1 h-4 w-4 text-muted-foreground" />
                </div>
              </div>
            ))}
            {(data?.investmentsList?.length ?? 0) === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">No active investments</p>
            )}
          </div>
          <div className="mt-4">
            <Link href="/investments">
              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={() => setInvestSheetOpen(false)}
              >
                <ExternalLink className="h-4 w-4" />
                View All Investments
              </Button>
            </Link>
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Investment P&L Drill-Down Sheet ── */}
      <Sheet open={plSheetOpen} onOpenChange={setPlSheetOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetHeader className="mb-4">
            <SheetTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-teal-500" />
              Investment P&L Breakdown
            </SheetTitle>
            <SheetDescription>
              Combined P&L:{' '}
              <span className={`font-semibold ${combinedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {combinedPL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(combinedPL))}
              </span>
              {' '}· Unrealized: <span className={totalUnrealizedPL >= 0 ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                {totalUnrealizedPL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(totalUnrealizedPL))}
              </span>
              {' '}· Realized: <span className={totalRealizedPL >= 0 ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                {totalRealizedPL >= 0 ? '+' : '−'}{formatCurrency(Math.abs(totalRealizedPL))}
              </span>
            </SheetDescription>
          </SheetHeader>

          {/* Active / Unrealized */}
          {investmentsWithPL.length > 0 && (
            <div className="mb-6">
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Active — Unrealized P&L
              </h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Investment</TableHead>
                    <TableHead className="text-right">Capital</TableHead>
                    <TableHead className="text-right">Income</TableHead>
                    <TableHead className="text-right">Expenses</TableHead>
                    <TableHead className="text-right">Net P&L</TableHead>
                    <TableHead className="text-right">P&L %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {investmentsWithPL.map((inv) => (
                    <TableRow
                      key={inv.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => {
                        setPlSheetOpen(false);
                        router.push(`/investments/${inv.id}`);
                      }}
                    >
                      <TableCell>
                        <p className="font-medium text-sm truncate max-w-[160px]">{inv.title}</p>
                        <p className="text-xs text-muted-foreground font-mono">{inv.investmentNumber}</p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">{formatCurrency(inv.synerzyCapital)}</TableCell>
                      <TableCell className="text-right tabular-nums text-sm text-green-600">+{formatCurrency(inv.totalIncome)}</TableCell>
                      <TableCell className="text-right tabular-nums text-sm text-red-600">−{formatCurrency(inv.totalExpenses)}</TableCell>
                      <TableCell className="text-right">
                        <PLValue value={inv.netProfitLoss} />
                      </TableCell>
                      <TableCell className="text-right">
                        <span className={`text-sm font-medium ${inv.plPct >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {inv.plPct >= 0 ? '+' : ''}{inv.plPct.toFixed(1)}%
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Closed / Realized */}
          {closedInvestments.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                Closed — Realized P&L
              </h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Investment</TableHead>
                    <TableHead className="text-right">Capital</TableHead>
                    <TableHead className="text-right">Closed</TableHead>
                    <TableHead className="text-right">Lifetime P&L</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {closedInvestments.map((inv) => (
                    <TableRow
                      key={inv.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => {
                        setPlSheetOpen(false);
                        router.push(`/investments/${inv.id}`);
                      }}
                    >
                      <TableCell>
                        <p className="font-medium text-sm truncate max-w-[160px]">{inv.title}</p>
                        <p className="text-xs text-muted-foreground font-mono">{inv.investmentNumber}</p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">{formatCurrency(inv.synerzyCapital)}</TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {inv.closeDate ? new Date(inv.closeDate).toLocaleDateString('en-GB') : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        {inv.lifetimeProfitLoss !== null ? (
                          <PLValue value={inv.lifetimeProfitLoss} />
                        ) : (
                          <span className="text-muted-foreground text-sm">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {investmentsWithPL.length === 0 && closedInvestments.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">No investment data yet</p>
          )}

          <div className="mt-4">
            <Link href="/investments">
              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={() => setPlSheetOpen(false)}
              >
                <ExternalLink className="h-4 w-4" />
                View All Investments
              </Button>
            </Link>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
