'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { FileText, Download, Loader2, RefreshCw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const reports = [
  { id: 'monthly-collection', title: 'Monthly Collection Report', description: 'Member-wise contributions, status, partial amounts, advance payments, fines, totals' },
  { id: 'annual-summary', title: 'Annual Financial Summary', description: 'Yearly totals for all categories including expenses, investment returns, profit distributions' },
  { id: 'investment', title: 'Investment Report', description: 'Per-investment capital, income, expenses, P&L, ROI, distribution history' },
  { id: 'expenses', title: 'Organizational Expense Report', description: 'All expenses by date range, holder, keyword. Monthly spend trend' },
  { id: 'holder-history', title: 'Holder Balance History', description: "Timeline of each holder's balance changes" },
  { id: 'member-comparison', title: 'Member Financial Report', description: 'Per-member total contributions, outstanding dues, share of fund, fines, loans' },
  { id: 'extra-payments', title: 'Extra Payments Report', description: 'All extra payments by date range and member' },
];

const formatCurrency = (amount: number | string) => `৳${Number(amount).toLocaleString('en-IN')}`;

export default function ReportsPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [selectedReport, setSelectedReport] = useState<string>('');
  const [startDate, setStartDate] = useState('2025-02-01');
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [reportData, setReportData] = useState<any[]>([]);
  const [summaryStats, setSummaryStats] = useState<any>(null);

  const canExportPDF = session?.user?.role === 'SUPER_ADMIN';
  const canExportCSV = session?.user?.role === 'ADMIN' || session?.user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    fetchSummaryStats();
  }, []);

  const fetchSummaryStats = async () => {
    try {
      const res = await fetch('/api/reports/summary-cards');
      const data = await res.json();
      if (data.success) setSummaryStats(data.data);
    } catch { }
  };

  const fetchReport = async () => {
    if (!selectedReport) return;
    setLoading(true);
    setReportData([]);
    try {
      const params = new URLSearchParams({ from: startDate, to: endDate });
      const res = await fetch(`/api/reports/${selectedReport}?${params}`);
      const data = await res.json();
      if (data.success) {
        setReportData(data.data);
      } else {
        toast({ title: data.error || 'Failed to fetch report', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to fetch report', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = async () => {
    if (!selectedReport || !canExportCSV) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({ from: startDate, to: endDate, format: 'csv' });
      const res = await fetch(`/api/reports/${selectedReport}?${params}`);
      if (!res.ok) {
        const data = await res.json();
        toast({ title: data.error || 'Export failed', variant: 'destructive' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selectedReport}-${startDate}-to-${endDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: 'CSV exported successfully' });
    } catch {
      toast({ title: 'Export failed', variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  };

  const handleExportPDF = async () => {
    if (!selectedReport || !canExportPDF) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({ type: selectedReport, from: startDate, to: endDate });
      const res = await fetch(`/api/reports/pdf?${params}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({ title: (data as any).error || 'PDF export failed', variant: 'destructive' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selectedReport}-${startDate}-to-${endDate}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: 'PDF exported successfully' });
    } catch {
      toast({ title: 'PDF export failed', variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  };

  const renderTable = () => {
    if (!reportData.length) {
      return (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          No data found for the selected date range
        </div>
      );
    }

    const columns = Object.keys(reportData[0]);
    return (
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead key={col} className="capitalize">
                  {col.replace(/([A-Z])/g, ' $1').trim()}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {reportData.map((row, idx) => (
              <TableRow key={idx}>
                {columns.map((col) => (
                  <TableCell key={col}>
                    {col === 'status' ? (
                      <Badge variant={
                        row[col] === 'PAID' || row[col] === 'ADVANCE' ? 'default' :
                          row[col] === 'PARTIAL' || row[col] === 'LATE' ? 'secondary' : 'outline'
                      }>{row[col]}</Badge>
                    ) : col.toLowerCase().includes('amount') || col.toLowerCase().includes('total') || col.toLowerCase().includes('profit') || col.toLowerCase().includes('balance') || col.toLowerCase().includes('paid') || col.toLowerCase().includes('due') || col.toLowerCase().includes('capital')
                      ? formatCurrency(row[col] || 0)
                      : typeof row[col] === 'boolean'
                        ? row[col] ? 'Yes' : 'No'
                        : row[col] != null
                          ? String(row[col])
                          : '—'}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Reports</h1>
        <p className="text-muted-foreground">Generate and export financial reports</p>
      </div>

      {/* Summary Stats from Dashboard */}
      {summaryStats && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Total Fund</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(summaryStats.totalFund || 0)}</div>
              <p className="text-xs text-muted-foreground">Across all holders</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Total Collected</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">{formatCurrency(summaryStats.totalCollected || 0)}</div>
              <p className="text-xs text-muted-foreground">All contributions</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Total Expenses</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">{formatCurrency(summaryStats.totalExpenses || 0)}</div>
              <p className="text-xs text-muted-foreground">Organizational</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Emergency Fund</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(summaryStats.emergencyFund || 0)}</div>
              <p className="text-xs text-muted-foreground">Reserved</p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Report Selection */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Generate Report</CardTitle>
            <CardDescription>Select report type and date range</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Report Type</Label>
              <Select value={selectedReport} onValueChange={setSelectedReport}>
                <SelectTrigger>
                  <SelectValue placeholder="Select report" />
                </SelectTrigger>
                <SelectContent>
                  {reports.map((report) => (
                    <SelectItem key={report.id} value={report.id}>
                      {report.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Start Date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>End Date</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </div>

            <Button
              className="w-full gap-2"
              disabled={!selectedReport || loading}
              onClick={fetchReport}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Generate Report
            </Button>

            <div className="flex gap-2">
              {canExportCSV && (
                <Button
                  variant="outline"
                  className="flex-1 gap-1"
                  disabled={!selectedReport || exporting}
                  onClick={handleExportCSV}
                >
                  {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  CSV
                </Button>
              )}
              {canExportPDF && (
                <Button
                  variant="outline"
                  className="flex-1 gap-1"
                  disabled={!selectedReport || exporting}
                  onClick={handleExportPDF}
                >
                  {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  PDF
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Available Reports */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Available Reports</CardTitle>
            <CardDescription>Click to select and generate</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 md:grid-cols-2">
              {reports.map((report) => (
                <div
                  key={report.id}
                  onClick={() => setSelectedReport(report.id)}
                  className={`cursor-pointer rounded-lg border p-4 transition-colors ${selectedReport === report.id ? 'border-primary bg-primary/5' : 'hover:bg-muted'
                    }`}
                >
                  <div className="flex items-start gap-3">
                    <FileText className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium text-sm">{report.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{report.description}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Report Results */}
      {(loading || reportData.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>{reports.find((r) => r.id === selectedReport)?.title}</span>
              {reportData.length > 0 && (
                <Badge variant="secondary">{reportData.length} records</Badge>
              )}
            </CardTitle>
            <CardDescription>
              {startDate} to {endDate}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              renderTable()
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
