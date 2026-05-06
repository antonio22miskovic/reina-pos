/**
 * TaxSummaryCards.jsx
 * Displays visual cards showing tax totals (IVA General, Reducida, Adicional, Exento, IGTF)
 */

import React from 'react';

const TaxCard = ({ label, value, color = 'blue' }) => {
  const colorClasses = {
    blue: 'bg-blue-50 border-blue-200 text-blue-800',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-800',
    purple: 'bg-purple-50 border-purple-200 text-purple-800',
    gray: 'bg-gray-50 border-gray-200 text-gray-800',
    green: 'bg-green-50 border-green-200 text-green-800'
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('es-VE', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2
    }).format(amount || 0);
  };

  return (
    <div className={`rounded-lg border p-4 shadow-sm ${colorClasses[color] || colorClasses.blue}`}>
      <div className="text-sm font-medium opacity-80">{label}</div>
      <div className="mt-1 text-2xl font-bold">{formatCurrency(value)}</div>
    </div>
  );
};

const EmptyState = () => (
  <div className="flex flex-col items-center justify-center rounded-lg border bg-white py-12 text-gray-500">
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
        d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
      />
    </svg>
    <p className="text-sm font-medium">No hay datos para este período</p>
  </div>
);

const TaxSummaryCards = ({ data, loading = false }) => {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="animate-pulse rounded-lg border bg-gray-50 p-4">
            <div className="h-4 w-24 rounded bg-gray-200"></div>
            <div className="mt-2 h-8 w-32 rounded bg-gray-200"></div>
          </div>
        ))}
      </div>
    );
  }

  // Check if data is empty (null, undefined, or all values are 0)
  const isEmpty = !data || 
    (data.ivaGeneral === 0 && 
     data.ivaReducida === 0 && 
     data.ivaAdicional === 0 && 
     data.exento === 0 && 
     data.igtf === 0);

  if (isEmpty) {
    return <EmptyState />;
  }

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
      <TaxCard label="IVA General (G) - 16%" value={data.ivaGeneral} color="blue" />
      <TaxCard label="IVA Reducida (R) - 12%" value={data.ivaReducida} color="yellow" />
      <TaxCard label="IVA Adicional (A) - 8%" value={data.ivaAdicional} color="purple" />
      <TaxCard label="Exento (E)" value={data.exento} color="gray" />
      <TaxCard label="IGTF (3%)" value={data.igtf} color="green" />
    </div>
  );
};

export default TaxSummaryCards;