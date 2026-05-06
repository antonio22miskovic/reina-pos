/**
 * ExportPanel.jsx
 * Date range selector and export button for generating sales books
 */

import React, { useState } from 'react';

const ExportPanel = ({ onExport, loading = false }) => {
  const [startDate, setStartDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 30);
    return date.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [error, setError] = useState('');

  const isValidRange = startDate && endDate && startDate <= endDate;

  const handleExport = async () => {
    setError('');
    
    if (!isValidRange) {
      setError('El rango de fechas no es válido');
      return;
    }

    try {
      await onExport(startDate, endDate);
    } catch (err) {
      setError(err.message || 'Error al generar el reporte');
    }
  };

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-800/50 p-4">
      <h3 className="mb-4 text-lg font-semibold text-white">Generar Libro de Ventas</h3>
      
      <div className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="flex-1">
          <label htmlFor="start-date" className="mb-1 block text-sm font-medium text-slate-300">
            Fecha Inicio
          </label>
          <input
            id="start-date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        <div className="flex-1">
          <label htmlFor="end-date" className="mb-1 block text-sm font-medium text-slate-300">
            Fecha Fin
          </label>
          <input
            id="end-date"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        <div className="flex-1">
          <button
            onClick={handleExport}
            disabled={!isValidRange || loading}
            className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors ${
              isValidRange && !loading
                ? 'bg-indigo-600 hover:bg-indigo-700'
                : 'cursor-not-allowed bg-slate-600'
            }`}
          >
            {loading ? (
              <>
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24">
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
                <span>Generando...</span>
              </>
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
                <span>Generar Libro de Ventas (CSV)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded-lg bg-red-950/30 border border-red-800/50 p-2 text-sm text-red-400">
          {error}
        </div>
      )}

      {!isValidRange && startDate && endDate && (
        <div className="mt-3 rounded-lg bg-amber-950/30 border border-amber-800/50 p-2 text-sm text-amber-400">
          La fecha de inicio debe ser anterior o igual a la fecha fin
        </div>
      )}
    </div>
  );
};

export default ExportPanel;