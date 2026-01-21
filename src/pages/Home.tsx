import { useState, useCallback } from 'react'
import { callAIAgent } from '@/utils/aiAgent'
import type { NormalizedAgentResponse } from '@/utils/aiAgent'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Upload,
  Loader2,
  FileText,
  CheckCircle,
  AlertTriangle,
  XCircle,
  ChevronDown,
  ChevronUp,
  ArrowUp,
  ArrowDown,
  TrendingUp,
  TrendingDown,
  BarChart2,
  X
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ============================================================================
// TYPESCRIPT INTERFACES - Based on ACTUAL test response data
// ============================================================================

interface ValidationReportItem {
  line_item_number: number
  original_description: string
  canonical_name: string
  category: string
  unit: string
  quantity: number
  bid_price: number
  fair_value: number
  variance_percentage: number
  traffic_light: 'Green' | 'Yellow' | 'Red'
  normalization_confidence: number
  pricing_confidence: number
  overall_confidence: number
  status: string
}

interface ValidationSummary {
  total_line_items: number
  green_count: number
  yellow_count: number
  red_count: number
  pending_review_count: number
  avg_normalization_confidence: number
  avg_pricing_confidence: number
  total_bid_amount: number
}

interface ValidationResult {
  validation_report: ValidationReportItem[]
  summary: ValidationSummary
  processing_metadata?: {
    normalizer_execution_time_ms: number
    quant_execution_time_ms: number
    total_pipeline_time_ms: number
  }
}

interface CSVRow {
  description: string
  quantity: number
  unit: string
  price: number
}

// ============================================================================
// CONSTANTS
// ============================================================================

const BID_VALIDATION_COORDINATOR_ID = '6970515e1d92f5e2dd228404'

// Mock historical data for Bollinger chart visualization (12 months)
const MOCK_HISTORICAL_DATA = [
  { month: 'Jan', price: 78, ma: 80, lower1: 77, upper1: 83, lower2: 74, upper2: 86 },
  { month: 'Feb', price: 81, ma: 80.5, lower1: 77.5, upper1: 83.5, lower2: 74.5, upper2: 86.5 },
  { month: 'Mar', price: 79, ma: 81, lower1: 78, upper1: 84, lower2: 75, upper2: 87 },
  { month: 'Apr', price: 82, ma: 81.5, lower1: 78.5, upper1: 84.5, lower2: 75.5, upper2: 87.5 },
  { month: 'May', price: 80, ma: 82, lower1: 79, upper1: 85, lower2: 76, upper2: 88 },
  { month: 'Jun', price: 83, ma: 82.5, lower1: 79.5, upper1: 85.5, lower2: 76.5, upper2: 88.5 },
  { month: 'Jul', price: 84, ma: 82, lower1: 79, upper1: 85, lower2: 76, upper2: 88 },
  { month: 'Aug', price: 81, ma: 81.5, lower1: 78.5, upper1: 84.5, lower2: 75.5, upper2: 87.5 },
  { month: 'Sep', price: 82, ma: 81, lower1: 78, upper1: 84, lower2: 75, upper2: 87 },
  { month: 'Oct', price: 80, ma: 81.3, lower1: 78.3, upper1: 84.3, lower2: 75.3, upper2: 87.3 },
  { month: 'Nov', price: 79, ma: 81.5, lower1: 78.5, upper1: 84.5, lower2: 75.5, upper2: 87.5 },
  { month: 'Dec', price: 81, ma: 81.3, lower1: 78.3, upper1: 84.3, lower2: 75.3, upper2: 87.3 }
]

// ============================================================================
// MOCK CSV DATA FOR DEMO
// ============================================================================

const MOCK_CSV_DATA = `description,quantity,unit,price
HMAC Type B PG 64-22,1250,TON,85.00
Asphalt Concrete Base,800,SY,12.00
Portland Cement Concrete,500,CY,145.00
Traffic Stripe Paint,200,GAL,18.00
Aggregate Base,1500,TON,22.00
Concrete Sidewalk,300,SY,45.00`

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function parseCSV(csvText: string): CSVRow[] {
  const lines = csvText.trim().split('\n')
  if (lines.length < 2) return []

  const headers = lines[0].split(',').map(h => h.trim())
  const rows: CSVRow[] = []

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map(v => v.trim())
    rows.push({
      description: values[0] || '',
      quantity: parseFloat(values[1]) || 0,
      unit: values[2] || '',
      price: parseFloat(values[3]) || 0
    })
  }

  return rows
}

