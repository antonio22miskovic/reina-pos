/**
 * FiscalDashboard.jsx
 * Main container for the Visual Fiscal Dashboard
 * Displays tax summaries, shift history, export panel, and revenue charts
 */

import React, { useState, useEffect, useCallback } from 'react';
import TaxSummaryCards from './TaxSummaryCards';
import FiscalHistoryTable from './FiscalHistoryTable';
import ExportPanel from './ExportPanel';
import RevenueChart from './RevenueChart';

// Helper to get default date range (last 30 days)
const getDefaultDateRange = () => {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 30);
  
  return {
    startDate: startDate.toISOString().split('T')[0],
    endDate: endDate.toISOString().split('T')[0]
  };
};

const FiscalDashboard = () => {
  const [dateRange, setDateRange] = useState(getDefaultDateRange());
  const [taxData, setTaxData] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [chartData, setChartData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);

  // Load fiscal data based on date range
  const loadFiscalData = useCallback(async (range) => {
    setLoading(true);
    setError(null);
    
    try {
      // Get sales summary for tax data
      const salesResult = await window.api.getSalesSummary({
        dateFrom: range.startDate,
        dateTo: range.endDate
      });

      // Get shift history
      const shiftsResult = await window.api.getShiftHistory({
        dateFrom: range.startDate,
        dateTo: range.endDate
      });

      // Get daily data for charts
      const dailyResult = await window.api.getDailySalesData({
        dateFrom: range.startDate,
        dateTo: range.endDate
      });

      // Process tax data from sales summary
      if (salesResult.success && salesResult.data) {
        const { ivaByType, igtfTotal } = salesResult.data;
        
        // Calculate tax totals from ivaByType
        const taxTotals = {
          ivaGeneral: 0,
          ivaReducida: 0,
          ivaAdicional: 0,
          exento: 0,
          igtf: igtfTotal || 0
        };
        
        if (ivaByType && Array.isArray(ivaByType)) {
          ivaByType.forEach(item => {
            if (item.tax_type === 'G') taxTotals.ivaGeneral = item.ivaMonto || 0;
            if (item.tax_type === 'R') taxTotals.ivaReducida = item.ivaMonto || 0;
            if (item.tax_type === 'A') taxTotals.ivaAdicional = item.ivaMonto || 0;
            if (item.tax_type === 'E') taxTotals.exento = item.baseImponible || 0;
          });
        }
        
        setTaxData(taxTotals);
      } else {
        setTaxData({
          ivaGeneral: 0,
          ivaReducida: 0,
          ivaAdicional: 0,
          exento: 0,
          igtf: 0
        });
      }

      // Set shift history
      if (shiftsResult.success && shiftsResult.data) {
        setShifts(shiftsResult.data.map(shift => ({
          id: shift.id,
          cashierName: shift.cashier_name,
          closeDate: shift.closing_time,
          zReportNumber: shift.z_report_number,
          totalSales: shift.total_sales_usd,
          totalSalesBs: shift.total_sales_ves,
          fiscalStatus: shift.fiscal_closure_status
        })));
      } else {
        setShifts([]);
      }

      // Set chart data
      if (dailyResult.success && dailyResult.data) {
        setChartData(dailyResult.data);
      } else {
        setChartData([]);
      }
    } catch (err) {
      console.error('Error loading fiscal data:', err);
      setError(err.message || 'Error al cargar datos fiscales');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load data on mount and when date range changes
  useEffect(() => {
    loadFiscalData(dateRange);
  }, [dateRange, loadFiscalData]);

  // Handle date range change
  const handleDateRangeChange = (start, end) => {
    setDateRange({ startDate: start, endDate: end });
  };

  // Handle CSV export
  const handleExport = async (startDate, endDate) => {
    setExporting(true);
    try {
      const result = await window.api.getSalesBook({
        dateFrom: startDate,
        dateTo: endDate
      });

      if (result.success && result.data && result.data.csv) {
        // Create and download CSV file
        const blob = new Blob([result.data.csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `libro_ventas_${startDate}_${endDate}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else {
        throw new Error(result.error || 'Error al generar el libro de ventas');
      }
    } catch (err) {
      console.error('Export error:', err);
      throw err;
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6">
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Dashboard Fiscal</h1>
          <p className="text-gray-600">Resumen de impuestos y turnos de caja</p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-4 rounded-md bg-red-50 border border-red-200 p-4 text-red-700">
            {error}
          </div>
        )}

        {/* Date Range Selector */}
        <div className="mb-6">
          <ExportPanel 
            onExport={handleExport} 
            loading={exporting}
          />
        </div>

        {/* Tax Summary Cards */}
        <div className="mb-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-800">Resumen de Impuestos</h2>
          <TaxSummaryCards data={taxData} loading={loading} />
        </div>

        {/* Revenue Chart */}
        <div className="mb-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-800">Tendencia de Recaudación (Últimos 7 días)</h2>
          <RevenueChart 
            data={chartData} 
            loading={loading}
          />
        </div>

        {/* Shift History Table */}
        <div>
          <h2 className="mb-3 text-lg font-semibold text-gray-800">Historial de Turnos</h2>
          <FiscalHistoryTable 
            shifts={shifts} 
            loading={loading}
          />
        </div>
      </div>
    </div>
  );
};

export default FiscalDashboard;