# Visual Fiscal Dashboard - Design

## 1. High-Level Design

### 1.1 Component Architecture

```
src/renderer/src/components/fiscal/
├── FiscalDashboard.jsx          # Main container
├── TaxSummaryCards.jsx          # Tax totals cards
├── FiscalHistoryTable.jsx       # Shift history table
├── ExportPanel.jsx              # Date range + export button
├── RevenueChart.jsx             # 7-day trend chart
└── LoadingState.jsx             # Loading spinner
```

### 1.2 Data Flow

```
User Interaction
       │
       ▼
FiscalDashboard.jsx (Container)
       │
       ├──► TaxSummaryCards.jsx ◄── IPC: sales:get-by-date-range
       │
       ├──► FiscalHistoryTable.jsx ◄── IPC: shifts:get-history
       │
       ├──► RevenueChart.jsx ◄── IPC: sales:get-by-date-range (aggregated)
       │
       └──► ExportPanel.jsx ◄──► IPC: reports:generate-sales-book
```

### 1.3 IPC Integration

| IPC Channel | Purpose | Parameters |
|-------------|---------|------------|
| `shifts:get-history` | Get shift history | `{ startDate, endDate }` |
| `sales:get-by-date-range` | Get sales data | `{ startDate, endDate }` |
| `reports:generate-sales-book` | Generate CSV | `{ startDate, endDate }` |

### 1.4 State Management

```javascript
// FiscalDashboard local state
{
  dateRange: { startDate: string, endDate: string },
  taxData: {
    ivaGeneral: number,
    ivaReducida: number,
    ivaAdicional: number,
    exento: number,
    igtf: number
  },
  shiftHistory: Array<Shift>,
  chartData: Array<{ date: string, iva: number, igtf: number }>,
  loading: boolean,
  error: string | null
}
```

---

## 2. Low-Level Design

### 2.1 TaxSummaryCards.jsx

```jsx
// Props
interface TaxSummaryCardsProps {
  data: {
    ivaGeneral: number;
    ivaReducida: number;
    ivaAdicional: number;
    exento: number;
    igtf: number;
  };
  loading: boolean;
}

// Structure
<div className="grid grid-cols-2 md:grid-cols-5 gap-4">
  <TaxCard label="IVA General (G) - 16%" value={data.ivaGeneral} color="blue" />
  <TaxCard label="IVA Reducida (R) - 12%" value={data.ivaReducida} color="yellow" />
  <TaxCard label="IVA Adicional (A) - 8%" value={data.ivaAdicional} color="purple" />
  <TaxCard label="Exento (E)" value={data.exento} color="gray" />
  <TaxCard label="IGTF (3%)" value={data.igtf} color="green" />
</div>
```

### 2.2 FiscalHistoryTable.jsx

```jsx
// Props
interface FiscalHistoryTableProps {
  shifts: Array<{
    id: number;
    cashierName: string;
    closeDate: string;
    zReportNumber: string;
    totalSales: number;
    totalSalesBs: number;
    fiscalStatus: 'completed' | 'failed';
  }>;
  loading: boolean;
}

// Badge component
const StatusBadge = ({ status }) => (
  <span className={`px-2 py-1 rounded text-xs font-bold ${
    status === 'completed' ? 'bg-green-500' : 'bg-red-500'
  }`}>
    {status.toUpperCase()}
  </span>
);
```

### 2.3 ExportPanel.jsx

```jsx
// Props
interface ExportPanelProps {
  onExport: (startDate: string, endDate: string) => Promise<void>;
  loading: boolean;
}

// Date validation
const isValidRange = startDate <= endDate;
```

### 2.4 RevenueChart.jsx

```jsx
// Using Recharts
<LineChart data={chartData}>
  <XAxis dataKey="date" />
  <YAxis />
  <Line type="monotone" dataKey="iva" stroke="#3B82F6" name="IVA" />
  <Line type="monotone" dataKey="igtf" stroke="#10B981" name="IGTF" />
</LineChart>
```

### 2.5 FiscalDashboard.jsx (Main Container)

