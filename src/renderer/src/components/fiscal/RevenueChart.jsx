/**
 * RevenueChart.jsx
 * Displays a line chart showing IVA and IGTF revenue trends for the last 7 days
 */

import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';

const EmptyState = () => (
  <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-800/50 p-4 text-slate-500">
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
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
      />
    </svg>
    <p className="text-sm font-medium">No hay datos para este período</p>
  </div>
);

const LoadingState = () => (
  <div className="h-64 animate-pulse rounded-xl border border-slate-700 bg-slate-800/50">
    <div className="flex h-full items-center justify-center">
      <svg className="h-8 w-8 animate-spin text-indigo-400" viewBox="0 0 24 24">
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
          fill="none"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
        />
      </svg>
    </div>
  </div>
);

const RevenueChart = ({ data = [], loading = false }) => {
  // Process data to show only last 7 days if we have more data
  const processedData = React.useMemo(() => {
    if (!data || data.length === 0) return [];
    
    // Sort by date and take last 7 entries
    const sorted = [...data].sort((a, b) => new Date(a.date) - new Date(b.date));
    return sorted.slice(-7);
  }, [data]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return new Intl.DateTimeFormat('es-VE', {
      day: '2-digit',
      month: '2-digit'
    }).format(date);
  };

  const formatCurrency = (value) => {
    return new Intl.NumberFormat('es-VE', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value || 0);
  };

  if (loading) {
    return <LoadingState />;
  }

  if (!processedData || processedData.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-800/50 p-4">
      <ResponsiveContainer width="100%" height={300}>
        <LineChart
          data={processedData}
          margin={{
            top: 5,
            right: 30,
            left: 20,
            bottom: 5
          }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
          <XAxis
            dataKey="date"
            tickFormatter={formatDate}
            stroke="#6B7280"
            fontSize={12}
          />
          <YAxis
            tickFormatter={(value) => `$${value}`}
            stroke="#6B7280"
            fontSize={12}
          />
          <Tooltip
            formatter={(value, name) => [
              formatCurrency(value),
              name === 'iva' ? 'IVA' : 'IGTF'
            ]}
            labelFormatter={(label) => `Fecha: ${formatDate(label)}`}
            contentStyle={{
              backgroundColor: 'white',
              border: '1px solid #E5E7EB',
              borderRadius: '8px'
            }}
          />
          <Legend />
          <Line
            type="monotone"
            dataKey="iva"
            name="IVA"
            stroke="#3B82F6"
            strokeWidth={2}
            dot={{ fill: '#3B82F6', strokeWidth: 2 }}
            activeDot={{ r: 6 }}
          />
          <Line
            type="monotone"
            dataKey="igtf"
            name="IGTF"
            stroke="#10B981"
            strokeWidth={2}
            dot={{ fill: '#10B981', strokeWidth: 2 }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default RevenueChart;