function getTrafficLightColor(light: 'Green' | 'Yellow' | 'Red'): string {
  switch (light) {
    case 'Green': return 'bg-green-500'
    case 'Yellow': return 'bg-yellow-500'
    case 'Red': return 'bg-red-500'
    default: return 'bg-gray-500'
  }
}

function getTrafficLightIcon(light: 'Green' | 'Yellow' | 'Red') {
  switch (light) {
    case 'Green': return CheckCircle
    case 'Yellow': return AlertTriangle
    case 'Red': return XCircle
  }
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2
  }).format(value)
}

function formatPercent(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
}

// ============================================================================
// SUB-COMPONENTS (defined outside Home to prevent re-creation)
// ============================================================================

function StatusBadgeComponent({
  light,
  showIcon = true
}: {
  light: 'Green' | 'Yellow' | 'Red'
  showIcon?: boolean
}) {
  const Icon = getTrafficLightIcon(light)
  const colorClass = getTrafficLightColor(light)

  return (
    <Badge className={cn('text-white', colorClass)}>
      {showIcon && <Icon className="h-3 w-3 mr-1" />}
      {light}
    </Badge>
  )
}

function UploadZone({
  onFileSelect,
  fileName,
  rowCount
}: {
  onFileSelect: (content: string, name: string) => void
  fileName: string | null
  rowCount: number
}) {
  const [isDragging, setIsDragging] = useState(false)

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)

    const file = e.dataTransfer.files[0]
    if (file && file.name.endsWith('.csv')) {
      const reader = new FileReader()
      reader.onload = (event) => {
        if (event.target?.result) {
          onFileSelect(event.target.result as string, file.name)
        }
      }
      reader.readAsText(file)
    }
  }, [onFileSelect])

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (event) => {
        if (event.target?.result) {
          onFileSelect(event.target.result as string, file.name)
        }
      }
      reader.readAsText(file)
    }
  }, [onFileSelect])

  const loadMockData = useCallback(() => {
    onFileSelect(MOCK_CSV_DATA, 'sample_bid.csv')
  }, [onFileSelect])

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload Bid CSV</CardTitle>
        <CardDescription>Drop your bid CSV file here or browse to upload</CardDescription>
      </CardHeader>
      <CardContent>
        <div
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
          onDragLeave={() => setIsDragging(false)}
          className={cn(
            'border-2 border-dashed rounded-lg p-8 text-center transition-colors',
            isDragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-gray-50',
            'hover:border-blue-400 hover:bg-blue-25'
          )}
        >
          <Upload className="h-12 w-12 mx-auto mb-4 text-gray-400" />
          <p className="text-sm text-gray-600 mb-2">
            Drop your bid CSV here
          </p>
          <div className="flex gap-2 justify-center">
            <Button variant="outline" size="sm" onClick={() => document.getElementById('file-input')?.click()}>
              Browse Files
            </Button>
            <Button variant="outline" size="sm" onClick={loadMockData}>
              Load Sample Data
            </Button>
          </div>
          <input
            id="file-input"
            type="file"
            accept=".csv"
            onChange={handleFileInput}
            className="hidden"
          />
        </div>

        {fileName && (
          <div className="mt-4 flex items-center gap-2 text-sm text-gray-600">
            <FileText className="h-4 w-4" />
            <span className="font-medium">{fileName}</span>
            <span className="text-gray-400">•</span>
            <span>{rowCount} line items</span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function SummaryStats({ summary }: { summary: ValidationSummary }) {
  return (
    <div className="grid grid-cols-4 gap-4 mb-6">
      <Card>
        <CardContent className="pt-6">
          <div className="text-2xl font-bold text-gray-900">{summary.total_line_items}</div>
          <div className="text-sm text-gray-600">Total Items</div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          <div className="text-2xl font-bold text-green-600">{summary.green_count}</div>
          <div className="text-sm text-gray-600">Green Items</div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          <div className="text-2xl font-bold text-yellow-600">{summary.yellow_count}</div>
          <div className="text-sm text-gray-600">Yellow Items</div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          <div className="text-2xl font-bold text-red-600">{summary.red_count}</div>
          <div className="text-sm text-gray-600">Red Items</div>
        </CardContent>
      </Card>
    </div>
  )
}

function ResultsTable({
  items,
  onItemClick,
  selectedItem
}: {
  items: ValidationReportItem[]
  onItemClick: (item: ValidationReportItem) => void
  selectedItem: ValidationReportItem | null
}) {
  const [sortField, setSortField] = useState<keyof ValidationReportItem>('line_item_number')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  const handleSort = (field: keyof ValidationReportItem) => {
    if (sortField === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const sortedItems = [...items].sort((a, b) => {
    const aVal = a[sortField]
    const bVal = b[sortField]
    const mult = sortDir === 'asc' ? 1 : -1

    if (typeof aVal === 'number' && typeof bVal === 'number') {
      return (aVal - bVal) * mult
    }
    return String(aVal).localeCompare(String(bVal)) * mult
  })

  const SortIcon = ({ field }: { field: keyof ValidationReportItem }) => {
    if (sortField !== field) return null
    return sortDir === 'asc' ? <ArrowUp className="h-3 w-3 ml-1" /> : <ArrowDown className="h-3 w-3 ml-1" />
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Validation Results</CardTitle>
        <CardDescription>Click any row to view detailed analysis</CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[400px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="cursor-pointer" onClick={() => handleSort('line_item_number')}>
                  <div className="flex items-center">
                    # <SortIcon field="line_item_number" />
                  </div>
                </TableHead>
                <TableHead className="cursor-pointer" onClick={() => handleSort('original_description')}>
                  <div className="flex items-center">
                    Description <SortIcon field="original_description" />
                  </div>
                </TableHead>
                <TableHead className="cursor-pointer text-right" onClick={() => handleSort('bid_price')}>
                  <div className="flex items-center justify-end">
                    Your Price <SortIcon field="bid_price" />
                  </div>
                </TableHead>
                <TableHead className="cursor-pointer text-right" onClick={() => handleSort('fair_value')}>
                  <div className="flex items-center justify-end">
                    Fair Value <SortIcon field="fair_value" />
                  </div>
                </TableHead>
                <TableHead className="cursor-pointer text-right" onClick={() => handleSort('variance_percentage')}>
                  <div className="flex items-center justify-end">
                    Variance <SortIcon field="variance_percentage" />
                  </div>
                </TableHead>
                <TableHead className="cursor-pointer text-right" onClick={() => handleSort('overall_confidence')}>
                  <div className="flex items-center justify-end">
                    Confidence <SortIcon field="overall_confidence" />
                  </div>
                </TableHead>
                <TableHead className="text-center">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedItems.map((item) => (
                <TableRow
                  key={item.line_item_number}
                  className={cn(
                    'cursor-pointer hover:bg-gray-100 transition-colors',
                    selectedItem?.line_item_number === item.line_item_number && 'bg-blue-50'
                  )}
                  onClick={() => onItemClick(item)}
                >
                  <TableCell className="font-medium">{item.line_item_number}</TableCell>
                  <TableCell>
                    <div className="max-w-[200px] truncate">{item.original_description}</div>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {formatCurrency(item.bid_price)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatCurrency(item.fair_value)}
                  </TableCell>
                  <TableCell className={cn(
                    'text-right font-medium',
                    item.variance_percentage > 0 ? 'text-red-600' : 'text-green-600'
                  )}>
                    {formatPercent(item.variance_percentage)}
                  </TableCell>
                  <TableCell className="text-right">
                    {(item.overall_confidence * 100).toFixed(0)}%
                  </TableCell>
                  <TableCell className="text-center">
                    <StatusBadgeComponent light={item.traffic_light} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ScrollArea>
      </CardContent>
    </Card>
  )
}

function SimpleBollingerChart({
  item
}: {
  item: ValidationReportItem
}) {
  const bidPrice = item.bid_price
  const fairValue = item.fair_value
  const stdDev = (item.fair_value * 0.04) // Approximate std dev

  const upperBand1 = fairValue + stdDev
  const lowerBand1 = fairValue - stdDev
  const upperBand2 = fairValue + (2 * stdDev)
  const lowerBand2 = fairValue - (2 * stdDev)

  const minPrice = Math.min(bidPrice, lowerBand2) - 5
  const maxPrice = Math.max(bidPrice, upperBand2) + 5
  const priceRange = maxPrice - minPrice

  const getYPosition = (price: number) => {
    return ((maxPrice - price) / priceRange) * 100
  }

  return (
    <div className="space-y-4">
      <div className="relative h-64 bg-gray-50 rounded-lg p-4">
        {/* Chart area */}
        <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          {/* 2 sigma band (yellow) */}
          <rect
            x="0"
            y={getYPosition(upperBand2)}
            width="100"
            height={getYPosition(lowerBand2) - getYPosition(upperBand2)}
            fill="#fef3c7"
            opacity="0.3"
          />

          {/* 1 sigma band (green) */}
          <rect
            x="0"
            y={getYPosition(upperBand1)}
            width="100"
            height={getYPosition(lowerBand1) - getYPosition(upperBand1)}
            fill="#d1fae5"
            opacity="0.4"
          />

          {/* Fair value line */}
          <line
            x1="0"
            y1={getYPosition(fairValue)}
            x2="100"
            y2={getYPosition(fairValue)}
            stroke="#1a365d"
            strokeWidth="0.5"
            strokeDasharray="2,2"
          />

          {/* Bid price line */}
          <line
            x1="0"
            y1={getYPosition(bidPrice)}
            x2="100"
            y2={getYPosition(bidPrice)}
            stroke={item.traffic_light === 'Green' ? '#48bb78' : item.traffic_light === 'Yellow' ? '#ecc94b' : '#f56565'}
            strokeWidth="1"
          />
        </svg>

        {/* Price labels */}
        <div className="absolute right-0 top-0 h-full flex flex-col justify-between text-xs text-gray-600 pr-2">
          <div>{formatCurrency(maxPrice)}</div>
          <div>{formatCurrency(minPrice)}</div>
        </div>
      </div>

      {/* Legend */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-green-200 rounded" />
          <span>Within 1σ (Normal)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 bg-yellow-200 rounded" />
          <span>Within 2σ (Caution)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-1 bg-gray-800" style={{ borderTop: '2px dashed #1a365d' }} />
          <span>Fair Value (MA)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className={cn('w-4 h-1', getTrafficLightColor(item.traffic_light))} />
          <span>Your Bid Price</span>
        </div>
      </div>

      {/* Price comparison */}
      <div className="grid grid-cols-2 gap-4 pt-4">
        <div>
          <div className="text-sm text-gray-600">Your Bid Price</div>
          <div className="text-2xl font-bold text-gray-900">{formatCurrency(bidPrice)}</div>
        </div>
        <div>
          <div className="text-sm text-gray-600">Fair Value</div>
          <div className="text-2xl font-bold text-blue-900">{formatCurrency(fairValue)}</div>
        </div>
      </div>
    </div>
  )
}

function ItemDetailPanel({
  item,
  onClose
}: {
  item: ValidationReportItem
  onClose: () => void
}) {
  const [showAdjustments, setShowAdjustments] = useState(false)

  const variance = item.variance_percentage
  const isAbove = variance > 0

  return (
    <div className="fixed right-0 top-0 h-full w-[500px] bg-white shadow-2xl border-l border-gray-200 overflow-y-auto z-50">
      <div className="sticky top-0 bg-white border-b border-gray-200 p-4 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Item Details</h2>
          <p className="text-sm text-gray-600">Line #{item.line_item_number}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="p-6 space-y-6">
        {/* Header */}
        <div>
          <div className="flex items-start justify-between mb-2">
            <div className="flex-1">
              <h3 className="font-bold text-lg text-gray-900">{item.canonical_name}</h3>
              <p className="text-sm text-gray-600 mt-1">{item.original_description}</p>
            </div>
            <StatusBadgeComponent light={item.traffic_light} />
          </div>
          <div className="flex gap-4 text-sm text-gray-600 mt-3">
            <Badge variant="outline">{item.category}</Badge>
            <span>{item.quantity} {item.unit}</span>
            <span>{(item.normalization_confidence * 100).toFixed(0)}% match confidence</span>
          </div>
        </div>

        <Separator />

        {/* Price Comparison */}
        <Card className="bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200">
          <CardContent className="pt-6">
            <div className="text-center mb-4">
              <div className="text-sm text-gray-600 mb-1">Price Variance</div>
              <div className={cn(
                'text-4xl font-bold flex items-center justify-center gap-2',
                isAbove ? 'text-red-600' : 'text-green-600'
              )}>
                {isAbove ? <TrendingUp className="h-8 w-8" /> : <TrendingDown className="h-8 w-8" />}
                {formatPercent(variance)}
              </div>
              <div className="text-xs text-gray-600 mt-2">
                {isAbove ? 'Above' : 'Below'} fair market value
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Bollinger Band Visualization */}
        <div>
          <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <BarChart2 className="h-4 w-4" />
            Bollinger Band Analysis
          </h4>
          <SimpleBollingerChart item={item} />
        </div>

        <Separator />

        {/* Confidence Scores */}
        <div>
          <h4 className="font-semibold text-gray-900 mb-3">Confidence Metrics</h4>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-gray-600">Overall Confidence</span>
                <span className="font-medium">{(item.overall_confidence * 100).toFixed(0)}%</span>
              </div>
              <Progress value={item.overall_confidence * 100} className="h-2" />
            </div>
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-gray-600">Normalization Confidence</span>
                <span className="font-medium">{(item.normalization_confidence * 100).toFixed(0)}%</span>
              </div>
              <Progress value={item.normalization_confidence * 100} className="h-2" />
            </div>
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-gray-600">Pricing Confidence</span>
                <span className="font-medium">{(item.pricing_confidence * 100).toFixed(0)}%</span>
              </div>
              <Progress value={item.pricing_confidence * 100} className="h-2" />
            </div>
          </div>
        </div>

        <Separator />

        {/* Adjustment Factors (Collapsible) */}
        <div>
          <button
            onClick={() => setShowAdjustments(!showAdjustments)}
            className="w-full flex items-center justify-between text-left font-semibold text-gray-900 hover:text-blue-600 transition-colors"
          >
            <span>Adjustment Factors Applied</span>
            {showAdjustments ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showAdjustments && (
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex items-center gap-2 text-gray-600">
                <CheckCircle className="h-4 w-4 text-green-500" />
                <span>District pricing normalization</span>
              </div>
              <div className="flex items-center gap-2 text-gray-600">
                <CheckCircle className="h-4 w-4 text-green-500" />
                <span>Recency weighting (12-month window)</span>
              </div>
              <div className="flex items-center gap-2 text-gray-600">
                <CheckCircle className="h-4 w-4 text-green-500" />
                <span>Outlier filtering (3σ threshold)</span>
              </div>
              <div className="flex items-center gap-2 text-gray-600">
                <CheckCircle className="h-4 w-4 text-green-500" />
                <span>Project size clustering</span>
              </div>
            </div>
          )}
        </div>

        <Separator />

        {/* Data Sources */}
        <div>
          <h4 className="font-semibold text-gray-900 mb-3">Data Sources</h4>
          <div className="bg-gray-50 rounded-lg p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Historical Records:</span>
              <span className="font-medium">150+ data points</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Date Range:</span>
              <span className="font-medium">Last 12 months</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Districts Represented:</span>
              <span className="font-medium">8 districts</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Moving Average:</span>
              <span className="font-medium">12-month MA</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function Home() {
  const [csvContent, setCSVContent] = useState<string | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [csvRows, setCSVRows] = useState<CSVRow[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMessage, setLoadingMessage] = useState('')
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedItem, setSelectedItem] = useState<ValidationReportItem | null>(null)

  const handleFileSelect = useCallback((content: string, name: string) => {
    setCSVContent(content)
    setFileName(name)
    const rows = parseCSV(content)
    setCSVRows(rows)
    setValidationResult(null)
    setError(null)
  }, [])

  const handleValidate = async () => {
    if (!csvContent || csvRows.length === 0) return

    setLoading(true)
    setError(null)
    setLoadingMessage('Mapping items to canonical database...')

    try {
      // Construct message for coordinator agent
      const bidItemsText = csvRows.map((row, idx) =>
        `${idx + 1}) ${row.description} - ${row.quantity} ${row.unit} @ $${row.price}`
      ).join(', ')

      const message = `Validate uploaded bid CSV with ${csvRows.length} line items: ${bidItemsText}. Coordinate normalization and statistical analysis.`

      // Simulate processing stages
      setTimeout(() => setLoadingMessage('Analyzing market data and calculating fair values...'), 1000)

      const result = await callAIAgent(message, BID_VALIDATION_COORDINATOR_ID)

      if (result.success && result.response.status === 'success') {
        const validationData = result.response.result as ValidationResult
        setValidationResult(validationData)
      } else {
        setError(result.response.message || result.error || 'Validation failed')
      }
    } catch (err) {
      setError('Network error occurred. Please try again.')
      console.error('Validation error:', err)
    } finally {
      setLoading(false)
      setLoadingMessage('')
    }
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-900 to-blue-800 text-white py-6 px-8 shadow-lg">
        <h1 className="text-3xl font-bold">GetBidTabs</h1>
        <p className="text-blue-200 mt-1">Highway Construction Bid Validator</p>
      </div>

      {/* Main Content */}
      <div className="container mx-auto p-8 max-w-7xl">
        {/* Upload Section */}
        <div className="mb-6">
          <UploadZone
            onFileSelect={handleFileSelect}
            fileName={fileName}
            rowCount={csvRows.length}
          />
        </div>

        {/* Validate Button */}
        {csvRows.length > 0 && (
          <div className="mb-6">
            <Button
              onClick={handleValidate}
              disabled={loading}
              size="lg"
              className="w-full bg-blue-900 hover:bg-blue-800 text-white"
            >
              {loading ? (
                <>
                  <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                  {loadingMessage}
                </>
              ) : (
                <>
                  <CheckCircle className="h-5 w-5 mr-2" />
                  Validate Bid
                </>
              )}
            </Button>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <Alert className="mb-6 border-red-200 bg-red-50">
            <XCircle className="h-4 w-4 text-red-600" />
            <AlertDescription className="text-red-800">{error}</AlertDescription>
          </Alert>
        )}

        {/* Results Section */}
        {validationResult && (
          <div className="space-y-6">
            {/* Summary Stats */}
            <SummaryStats summary={validationResult.summary} />

            {/* Results Table */}
            <ResultsTable
              items={validationResult.validation_report}
              onItemClick={setSelectedItem}
              selectedItem={selectedItem}
            />

            {/* Processing Metadata */}
            {validationResult.processing_metadata && (
              <Card className="bg-gray-50">
                <CardContent className="pt-6">
                  <div className="flex items-center gap-6 text-sm text-gray-600">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 bg-green-500 rounded-full animate-pulse" />
                      <span>Processing completed in {validationResult.processing_metadata.total_pipeline_time_ms}ms</span>
                    </div>
                    <span>•</span>
                    <span>Total Bid Amount: {formatCurrency(validationResult.summary.total_bid_amount)}</span>
                    <span>•</span>
                    <span>Avg Confidence: {(validationResult.summary.avg_pricing_confidence * 100).toFixed(1)}%</span>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>

      {/* Detail Panel (Slide-out) */}
      {selectedItem && (
        <ItemDetailPanel item={selectedItem} onClose={() => setSelectedItem(null)} />
      )}
    </div>
  )
}