```jsx
// Main component structure
const FiscalDashboard = () => {
  const [dateRange, setDateRange] = useState(getDefaultDateRange());
  const [taxData, setTaxData] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [chartData, setChartData] = useState([]);
  const [loading, setLoading] = useState(false);

  // Load data on dateRange change
  useEffect(() => {
    loadFiscalData(dateRange);
  }, [dateRange]);

  // IPC calls
  const loadFiscalData = async ({ startDate, endDate }) => {
    setLoading(true);
    const [salesData, shiftsData] = await Promise.all([
      window.api.sales.getByDateRange(startDate, endDate),
      window.api.shifts.getHistory(startDate, endDate)
    ]);
    processTaxData(salesData);
    setShifts(shiftsData);
    setChartData(aggregateByDay(salesData));
    setLoading(false);
  };
};
```

---

## 3. Data Models

### 3.1 Sale Payment Data (from sale_payments table)

```javascript
{
  id: number,
  sale_id: number,
  payment_method: string,
  amount: number,
  amount_bs: number,
  tax_rate: string, // 'G', 'R', 'A', 'E'
  tax_amount: number,
  igtf_amount: number,
  created_at: string
}
```

### 3.2 Shift Data (from cash_shifts table)

```javascript
{
  id: number,
  user_id: number,
  user_name: string, // joined
  open_time: string,
  close_time: string,
  z_report_number: string | null,
  total_sales: number,
  total_sales_bs: number,
  fiscal_status: 'pending' | 'completed' | 'failed',
  created_at: string
}
```

---

## 4. Calculation Logic

### 4.1 Tax Aggregation

```javascript
const calculateTaxTotals = (payments) => {
  return payments.reduce((acc, payment) => {
    switch (payment.tax_rate) {
      case 'G': acc.ivaGeneral += payment.tax_amount; break;
      case 'R': acc.ivaReducida += payment.tax_amount; break;
      case 'A': acc.ivaAdicional += payment.tax_amount; break;
      case 'E': acc.exento += payment.amount; break;
    }
    acc.igtf += payment.igtf_amount || 0;
    return acc;
  }, { ivaGeneral: 0, ivaReducida: 0, ivaAdicional: 0, exento: 0, igtf: 0 });
};
```

### 4.2 7-Day Trend Aggregation

```javascript
const aggregateByDay = (payments) => {
  const last7Days = getLast7Days();
  return last7Days.map(day => {
    const dayPayments = payments.filter(p => isSameDay(p.created_at, day));
    return {
      date: formatDate(day),
      iva: dayPayments.reduce((sum, p) => sum + p.tax_amount, 0),
      igtf: dayPayments.reduce((sum, p) => sum + (p.igtf_amount || 0), 0)
    };
  });
};
```

---

## 5. Test Specifications

### 5.1 VRT-001: Badge Color Test

```javascript
// Mock shifts:get-history response
const mockShifts = [
  { id: 1, fiscalStatus: 'completed' },
  { id: 2, fiscalStatus: 'completed' },
  { id: 3, fiscalStatus: 'completed' },
  { id: 4, fiscalStatus: 'failed' },
  { id: 5, fiscalStatus: 'failed' }
];

// Verify:
// - 3 green badges (completed)
// - 2 red badges (failed)
```

### 5.2 VRT-002: Tax Calculation Test

```javascript
const mockPayments = [
  { tax_rate: 'G', tax_amount: 16, amount: 100 },  // 16% of 100
  { tax_rate: 'E', tax_amount: 0, amount: 50 }     // Exento
];

// Expected:
// - ivaGeneral: 16
// - baseImponible: 150
```

### 5.3 VRT-003: Export CSV Test

```javascript
// Mock generateSalesBook response
const csvContent = "RIF,Factura,Base,IVA,IGTF\nJ-12345678-9,001,100.00,16.00,3.00";

// Verify headers include: RIF, Factura, Base, IVA, IGTF
```

### 5.4 VRT-004: Empty State Test

```javascript
// Empty payments array
const emptyPayments = [];

// Verify:
// - Chart displays "No hay datos para este período"
// - Table shows empty state message
// - No console errors
```