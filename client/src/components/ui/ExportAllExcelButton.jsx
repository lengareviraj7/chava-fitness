import React, { useState } from 'react';
import { FileSpreadsheet, Download, Loader2 } from 'lucide-react';
import { reportsApi } from '../../api/reports.js';
import { useToast } from './Toast.jsx';
import { cn } from '../../utils/cn.js';

function parseFilenameFromHeader(disposition) {
  if (!disposition) return null;
  const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  return match ? match[1] : null;
}

/**
 * One-click Excel download button that exports all ERP reports and data
 * (Stock, Customer Ledger, Bills, Dues, GSTR-1, Purchases, etc.) as a multi-sheet .xlsx file.
 */
export function ExportAllExcelButton({
  preset = 'all_time',
  label = 'Download All Excel',
  variant = 'primary',
  className = '',
}) {
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      const res = await reportsApi.exportAllExcel({ preset });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const todaySlug = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      const filename =
        parseFilenameFromHeader(res.headers?.['content-disposition']) ||
        `Chava_Fitness_All_Reports_${todaySlug}.xlsx`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      toast.success(`Downloaded ${filename} (all reports & data)`);
    } catch (err) {
      console.error('Excel export failed:', err);
      toast.error(err.response?.data?.error?.message || 'Failed to download Excel report');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      data-testid="export-all-excel-btn"
      title="Download all reports, stock, customer ledger, bills, dues & ERP data in one Excel workbook (.xlsx)"
      className={cn(
        'inline-flex items-center gap-2 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap',
        variant === 'primary'
          ? 'bg-primary text-primary-ink hover:brightness-110 shadow-[0_0_20px_rgba(182,242,59,0.25)]'
          : 'bg-surface border border-border text-text hover:border-primary/50 hover:text-primary',
        className
      )}
    >
      {downloading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : (
        <FileSpreadsheet className="w-4 h-4 shrink-0" />
      )}
      <span>{downloading ? 'Preparing Excel...' : label}</span>
      {!downloading && <Download className="w-3.5 h-3.5 opacity-80 shrink-0" />}
    </button>
  );
}
