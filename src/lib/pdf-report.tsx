import React from 'react';
import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
  Font,
} from '@react-pdf/renderer';

// Register a Unicode-capable font to handle special characters like ৳
// We use Helvetica (built-in) for Latin and fall back gracefully for Bengali
// Note: Bengali script won't render without a custom font — we skip it in PDF

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 9,
    paddingTop: 40,
    paddingBottom: 55,
    paddingHorizontal: 36,
    color: '#1a1a1a',
    backgroundColor: '#ffffff',
  },
  // ── Letterhead ───────────────────────────────────────────────────────────
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    paddingBottom: 10,
    borderBottomWidth: 2,
    borderBottomColor: '#2d2d2d',
  },
  logo: {
    width: 40,
    height: 40,
    marginRight: 12,
  },
  orgBlock: {
    flexDirection: 'column',
  },
  orgName: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: '#1a1a1a',
    letterSpacing: 0.5,
  },
  orgSubtitle: {
    fontSize: 9,
    color: '#555555',
    marginTop: 1,
  },
  // Future fields (email, phone, address) — commented out per user request
  // orgContact: { fontSize: 8, color: '#777777', marginTop: 2 },

  // ── Report title block ────────────────────────────────────────────────────
  reportTitleBlock: {
    marginTop: 12,
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  reportTitle: {
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
    color: '#111111',
  },
  reportMeta: {
    fontSize: 8,
    color: '#666666',
    textAlign: 'right',
  },

  // ── Table ─────────────────────────────────────────────────────────────────
  table: {
    marginTop: 4,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#2d2d2d',
    borderRadius: 2,
    marginBottom: 1,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#e8e8e8',
  },
  tableRowAlt: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#e8e8e8',
    backgroundColor: '#f9f9f9',
  },
  tableHeaderCell: {
    flex: 1,
    paddingHorizontal: 5,
    paddingVertical: 5,
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#ffffff',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  tableCell: {
    flex: 1,
    paddingHorizontal: 5,
    paddingVertical: 4,
    fontSize: 8,
    color: '#333333',
  },
  tableCellRight: {
    flex: 1,
    paddingHorizontal: 5,
    paddingVertical: 4,
    fontSize: 8,
    color: '#333333',
    textAlign: 'right',
  },

  // ── Empty state ────────────────────────────────────────────────────────────
  emptyText: {
    marginTop: 20,
    fontSize: 10,
    color: '#999999',
    textAlign: 'center',
  },

  // ── Footer ────────────────────────────────────────────────────────────────
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 36,
    right: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    paddingTop: 6,
  },
  footerText: {
    fontSize: 7.5,
    color: '#999999',
  },
  pageNumber: {
    fontSize: 7.5,
    color: '#999999',
  },
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function humanizeKey(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
}

const CURRENCY_KEYS = [
  'amount',
  'total',
  'profit',
  'balance',
  'paid',
  'due',
  'capital',
  'income',
  'expense',
  'fund',
  'loan',
  'repayment',
  'net',
  'synerzy',
];

function isCurrencyKey(key: string): boolean {
  const lower = key.toLowerCase();
  return CURRENCY_KEYS.some((k) => lower.includes(k));
}

function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (isCurrencyKey(key) && typeof value === 'number') {
    return `BDT ${Number(value).toLocaleString('en-IN')}`;
  }
  return String(value);
}

// ── PDF Document Component ────────────────────────────────────────────────────

interface ReportDocumentProps {
  reportTitle: string;
  dateRange: string;
  generatedAt: string;
  columns: string[];
  rows: Record<string, unknown>[];
  logoBase64?: string; // base64-encoded PNG of the logo
}

export function ReportDocument({
  reportTitle,
  dateRange,
  generatedAt,
  columns,
  rows,
  logoBase64,
}: ReportDocumentProps) {
  // Limit to 12 columns max to avoid overflow
  const displayColumns = columns.slice(0, 12);

  return (
    <Document>
      <Page size="A4" orientation={columns.length > 6 ? 'landscape' : 'portrait'} style={styles.page}>
        {/* ── Letterhead ── */}
        <View style={styles.headerRow} fixed>
          {logoBase64 && (
            <Image
              src={`data:image/png;base64,${logoBase64}`}
              style={styles.logo}
            />
          )}
          <View style={styles.orgBlock}>
            <Text style={styles.orgName}>Synerzy</Text>
            <Text style={styles.orgSubtitle}>Cooperative Finance Management</Text>
            {/* Future: email, phone, address will go here */}
          </View>
        </View>

        {/* ── Report title + date range ── */}
        <View style={styles.reportTitleBlock} fixed>
          <Text style={styles.reportTitle}>{reportTitle}</Text>
          <View>
            <Text style={styles.reportMeta}>Period: {dateRange}</Text>
            <Text style={styles.reportMeta}>Generated: {generatedAt}</Text>
          </View>
        </View>

        {/* ── Table ── */}
        {rows.length === 0 ? (
          <Text style={styles.emptyText}>No data found for the selected period.</Text>
        ) : (
          <View style={styles.table}>
            {/* Header */}
            <View style={styles.tableHeaderRow} fixed>
              {displayColumns.map((col) => (
                <Text key={col} style={styles.tableHeaderCell}>
                  {humanizeKey(col)}
                </Text>
              ))}
            </View>

            {/* Rows */}
            {rows.map((row, idx) => (
              <View
                key={idx}
                style={idx % 2 === 0 ? styles.tableRow : styles.tableRowAlt}
                wrap={false}
              >
                {displayColumns.map((col) => {
                  const isRight = isCurrencyKey(col) && typeof row[col] === 'number';
                  return (
                    <Text key={col} style={isRight ? styles.tableCellRight : styles.tableCell}>
                      {formatValue(col, row[col])}
                    </Text>
                  );
                })}
              </View>
            ))}
          </View>
        )}

        {/* ── Footer ── */}
        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Synerzy — Confidential Financial Report
          </Text>
          <Text
            style={styles.pageNumber}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}
