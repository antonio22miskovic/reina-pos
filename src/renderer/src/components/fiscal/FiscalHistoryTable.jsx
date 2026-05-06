/**
 * FiscalHistoryTable.jsx
 * Displays a table listing cash shift records with fiscal status badges
 */

import React from 'react';

const StatusBadge = ({ status }) => {
  const isCompleted = status === 'completed';
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-1 text-xs font-bold uppercase ${
        isCompleted ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/50' : 'bg-red-500/20 text-red-400 border border-red-500/50'
      }`}
    >
      {isCompleted ? '✓ Completed' : '✕ Failed'}
    </span>
  );
};

const EmptyState = () => (
  <div className="flex flex-col items-center justify-center py-12 text-slate-500">
    <svg
      className="mb-2 h-10 w-10 opacity-50"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
      />
    </svg>
    <p className="text-sm font-medium">No hay datos para este período</p>
  </div>
);

const FiscalHistoryTable = ({ shifts = [], loading = false }) => {
  const formatCurrency = (amount, currency = 'USD') => {
    if (currency === 'USD') {
      return new Intl.NumberFormat('es-VE', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2
      }).format(amount || 0);
    }
    return new Intl.NumberFormat('es-VE', {
      style: 'currency',
      currency: 'VES',
      minimumFractionDigits: 2
    }).format(amount || 0);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('es-VE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  };

  if (loading) {
    return (
      <div className="overflow-x-auto rounded-xl border border-slate-700">
        <table className="min-w-full divide-y divide-slate-700">
          <thead className="bg-slate-800/50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
                ID Turno
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
                Cajero
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
                Fecha Cierre
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
                # Reporte Z
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
                Total Ventas
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
                Estado Fiscal
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700 bg-slate-800/30">
            {[...Array(5)].map((_, i) => (
              <tr key={i}>
                {[...Array(6)].map((_, j) => (
                  <td key={j} className="whitespace-nowrap px-4 py-4">
                    <div className="animate-pulse h-4 w-full rounded bg-slate-700"></div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (!shifts || shifts.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-700">
      <table className="min-w-full divide-y divide-slate-700">
        <thead className="bg-slate-800/50">
          <tr>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
              ID Turno
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
              Cajero
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
              Fecha Cierre
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
              # Reporte Z
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
              Total Ventas (USD/Bs)
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">
              Estado Fiscal
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700 bg-slate-800/30">
          {shifts.map((shift) => (
            <tr key={shift.id} className="hover:bg-slate-700/30">
              <td className="whitespace-nowrap px-4 py-4 text-sm font-medium text-white">
                #{shift.id}
              </td>
              <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-300">
                {shift.cashierName || shift.user_name || 'N/A'}
              </td>
              <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-300">
                {formatDate(shift.closeDate || shift.close_time)}
              </td>
              <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-300">
                {shift.zReportNumber || shift.z_report_number || '-'}
              </td>
              <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-300">
                <div className="flex flex-col">
                  <span>{formatCurrency(shift.totalSales || shift.total_sales)}</span>
                  <span className="text-xs text-slate-500">
                    {formatCurrency(shift.totalSalesBs || shift.total_sales_bs, 'VES')}
                  </span>
                </div>
              </td>
              <td className="whitespace-nowrap px-4 py-4">
                <StatusBadge status={shift.fiscalStatus || shift.fiscal_status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default FiscalHistoryTable;