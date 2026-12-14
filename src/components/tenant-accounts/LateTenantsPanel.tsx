'use client'

import PaymentIntelligenceModal from '@/components/tenant-accounts/PaymentIntelligenceModal'

import { useEffect, useState, useMemo } from 'react'
import { ExclamationTriangleIcon, EnvelopeIcon, CurrencyDollarIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { downloadAsPDF, downloadAsWord } from '@/lib/form-downloads'
import { generateNoticeHTML } from '@/lib/form-html-generator'
import { EjectmentFormDownloadActions } from '@/components/EjectmentFormDownloadActions'
import { openPrintPreview, printFormDocument } from '@/lib/print-form'
import { TenantCommunicationActions } from '@/components/communications/TenantCommunicationActions'
import {
  TextTenantModal,
  type CommunicationTarget,
} from '@/components/communications/TextTenantModal'

type LateTenantsPanelProps = {
  /** When true, hide the standalone page title (parent Tenant Accounts shell owns chrome). */
  embedded?: boolean
}

export default function LateTenantsPanel({ embedded = false }: LateTenantsPanelProps) {
  // Manual Text Tenant always available; provider send remains flagged server-side.
  const [summary, setSummary] = useState<any>({
    lateLeases: 0,
    totalLateOwed: 0,
    totalAllOwed: 0,
    thirtyPlusLate: 0,
    avgDaysLate: 0
  })
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({
    daysLate: 'all',
    cadence: 'all',
    property: 'all',
    search: ''
  })
  const [expandedTenant, setExpandedTenant] = useState<string | null>(null)
  const [selectedPeriod, setSelectedPeriod] = useState<{tenant: any, period: any} | null>(null)
  const [showPeriodModal, setShowPeriodModal] = useState(false)
  const [viewMode, setViewMode] = useState<'detailed' | 'condensed'>('condensed')
  const [sortField, setSortField] = useState<string>('daysLate')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc')
  const [showPaymentsModal, setShowPaymentsModal] = useState(false)
  const [commTarget, setCommTarget] = useState<CommunicationTarget | null>(null)
  const [intelligenceLease, setIntelligenceLease] = useState<string | null>(null)
  const [selectedTenantPayments, setSelectedTenantPayments] = useState<any[]>([])
  const [selectedTenantInfo, setSelectedTenantInfo] = useState<any>(null)
  const [allLateTenants, setAllLateTenants] = useState<any[]>([])
  const [showGenerateModal, setShowGenerateModal] = useState(false)
  const [selectedTenantForGenerate, setSelectedTenantForGenerate] = useState<string>('')
  const [selectedCounty, setSelectedCounty] = useState<string>('')
  const [generatingForm, setGeneratingForm] = useState(false)
  const [formType, setFormType] = useState<'notice' | 'ejectment' | 'both'>('notice')
  const [ejectmentReason, setEjectmentReason] = useState<'nonpayment' | 'endtenancy' | 'violation'>('nonpayment')
  const [violationDescription, setViolationDescription] = useState('')
  const [formDate, setFormDate] = useState(() => new Date().toISOString().split('T')[0])
  const [generatedForms, setGeneratedForms] = useState<any>(null)
  const [showFormsModal, setShowFormsModal] = useState(false)
  const [downloadFormat, setDownloadFormat] = useState<'pdf' | 'docx'>('pdf')

  useEffect(() => {
    fetchLateTenants()
    const refresh = () => {
      if (document.visibilityState === 'visible') void fetchLateTenants()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const fetchLateTenants = async () => {
    try {
      // Use server business date (America/New_York) — do not send client UTC today.
      const timestamp = new Date().getTime()
      const response = await fetch(`/api/late-tenants?t=${timestamp}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache'
        }
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        console.error('Late tenants API error')
        throw new Error(errorData.error || 'Failed to fetch late tenants')
      }

      const data = await response.json()
      setAllLateTenants(data?.rows || [])
      setSummary({
        lateLeases: data?.summary?.lateLeases ?? 0,
        totalLateOwed: data?.summary?.totalLateOwed ?? 0,
        totalAllOwed: data?.summary?.totalAllOwed ?? 0,
        thirtyPlusLate: data?.summary?.thirtyPlusLate ?? 0,
        avgDaysLate: data?.summary?.avgDaysLate ?? 0,
        version: data?.version || 'unknown'
      })
    } catch (error) {
      console.error('Error fetching late tenants')
      setAllLateTenants([])
    } finally {
      setLoading(false)
    }
  }

  // Filter and sort late tenants
  const filteredLateTenants = useMemo(() => {
    let filtered = allLateTenants.filter(tenant => {
      // Days late filter
      if (filters.daysLate !== 'all') {
        const minDays = parseInt(filters.daysLate)
        if (tenant.daysLate < minDays) return false
      }

      // Cadence filter
      if (filters.cadence !== 'all') {
        const tenantCadence = tenant.lease?.rent_cadence?.toLowerCase() || ''
        if (filters.cadence === 'weekly' && !tenantCadence.includes('weekly')) return false
        if (filters.cadence === 'biweekly' && !tenantCadence.includes('bi') && !tenantCadence.includes('bi-weekly')) return false
        if (filters.cadence === 'monthly' && !tenantCadence.includes('monthly')) return false
      }

      // Search filter
      if (filters.search) {
        const searchTerm = filters.search.toLowerCase()
        const tenantName = tenant.tenant?.full_name?.toLowerCase() || ''
        const propertyName = tenant.property?.name?.toLowerCase() || ''
        const propertyAddress = tenant.property?.address?.toLowerCase() || ''
        
        if (!tenantName.includes(searchTerm) && 
            !propertyName.includes(searchTerm) && 
            !propertyAddress.includes(searchTerm)) {
          return false
        }
      }

      return true
    })

    // Sort filtered tenants
    filtered.sort((a, b) => {
      let aValue: any
      let bValue: any

      switch (sortField) {
        case 'daysLate':
          aValue = a.daysLate || 0
          bValue = b.daysLate || 0
          break
        case 'tenant':
          aValue = (a.tenant?.full_name || '').toLowerCase()
          bValue = (b.tenant?.full_name || '').toLowerCase()
          break
        case 'property':
          aValue = (a.property?.name || '').toLowerCase()
          bValue = (b.property?.name || '').toLowerCase()
          break
        case 'accountTotalOwed':
        case 'totalOwedLate':
          aValue = a.accountTotalOwed ?? a.totalOwedLate ?? 0
          bValue = b.accountTotalOwed ?? b.totalOwedLate ?? 0
          break
        case 'cadence':
          aValue = (a.lease?.rent_cadence || '').toLowerCase()
          bValue = (b.lease?.rent_cadence || '').toLowerCase()
          break
        default:
          aValue = ''
          bValue = ''
      }

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1
      return 0
    })

    return filtered
  }, [allLateTenants, filters, sortField, sortDirection])

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  // Use filteredLateTenants directly - no need for separate lateTenants state

  const handleEmail = (email: string) => {
    window.open(`mailto:${email}`)
  }

  const toggleTenantDetails = (tenantId: string) => {
    setExpandedTenant(expandedTenant === tenantId ? null : tenantId)
  }

  const handlePeriodClick = (tenant: any, period: any) => {
    setSelectedPeriod({ tenant, period })
    setShowPeriodModal(true)
  }

  const handleAddPayment = () => {
    const leaseId =
      selectedPeriod?.tenant?.leaseId ||
      selectedPeriod?.tenant?.lease?.id ||
      selectedPeriod?.tenant?.lease_id ||
      null
    setShowPeriodModal(false)
    if (leaseId) {
      window.location.href = `/payments?focusLease=${encodeURIComponent(String(leaseId))}`
      return
    }
    window.location.href = '/payments'
  }

  const handleWaiveLateFeeForPeriod = async () => {
    if (!selectedPeriod) return
    const invoice = selectedPeriod.period
    const amountLate = Number(invoice.amount_late || 0)
    if (
      amountLate <= 0 ||
      invoice.late_fee_waived ||
      !['OPEN', 'PARTIAL'].includes(String(invoice.status || '').toUpperCase())
    ) {
      return
    }
    if (
      !window.confirm(
        `Waive the $${amountLate.toFixed(2)} late fee for invoice due ${invoice.due_date}? Rent, other charges, payments, dates, and invoice identity will remain unchanged.`,
      )
    ) {
      return
    }

    try {
      const response = await fetch(`/api/invoices/${invoice.id}/waive-late-fee`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmed: true }),
        cache: 'no-store',
      })

      const result = await response.json()

      if (response.ok) {
        // Close the modal and refresh the data
        setShowPeriodModal(false)
        setSelectedPeriod(null)
        await fetchLateTenants()
        alert(
          `Late fee waived. Balance $${Number(result.before?.balanceDue || 0).toFixed(2)} → $${Number(result.after?.balanceDue || 0).toFixed(2)}.`,
        )
      } else {
        alert(`Error: ${result.details || result.error}`)
      }
    } catch (error) {
      console.error('Error waiving late fee for period')
      alert('Failed to waive late fee. Please try again.')
    }
  }

  const handleShowAllPayments = async (tenant: any) => {
    try {
      setSelectedTenantInfo(tenant)
      const response = await fetch(`/api/payments?leaseId=${tenant.leaseId}&limit=100`)
      if (response.ok) {
        const payments = await response.json()
        setSelectedTenantPayments(payments)
        setShowPaymentsModal(true)
      } else {
        console.error('Failed to fetch payments')
      }
    } catch (error) {
      console.error('Error fetching payments')
    }
  }

  const handleGenerateForms = async () => {
    if (!selectedTenantForGenerate || !selectedCounty) {
      alert('Please select a property/tenant and county')
      return
    }

    const tenant = filteredLateTenants.find((t: any) => `${t.property.name} - ${t.tenant.full_name}` === selectedTenantForGenerate)
    if (!tenant) {
      alert('Selected tenant not found')
      return
    }

    if (formType === 'ejectment' || formType === 'both') {
      if (ejectmentReason === 'nonpayment' && !(tenant.accountTotalOwed ?? tenant.totalOwed ?? tenant.totalOwedLate)) {
        alert('No amount owed found for this tenant')
        return
      }
      if (ejectmentReason === 'violation' && !violationDescription.trim()) {
        alert('Please provide a description of the lease violation')
        return
      }
    }

    try {
      setGeneratingForm(true)

      const response = await fetch('/api/generate-ejectment-forms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tenantId: selectedTenantForGenerate,
          county: selectedCounty,
          formType,
          ejectmentReason,
          violationDescription,
          formDate,
          leaseId: tenant.leaseId || tenant.lease.id,
        }),
      })

      if (response.ok) {
        const forms = await response.json()
        setGeneratedForms(forms)
        setShowGenerateModal(false)
        setShowFormsModal(true)
      } else {
        const errorData = await response.json()
        alert(`Error generating forms: ${errorData.error || 'Unknown error'}`)
      }
    } catch (error) {
      console.error('Error generating forms')
      alert('Failed to generate forms. Please try again.')
    } finally {
      setGeneratingForm(false)
    }
  }

  const getDaysLateColor = (days: number) => {
    if (days >= 30) return 'text-red-600 bg-red-100'
    if (days >= 7) return 'text-orange-600 bg-orange-100'
    return 'text-yellow-600 bg-yellow-100'
  }

  const getDaysLateBorder = (days: number) => {
    if (days >= 30) return 'border-l-4 border-red-500'
    if (days >= 7) return 'border-l-4 border-orange-500'
    return 'border-l-4 border-yellow-500'
  }

  if (loading) {
    return (
      <div className="p-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-6"></div>
          <div className="space-y-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="bg-white p-6 rounded-lg shadow">
                <div className="h-4 bg-gray-200 rounded w-1/3 mb-2"></div>
                <div className="h-3 bg-gray-200 rounded w-1/2"></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={embedded ? '' : 'p-6'}>
      {!embedded && (
        <div className="mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Late Tenants</h1>
            <p className="text-gray-600 mt-2">Track overdue payments and manage late tenants</p>
          </div>
        </div>
      )}

      {/* Portfolio Totals Banner */}
      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6 mb-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-900">{summary.lateLeases}</div>
            <div className="text-sm text-gray-500">Late Leases</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-orange-600">
              ${summary.totalLateOwed.toLocaleString()}
            </div>
            <div className="text-sm text-gray-500">Total Late Owed</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-600">
              ${summary.totalAllOwed?.toLocaleString() || '0'}
            </div>
            <div className="text-sm text-gray-500">Total Owed (All)</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-red-600">
              {summary.thirtyPlusLate}
            </div>
            <div className="text-sm text-gray-500">30+ Days Late</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-900">
              {summary.avgDaysLate}
            </div>
            <div className="text-sm text-gray-500">Avg Days Late</div>
          </div>
        </div>
        <div className="flex justify-center mt-4">
          <button
            onClick={() => {
              setFormDate(new Date().toISOString().split('T')[0])
              setShowGenerateModal(true)
            }}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
          >
            Generate Forms
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Days Late</label>
            <select
              value={filters.daysLate}
              onChange={(e) => setFilters({...filters, daysLate: e.target.value})}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">All</option>
              <option value="1">≥1 day</option>
              <option value="7">≥7 days</option>
              <option value="14">≥14 days</option>
              <option value="30">≥30 days</option>
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Cadence</label>
            <select
              value={filters.cadence}
              onChange={(e) => setFilters({...filters, cadence: e.target.value})}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">All</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Bi-weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Property</label>
            <select
              value={filters.property}
              onChange={(e) => setFilters({...filters, property: e.target.value})}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">All Properties</option>
              {/* Property options would be populated from API */}
            </select>
          </div>
          
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1">Search</label>
            <input
              type="text"
              placeholder="Search tenant name or property address..."
              value={filters.search}
              onChange={(e) => setFilters({...filters, search: e.target.value})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
        </div>
        
        {/* View Mode Toggle */}
        <div className="mt-4 pt-4 border-t border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <span className="text-sm font-medium text-gray-700">View Mode:</span>
              <div className="flex bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => setViewMode('detailed')}
                  className={`px-3 py-1 text-sm font-medium rounded-md transition-colors ${
                    viewMode === 'detailed'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Detailed View
                </button>
                <button
                  onClick={() => setViewMode('condensed')}
                  className={`px-3 py-1 text-sm font-medium rounded-md transition-colors ${
                    viewMode === 'condensed'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Condensed View
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>


      {/* Late Tenants List */}
      <div className="space-y-4">
        {viewMode === 'detailed' ? (
          // Detailed View
          filteredLateTenants.map((tenant, index) => (
            <div
              key={index}
              className={`bg-white rounded-lg shadow p-4 ${getDaysLateBorder(tenant.daysLate)}`}
              onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button,a,input,select,textarea')) setIntelligenceLease(tenant.leaseId) }}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center mb-3">
                    <ExclamationTriangleIcon className="h-6 w-6 text-red-600 mr-3" />
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">
                        {tenant.property.name}
                      </h3>
                      <button type="button" className="text-sm text-gray-600 hover:underline" onClick={() => setIntelligenceLease(tenant.leaseId)}>{tenant.tenant.full_name}</button>
                      <p className="text-xs text-gray-500">{tenant.lease.rent_cadence} • Grace: 0 days</p>
                       <button type="button" className="text-xs text-blue-700 hover:underline" onClick={() => handleShowAllPayments(tenant)}>All payments</button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-3">
                    <div>
                      <p className="text-sm text-gray-500">Days Late</p>
                      <p className={`text-lg font-semibold ${getDaysLateColor(tenant.daysLate)}`}>
                        {tenant.daysLate}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-500"># Late Periods</p>
                      <p className="text-lg font-semibold text-gray-900">{tenant.totalLatePeriods || 0}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-500">Total Owed</p>
                      <p className="text-lg font-semibold text-gray-900">
                        ${(tenant.accountTotalOwed ?? tenant.totalOwed ?? tenant.totalOwedLate ?? 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {tenant.mostRecentPayment && (
                    <div className="mb-3">
                      <p className="text-sm text-gray-500">Most Recent Payment</p>
                      <p className="text-sm text-gray-900">
                        {new Date(tenant.mostRecentPayment.date).toLocaleDateString()} • 
                        ${tenant.mostRecentPayment.amount.toLocaleString()} • 
                        {tenant.mostRecentPayment.method}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center flex-wrap gap-2">
                      <TenantCommunicationActions
                        phone={tenant.tenant.phone}
                        size="lg"
                        textEnabled={true}
                        onText={() =>
                          setCommTarget({
                            tenantId: tenant.tenant.id,
                            tenantName:
                              tenant.tenant.full_name ||
                              `${tenant.tenant.first_name || ''} ${tenant.tenant.last_name || ''}`.trim() ||
                              'Tenant',
                            phone: tenant.tenant.phone,
                            propertyId: tenant.property?.id || null,
                            propertyLabel:
                              tenant.property?.address ||
                              tenant.property?.name ||
                              null,
                            leaseId: tenant.lease?.id || null,
                            leaseStatus: tenant.lease?.status || null,
                            templateContext: {
                              amount_due: `$${Number(tenant.accountTotalOwed ?? tenant.totalOwed ?? tenant.totalOwedLate ?? 0).toLocaleString()}`,
                            },
                          })
                        }
                      />
                      <button
                        onClick={() => handleEmail(tenant.tenant.email || '')}
                        className="flex items-center px-3 py-2 text-sm text-blue-600 hover:text-blue-800"
                      >
                        <EnvelopeIcon className="h-4 w-4 mr-1" />
                        Email
                      </button>
                    </div>
                    <button
                      onClick={() => toggleTenantDetails(tenant.lease.id)}
                      className="px-3 py-1 text-sm bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition-colors"
                    >
                      {expandedTenant === tenant.lease.id ? 'Hide Details' : 'Show Details'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col space-y-2 ml-6">
                  <button className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-700 text-sm">
                    Add Note
                  </button>
                </div>
              </div>
              
              {/* Expandable Late Periods Details */}
              {expandedTenant === tenant.lease.id && tenant.lateInvoices && (
                <div className="mt-3 pt-3 border-t border-gray-200">
                  <h4 className="text-sm font-medium text-gray-900 mb-2">Unpaid periods</h4>
                  <div className="space-y-2">
                    {tenant.lateInvoices.map((period: any, idx: number) => (
                      <div 
                        key={idx} 
                        className="flex justify-between items-center py-2 px-3 bg-red-50 rounded cursor-pointer hover:bg-red-100 transition-colors"
                        onClick={() => handlePeriodClick(tenant, period)}
                        title="Click to add payment or waive late fee for this period"
                      >
                        <div>
                          <span className="text-sm font-medium text-gray-900">
                            {new Date(String(period.due_date).split('T')[0] + 'T12:00:00').toLocaleDateString()}
                          </span>
                          <span className={`ml-2 text-xs ${period.isPastDue === false ? 'text-gray-500' : 'text-red-600'}`}>
                            {period.isPastDue === false ? 'Current' : 'Late'}
                          </span>
                          <span className="text-xs text-gray-500 ml-2">
                            Due Date
                          </span>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-medium text-red-600">
                            ${period.balance_due.toLocaleString()}
                          </div>
                          <div className="text-xs text-gray-500">
                            Paid: ${period.amount_paid.toLocaleString()} / ${period.amount_total.toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))
        ) : (
          // Condensed View
          <div className="bg-white rounded-lg shadow overflow-hidden">
            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th 
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                      onClick={() => handleSort('property')}
                    >
                      <div className="flex items-center">
                        Property Address
                        {sortField === 'property' && (
                          <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </div>
                    </th>
                    <th 
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                      onClick={() => handleSort('tenant')}
                    >
                      <div className="flex items-center">
                        Renter
                        {sortField === 'tenant' && (
                          <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </div>
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Last Paid Date
                    </th>
                    <th 
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                      onClick={() => handleSort('daysLate')}
                    >
                      <div className="flex items-center">
                        Late Periods
                        {sortField === 'daysLate' && (
                          <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </div>
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Total Late Fees
                    </th>
                    <th 
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                      onClick={() => handleSort('totalOwedLate')}
                    >
                      <div className="flex items-center">
                        Total Owed
                        {sortField === 'totalOwedLate' && (
                          <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </div>
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredLateTenants.map((tenant, index) => (
                    <tr 
                      key={index} 
                      className={`hover:bg-gray-50 cursor-pointer ${getDaysLateBorder(tenant.daysLate)}`}
                      onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button,a,input,select,textarea')) setIntelligenceLease(tenant.leaseId) }}
                      title="Double-click to view payment intelligence"
                    >
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <ExclamationTriangleIcon className="h-5 w-5 text-red-600 mr-2" />
                          <div>
                            <div className="text-sm font-medium text-gray-900">
                              {tenant.property.name}
                            </div>
                            <div className="text-sm text-gray-500">
                              {tenant.property.address || 'No address'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <button type="button" className="text-sm font-medium text-gray-900 hover:underline" onClick={() => setIntelligenceLease(tenant.leaseId)}>
                          {tenant.tenant.full_name}
                        </button>
                        <div className="text-sm text-gray-500">
                          {tenant.lease.rent_cadence}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">
                          {tenant.lastPaymentDate || tenant.mostRecentPayment?.date
                            ? new Date(
                                tenant.lastPaymentDate ||
                                  tenant.mostRecentPayment.date,
                              ).toLocaleDateString('en-US', { 
                                month: 'short', 
                                day: 'numeric', 
                                year: 'numeric' 
                              })
                            : <span className="text-gray-400">Never</span>
                          }
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">
                          {tenant.totalLatePeriods || 0}
                        </div>
                        <div className="text-xs text-gray-500">
                          {tenant.daysLate} days late
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-red-600">
                          ${(tenant.totalLateFees || 0).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          ${(tenant.accountTotalOwed ?? tenant.totalOwed ?? tenant.totalOwedLate ?? 0).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-sm font-medium">
                        <button type="button" className="text-blue-700 hover:underline" onClick={() => handleShowAllPayments(tenant)}>All payments</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="lg:hidden">
              {filteredLateTenants.map((tenant, index) => (
                <div 
                  key={index} 
                  className={`p-4 border-b border-gray-200 last:border-b-0 cursor-pointer ${getDaysLateBorder(tenant.daysLate)}`}
                  onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button,a,input,select,textarea')) setIntelligenceLease(tenant.leaseId) }}
                  title="Double-click to view payment intelligence"
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center flex-1">
                      <ExclamationTriangleIcon className="h-5 w-5 text-red-600 mr-2 flex-shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-gray-900 truncate">
                          {tenant.property.name}
                        </div>
                        <div className="text-xs text-gray-500 truncate">
                          {tenant.property.address || 'No address'}
                        </div>
                        <button type="button" className="text-sm text-gray-600 mt-1 hover:underline" onClick={() => setIntelligenceLease(tenant.leaseId)}>
                          {tenant.tenant.full_name}
                        </button>
                        <div className="text-xs text-gray-500">
                          {tenant.lease.rent_cadence}
                        </div>
                        <button type="button" className="text-xs text-blue-700 hover:underline" onClick={() => handleShowAllPayments(tenant)}>All payments</button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 mb-3">
                    <div>
                      <div className="text-xs text-gray-500">Late Periods</div>
                      <div className="text-sm font-medium text-gray-900">
                        {tenant.totalLatePeriods || 0}
                      </div>
                      <div className="text-xs text-gray-500">
                        {tenant.daysLate} days late
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-500">Late Fees</div>
                      <div className="text-sm font-medium text-red-600">
                        ${(tenant.totalLateFees || 0).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="mb-3">
                    <div className="text-xs text-gray-500">Total Owed</div>
                    <div className="text-lg font-semibold text-gray-900">
                      ${(tenant.accountTotalOwed ?? tenant.totalOwed ?? tenant.totalOwedLate ?? 0).toLocaleString()}
                    </div>
                  </div>

                  <p className="text-xs text-gray-500">
                    Open a late period to review or waive its existing fee.
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {filteredLateTenants.length === 0 && (
        <div className="text-center py-12">
          <ExclamationTriangleIcon className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">No late tenants found</h3>
          <p className="text-gray-500">All tenants are up to date with their payments.</p>
        </div>
      )}

      {/* Period Action Modal */}
      {showPeriodModal && selectedPeriod && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-medium text-gray-900">Period Actions</h3>
                <button
                  onClick={() => setShowPeriodModal(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>
            </div>

            <div className="px-6 py-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Property</label>
                  <div className="p-3 bg-gray-50 rounded-lg">
                    <div className="font-medium text-gray-900">{selectedPeriod.tenant.property.name}</div>
                    <div className="text-sm text-gray-500">{selectedPeriod.tenant.tenant.full_name}</div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Late Period</label>
                  <div className="p-3 bg-red-50 rounded-lg">
                    <div className="font-medium text-gray-900">
                      {new Date(selectedPeriod.period.due_date).toLocaleDateString()}
                    </div>
                    <div className="text-sm text-red-600">
                      Owed: ${Number(selectedPeriod.period.balance_due || 0).toLocaleString()} 
                      (Paid: ${Number(selectedPeriod.period.amount_paid || 0).toLocaleString()} / ${Number(selectedPeriod.period.amount_total || 0).toLocaleString()})
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Payment Amount</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={selectedPeriod.period.balance_due}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Enter payment amount"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-200 flex justify-end space-x-3">
              <button
                onClick={() => setShowPeriodModal(false)}
                className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
              >
                Cancel
              </button>
              {Number(selectedPeriod.period.amount_late || 0) > 0 &&
                !selectedPeriod.period.late_fee_waived &&
                ['OPEN', 'PARTIAL'].includes(String(selectedPeriod.period.status || '').toUpperCase()) && (
                  <button
                    onClick={handleWaiveLateFeeForPeriod}
                    className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors"
                  >
                    Waive Fee
                  </button>
                )}
              {selectedPeriod.period.late_fee_waived && (
                <span className="px-3 py-2 rounded bg-gray-100 text-gray-700 text-sm font-medium">
                  Waived
                </span>
              )}
              <button
                onClick={handleAddPayment}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                Add Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {intelligenceLease && <PaymentIntelligenceModal leaseId={intelligenceLease} onClose={() => setIntelligenceLease(null)} />}
      {/* Payments Modal */}
      {showPaymentsModal && selectedTenantInfo && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[80vh] overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-medium text-gray-900">All Payments</h3>
                  <p className="text-sm text-gray-500">
                    {selectedTenantInfo.property.name} - {selectedTenantInfo.tenant.full_name}
                  </p>
                </div>
                <button
                  onClick={() => setShowPaymentsModal(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>
            </div>

            <div className="px-6 py-4 overflow-y-auto max-h-[60vh]">
              {selectedTenantPayments.length > 0 ? (
                <div className="space-y-4">
                  {/* Summary Header */}
                  <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                    <div className="text-sm font-medium text-red-800 mb-2">Current Status</div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <div className="text-red-600 font-medium">Amount Owed</div>
                        <div className="text-gray-900">${(selectedTenantInfo?.accountTotalOwed ?? selectedTenantInfo?.totalOwed ?? selectedTenantInfo?.totalOwedLate ?? 0).toLocaleString()}</div>
                      </div>
                      <div>
                        <div className="text-red-600 font-medium">Date Owed</div>
                        <div className="text-gray-900">
                          {selectedTenantInfo?.daysLate ? `${selectedTenantInfo.daysLate} days ago` : 'N/A'}
                        </div>
                      </div>
                      <div>
                        <div className="text-red-600 font-medium">Late Fee Owed</div>
                        <div className="text-gray-900">${selectedTenantInfo?.totalLateFees?.toLocaleString() || '0'}</div>
                      </div>
                      <div>
                        <div className="text-red-600 font-medium">Status</div>
                        <div className="text-gray-900">
                          {selectedTenantInfo?.totalOwedLate > 0 ? 'Overdue' : 'Current'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Late Invoices Breakdown */}
                  <div className="space-y-2">
                    <div className="text-sm font-medium text-gray-700 mb-2">Late Invoices Breakdown</div>
                    {selectedTenantInfo?.lateInvoices?.map((invoice: {
                      balance_due: number
                      due_date: string
                      period_start: string
                      period_end: string
                      days_late: number
                      amount_total: number
                      amount_paid: number
                      amount_late: number
                      status: string
                    }, index: number) => (
                      <div key={index} className="bg-red-50 border border-red-200 rounded-lg p-3">
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <div className="flex items-center space-x-4 mb-2">
                              <div className="text-sm font-medium text-gray-900">
                                ${invoice.balance_due.toLocaleString()} owed
                              </div>
                              <div className="text-sm text-gray-500">
                                Due: {new Date(invoice.due_date).toLocaleDateString()}
                              </div>
                              <div className="text-xs text-red-600 font-medium">
                                {invoice.days_late} days late
                              </div>
                            </div>
                            <div className="text-xs text-gray-500">
                              Period: {new Date(invoice.period_start).toLocaleDateString()} - {new Date(invoice.period_end).toLocaleDateString()}
                            </div>
                            <div className="text-xs text-gray-500">
                              Original: ${invoice.amount_total.toLocaleString()} | Paid: ${invoice.amount_paid.toLocaleString()}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-medium text-red-600">
                              Late Fee: ${invoice.amount_late.toLocaleString()}
                            </div>
                            <div className="text-xs text-gray-500">
                              {invoice.status}
                            </div>
                          </div>
                        </div>
                      </div>
                    )) || (
                      <div className="text-center py-4 text-gray-500">
                        No late invoices found
                      </div>
                    )}
                  </div>

                  {/* Payment History - Collapsed View */}
                  <div className="space-y-2">
                    <div className="text-sm font-medium text-gray-700 mb-2">Payment History</div>
                    {selectedTenantPayments.map((payment, index) => (
                      <div key={index} className="bg-gray-50 rounded-lg p-3">
                        <div className="flex justify-between items-center">
                          <div className="flex items-center space-x-4">
                            <div className="text-sm font-medium text-gray-900">
                              ${payment.amount.toLocaleString()}
                            </div>
                            <div className="text-sm text-gray-500">
                              {new Date(payment.payment_date).toLocaleDateString()}
                            </div>
                            <div className="text-xs text-gray-400">
                              {payment.payment_method} • {payment.payment_type}
                            </div>
                          </div>
                          <div className="flex items-center space-x-2">
                            <span className="text-xs text-gray-500">
                              {payment.status}
                            </span>
                            {payment.notes && (
                              <div className="text-xs text-gray-400 max-w-xs truncate" title={payment.notes}>
                                {payment.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8">
                  <CurrencyDollarIcon className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No payments found</h3>
                  <p className="text-gray-500">No payment history available for this tenant.</p>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-gray-200 flex justify-end">
              <button
                onClick={() => setShowPaymentsModal(false)}
                className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generate Forms Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
              <h2 className="text-xl font-semibold text-gray-900">Generate Legal Forms</h2>
              <button
                onClick={() => {
                  setShowGenerateModal(false)
                  setSelectedTenantForGenerate('')
                  setSelectedCounty('')
                  setFormType('notice')
                  setEjectmentReason('nonpayment')
                  setViolationDescription('')
                  setFormDate(new Date().toISOString().split('T')[0])
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Property / Tenant
                </label>
                <select
                  value={selectedTenantForGenerate}
                  onChange={(e) => setSelectedTenantForGenerate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">Select a property/tenant...</option>
                  {filteredLateTenants.map((tenant: any) => (
                    <option key={tenant.leaseId} value={`${tenant.property.name} - ${tenant.tenant.full_name}`}>
                      {tenant.property.name} - {tenant.tenant.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  County
                </label>
                <select
                  value={selectedCounty}
                  onChange={(e) => setSelectedCounty(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">Select county...</option>
                  <option value="Spartanburg">Spartanburg</option>
                  <option value="Greenville">Greenville</option>
                  <option value="Anderson">Anderson</option>
                  <option value="Cherokee">Cherokee</option>
                  <option value="Union">Union</option>
                  <option value="Saluda">Saluda</option>
                  <option value="Laurens">Laurens</option>
                  <option value="Gaston">Gaston (NC)</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Form Type
                </label>
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as 'notice' | 'ejectment' | 'both')}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="notice">7-Day Notice</option>
                  <option value="ejectment">Application for Ejectment</option>
                  <option value="both">Both (Notice + Ejectment)</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Form Date
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              {(formType === 'ejectment' || formType === 'both') && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Reason for Ejectment
                    </label>
                    <select
                      value={ejectmentReason}
                      onChange={(e) => setEjectmentReason(e.target.value as 'nonpayment' | 'endtenancy' | 'violation')}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="nonpayment">Tenant fails or refuses to pay rent when due</option>
                      <option value="endtenancy">Term of tenancy or occupancy has ended</option>
                      <option value="violation">Terms or conditions of the lease have been violated</option>
                    </select>
                  </div>

                  {ejectmentReason === 'violation' && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Description of Violation
                      </label>
                      <textarea
                        value={violationDescription}
                        onChange={(e) => setViolationDescription(e.target.value)}
                        rows={4}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        placeholder="Describe the lease violation..."
                      />
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Download Format
                </label>
                <select
                  value={downloadFormat}
                  onChange={(e) => setDownloadFormat(e.target.value as 'pdf' | 'docx')}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="pdf">PDF</option>
                  <option value="docx">Word (DOCX)</option>
                </select>
              </div>

              <div className="pt-4 border-t border-gray-200 flex justify-end space-x-3">
                <button
                  onClick={() => {
                    setShowGenerateModal(false)
                    setSelectedTenantForGenerate('')
                    setSelectedCounty('')
                    setFormType('notice')
                    setEjectmentReason('nonpayment')
                    setViolationDescription('')
                    setFormDate(new Date().toISOString().split('T')[0])
                  }}
                  className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGenerateForms}
                  disabled={generatingForm || !selectedTenantForGenerate || !selectedCounty}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
                >
                  {generatingForm ? 'Generating...' : 'Generate Forms'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Generated Forms Display Modal */}
      {showFormsModal && generatedForms && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
              <h2 className="text-xl font-semibold text-gray-900">Generated Forms</h2>
              <button
                onClick={() => {
                  setShowFormsModal(false)
                  setGeneratedForms(null)
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-6">
              {generatedForms.notice && (
                <div>
                  <h3 className="text-lg font-medium text-gray-900 mb-3">7-Day Notice</h3>
                  <div className="border border-gray-300 rounded-lg p-4 bg-gray-50">
                    <pre className="whitespace-pre-wrap text-sm font-mono">{generatedForms.notice}</pre>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      onClick={() => {
                        const html =
                          generatedForms.noticeHTML ?? generateNoticeHTML(generatedForms.notice)
                        if (downloadFormat === 'pdf') {
                          downloadAsPDF(generatedForms.notice, '7-Day-Notice.pdf', html)
                        } else {
                          downloadAsWord(generatedForms.notice, '7-Day-Notice.docx', html)
                        }
                      }}
                      className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                    >
                      Download 7-Day Notice ({downloadFormat.toUpperCase()})
                    </button>
                  </div>
                </div>
              )}

              {generatedForms.ejectment && (
                <div>
                  <h3 className="text-lg font-medium text-gray-900 mb-3">
                    {generatedForms.ejectmentFormKind === 'NC'
                      ? 'Complaint in Summary Ejectment (AOC-CVM-201)'
                      : 'Application for Ejectment (SCCA/732)'}
                  </h3>
                  <div className="border border-gray-300 rounded-lg p-4 bg-gray-50">
                    <pre className="whitespace-pre-wrap text-sm font-mono">{generatedForms.ejectment}</pre>
                  </div>
                  <EjectmentFormDownloadActions
                    forms={generatedForms}
                    downloadFormat={downloadFormat}
                  />
                </div>
              )}

              {generatedForms.affidavit && (
                <div>
                  <h3 className="text-lg font-medium text-gray-900 mb-3">
                    {generatedForms.affidavitFormKind === 'NC'
                      ? 'Affidavit of Item of Account — Rent Ledger (NC)'
                      : 'Affidavit of Item of Account (SCCA/716)'}
                  </h3>
                  <div className="border border-gray-300 rounded-lg p-4 bg-gray-50">
                    <pre className="whitespace-pre-wrap text-sm font-mono">{generatedForms.affidavit}</pre>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const html = generatedForms.affidavitHTML
                        if (!html) return
                        openPrintPreview(html)
                      }}
                      disabled={!generatedForms.affidavitHTML}
                      className="px-4 py-2 bg-slate-600 text-white rounded-lg hover:bg-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Print preview ledger
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const html = generatedForms.affidavitHTML
                        if (!html) return
                        printFormDocument(html)
                      }}
                      disabled={!generatedForms.affidavitHTML}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Print ledger
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([generatedForms.affidavitHTML], { type: 'text/html' })
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download =
                          generatedForms.affidavitFormKind === 'NC'
                            ? 'Rent-Ledger-NC.html'
                            : 'Affidavit-of-Item-of-Account.html'
                        a.click()
                        URL.revokeObjectURL(url)
                      }}
                      disabled={!generatedForms.affidavitHTML}
                      className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Download ledger HTML only
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const base =
                          generatedForms.affidavitFormKind === 'NC'
                            ? 'Rent-Ledger-NC'
                            : 'Affidavit-of-Item-of-Account'
                        if (downloadFormat === 'pdf') {
                          downloadAsPDF(generatedForms.affidavit, `${base}.pdf`, generatedForms.affidavitHTML)
                        } else {
                          downloadAsWord(generatedForms.affidavit, `${base}.docx`)
                        }
                      }}
                      className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                    >
                      Download ledger ({downloadFormat.toUpperCase()})
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-gray-200 flex justify-end">
              <button
                onClick={() => {
                  setShowFormsModal(false)
                  setGeneratedForms(null)
                }}
                className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <TextTenantModal
        open={Boolean(commTarget)}
        target={commTarget}
        onClose={() => setCommTarget(null)}
      />

    </div>
  )
}
