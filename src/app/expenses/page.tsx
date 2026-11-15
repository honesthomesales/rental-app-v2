'use client'

import React, { useEffect, useState } from 'react'
import { Expense } from '@/types/database'
import { BuildingOfficeIcon, PlusIcon, MagnifyingGlassIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import {
  ONE_TIME_EXPENSE_RATE,
  isMiscIncome,
  isOneTimeExpense,
  isRecurringExpense,
} from '@/lib/expenses/classification'

type SortField = 'category' | 'amount' | 'expense_date' | 'memo' | 'property_name' | 'day_of_month' | 'amount_owed' | 'last_paid_date' | 'mail_info' | 'loan_number' | 'phone_number' | 'balance' | 'interest_rate'
type SortDirection = 'asc' | 'desc'

type ExpenseWithProperty = Expense & {
  property_name?: string
  property_address?: string
  due_date?: string
}

type Property = {
  id: string
  name: string
  address: string
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<ExpenseWithProperty[]>([])
  const [filteredExpenses, setFilteredExpenses] = useState<ExpenseWithProperty[]>([])
  const [oneTimeExpenses, setOneTimeExpenses] = useState<ExpenseWithProperty[]>([])
  const [filteredOneTimeExpenses, setFilteredOneTimeExpenses] = useState<ExpenseWithProperty[]>([])
  const [miscIncomeRows, setMiscIncomeRows] = useState<ExpenseWithProperty[]>([])
  const [filteredMiscIncome, setFilteredMiscIncome] = useState<ExpenseWithProperty[]>([])
  const [properties, setProperties] = useState<Property[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showOneTimeModal, setShowOneTimeModal] = useState(false)
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)
  const [editingOneTimeExpense, setEditingOneTimeExpense] = useState<Expense | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [sortField, setSortField] = useState<SortField>('expense_date')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')

  useEffect(() => {
    fetchExpenses()
    fetchProperties()
  }, [])

  useEffect(() => {
    filterAndSortExpenses()
  }, [expenses, searchTerm, sortField, sortDirection])

  const fetchExpenses = async () => {
    try {
      const response = await fetch('/api/expenses')
      
      if (!response.ok) {
        const errorData = await response.json()
        console.error('API error:', errorData)
        throw new Error(errorData.error || 'Failed to fetch expenses')
      }
      
      const data = await response.json()
      setExpenses(data)
    } catch (error) {
      console.error('Error fetching expenses:', error)
    } finally {
      setLoading(false)
    }
  }

  const fetchProperties = async () => {
    try {
      const response = await fetch('/api/properties')
      
      if (!response.ok) {
        const errorData = await response.json()
        console.error('API error:', errorData)
        throw new Error(errorData.error || 'Failed to fetch properties')
      }
      
      const data = await response.json()
      setProperties(data)
    } catch (error) {
      console.error('Error fetching properties:', error)
    }
  }

  const filterAndSortExpenses = () => {
    // Recurring expenses vs one-time vs Misc Income (must not mix into expense totals)
    const regularExpenses = expenses.filter(isRecurringExpense)
    const oneTime = expenses.filter(isOneTimeExpense)
    const misc = expenses.filter(isMiscIncome)

    setOneTimeExpenses(oneTime)
    setMiscIncomeRows(misc)

    const searchLower = searchTerm.toLowerCase()
    const matchesSearch = (expense: ExpenseWithProperty) =>
      !searchLower ||
      expense.property_name?.toLowerCase().includes(searchLower) ||
      expense.property_address?.toLowerCase().includes(searchLower) ||
      expense.mail_info?.toLowerCase().includes(searchLower) ||
      expense.loan_number?.toLowerCase().includes(searchLower) ||
      expense.phone_number?.toLowerCase().includes(searchLower) ||
      expense.category?.toLowerCase().includes(searchLower)

    let filtered = regularExpenses.filter(matchesSearch)
    let filteredOneTime = oneTime.filter(matchesSearch)
    const now = new Date()
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const inCurrentMonth = (expense: ExpenseWithProperty) => {
      const date = expense.last_paid_date || expense.expense_date || ''
      return date.slice(0, 7) === currentMonthPrefix
    }
    let filteredMisc = misc.filter(matchesSearch).filter(inCurrentMonth)

    filtered.sort((a, b) => {
      let aValue: any = a[sortField]
      let bValue: any = b[sortField]

      if (typeof aValue === 'string') {
        aValue = aValue.toLowerCase()
        bValue = (bValue || '').toLowerCase()
      } else if (typeof aValue === 'number') {
        aValue = aValue || 0
        bValue = bValue || 0
      } else {
        aValue = aValue || ''
        bValue = bValue || ''
      }

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1
      return 0
    })

    filteredOneTime.sort((a, b) => {
      const aDate = a.last_paid_date || ''
      const bDate = b.last_paid_date || ''
      return bDate.localeCompare(aDate)
    })

    filteredMisc.sort((a, b) => {
      const aDate = a.last_paid_date || ''
      const bDate = b.last_paid_date || ''
      return bDate.localeCompare(aDate)
    })

    setFilteredExpenses(filtered)
    setFilteredOneTimeExpenses(filteredOneTime)
    setFilteredMiscIncome(filteredMisc)
  }

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  const handleAddExpense = () => {
    setEditingExpense(null)
    setShowAddModal(true)
  }

  const handleAddOneTimeExpense = () => {
    setEditingOneTimeExpense(null)
    setShowOneTimeModal(true)
  }

  const handleEditExpense = (expense: Expense) => {
    setEditingExpense(expense)
    setShowAddModal(true)
  }

  const handleEditOneTimeExpense = (expense: Expense) => {
    setEditingOneTimeExpense(expense)
    setShowOneTimeModal(true)
  }

  const handleSaveExpense = async (expenseData: Partial<Expense>) => {
    try {
      const url = editingExpense ? '/api/expenses' : '/api/expenses'
      const method = editingExpense ? 'PUT' : 'POST'
      
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(editingExpense ? { id: editingExpense.id, ...expenseData } : expenseData)
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('API error:', errorData)
        throw new Error(errorData.error || 'Failed to save expense')
      }

      await fetchExpenses()
      setShowAddModal(false)
      setEditingExpense(null)
    } catch (error) {
      console.error('Error saving expense:', error)
      alert(error instanceof Error ? error.message : 'Failed to save expense. Please try again.')
    }
  }

  const handleSaveOneTimeExpense = async (expenseData: Partial<Expense>) => {
    try {
      const url = editingOneTimeExpense ? '/api/expenses' : '/api/expenses'
      const method = editingOneTimeExpense ? 'PUT' : 'POST'
      
      // One-time expenses use the shared sentinel (DECIMAL(5,4) max negative)
      const oneTimeData: any = {
        interest_rate: ONE_TIME_EXPENSE_RATE,
        balance: 0, // Set balance to 0 for one-time expenses
        address: 'N/A',
        category: 'One-Time Expense',
        amount_owed: expenseData.amount_owed || 0,
        mail_info: expenseData.mail_info || '',
        last_paid_date: expenseData.last_paid_date,
        expense_date: expenseData.expense_date || expenseData.last_paid_date || new Date().toISOString().split('T')[0],
        amount: expenseData.amount || expenseData.amount_owed || 0,
        memo: expenseData.mail_info || ''
      }
      
      // Only include property_id if it's provided and not empty
      // Don't include it at all if it's null, undefined, or empty string
      if (expenseData.property_id && expenseData.property_id !== '' && expenseData.property_id !== null) {
        oneTimeData.property_id = expenseData.property_id
      }
      // Explicitly don't include property_id if it's not provided
      
      console.log('Sending one-time expense data:', JSON.stringify(oneTimeData, null, 2))
      
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(editingOneTimeExpense ? { id: editingOneTimeExpense.id, ...oneTimeData } : oneTimeData)
      })

      if (!response.ok) {
        let errorData
        try {
          errorData = await response.json()
        } catch (e) {
          errorData = { error: `HTTP ${response.status}: ${response.statusText}` }
        }
        console.error('API error response:', errorData)
        console.error('Error details:', errorData.details)
        console.error('Full error object:', JSON.stringify(errorData, null, 2))
        const errorMessage = errorData.error || errorData.message || 'Failed to save one-time expense'
        alert(`Error: ${errorMessage}\n\nCheck console for details.`)
        throw new Error(errorMessage)
      }

      await fetchExpenses()
      setShowOneTimeModal(false)
      setEditingOneTimeExpense(null)
    } catch (error) {
      console.error('Error saving one-time expense:', error)
      alert('Failed to save one-time expense. Please try again.')
    }
  }

  const handleDeleteExpense = async (expense: Expense) => {
    try {
      const response = await fetch(`/api/expenses?id=${expense.id}`, {
        method: 'DELETE'
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('API error:', errorData)
        throw new Error(errorData.error || 'Failed to delete expense')
      }

      await fetchExpenses()
    } catch (error) {
      console.error('Error deleting expense:', error)
      alert('Failed to delete expense. Please try again.')
    }
  }

  const handleDeleteOneTimeExpense = async (expense: Expense) => {
    try {
      const response = await fetch(`/api/expenses?id=${expense.id}`, {
        method: 'DELETE'
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('API error:', errorData)
        throw new Error(errorData.error || 'Failed to delete one-time expense')
      }

      await fetchExpenses()
    } catch (error) {
      console.error('Error deleting one-time expense:', error)
      alert('Failed to delete one-time expense. Please try again.')
    }
  }


  const handleDeleteMiscIncome = async (expense: Expense) => {
    try {
      const response = await fetch(`/api/expenses?id=${expense.id}`, {
        method: 'DELETE'
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('API error:', errorData)
        throw new Error(errorData.error || 'Failed to delete misc income')
      }

      await fetchExpenses()
    } catch (error) {
      console.error('Error deleting misc income:', error)
      alert('Failed to delete misc income. Please try again.')
    }
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(amount)
  }

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'N/A'
    return new Date(dateString + 'T12:00:00').toLocaleDateString()
  }

  const formatPercentage = (rate: number) => {
    return `${(rate * 100).toFixed(2)}%`
  }

  const calculateTotals = () => {
    return filteredExpenses.reduce(
      (acc, expense) => ({
        amount_owed: acc.amount_owed + (expense.amount_owed || 0),
        balance: acc.balance + (expense.balance || 0)
      }),
      { amount_owed: 0, balance: 0 }
    )
  }

  const calculateSummaryTotals = () => {
    // Only recurring expenses (Misc Income excluded from debt summary)
    const withInterest = filteredExpenses
      .filter((e) => (e.interest_rate ?? 0) > 0)
      .reduce((sum, e) => sum + (e.balance ?? 0), 0)
    const zeroInterest = filteredExpenses
      .filter((e) => (e.interest_rate ?? 0) === 0)
      .reduce((sum, e) => sum + (e.balance ?? 0), 0)
    const totals = calculateTotals()
    const miscTotal = filteredMiscIncome.reduce(
      (sum, e) => sum + (e.amount_owed || e.amount || 0),
      0,
    )
    const recurringMonthly = filteredExpenses
      .filter((e) => !e.is_permanent)
      .reduce((sum, e) => sum + (e.amount_owed || 0), 0)
    return {
      balanceWithInterest: withInterest,
      balanceZeroInterest: zeroInterest,
      totalBalance: totals.balance,
      totalAmountOwed: totals.amount_owed,
      recurringMonthly,
      miscIncomeTotal: miscTotal,
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading expenses...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Expenses</h1>
              <p className="mt-2 text-gray-600">Manage property expenses and payments</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-stretch lg:items-center">
              <div
                className="bg-white border border-gray-200 rounded-lg shadow-sm px-4 py-3 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-6"
                data-testid="expenses-summary-cards"
              >
                <div className="text-sm sm:border-0">
                  <span className="text-gray-500 block">Balance (interest &gt; 0)</span>
                  <span className="font-semibold text-gray-900">{formatCurrency(calculateSummaryTotals().balanceWithInterest)}</span>
                </div>
                <div className="text-sm sm:border-l sm:border-gray-200 sm:pl-4">
                  <span className="text-gray-500 block">Balance (0% interest)</span>
                  <span className="font-semibold text-gray-900">{formatCurrency(calculateSummaryTotals().balanceZeroInterest)}</span>
                </div>
                <div className="text-sm sm:border-l sm:border-gray-200 sm:pl-4">
                  <span className="text-gray-500 block">Total Balance</span>
                  <span className="font-semibold text-gray-900">{formatCurrency(calculateSummaryTotals().totalBalance)}</span>
                </div>
                <div className="text-sm sm:border-l sm:border-gray-200 sm:pl-4">
                  <span className="text-gray-500 block">Total Amount Owed</span>
                  <span className="font-semibold text-gray-900">{formatCurrency(calculateSummaryTotals().totalAmountOwed)}</span>
                </div>
                <div className="text-sm sm:border-l sm:border-gray-200 sm:pl-4">
                  <span className="text-gray-500 block">Total recurring (not permanent)</span>
                  <span className="font-semibold text-gray-900">{formatCurrency(calculateSummaryTotals().recurringMonthly)}</span>
                </div>
                <div className="text-sm col-span-2 sm:col-span-1 sm:border-l sm:border-emerald-200 sm:pl-4 bg-emerald-50/60 rounded-md px-2 py-1 sm:bg-transparent sm:rounded-none sm:px-0 sm:py-0">
                  <span className="text-emerald-700 block">Misc Income (this month)</span>
                  <span className="font-semibold text-emerald-800">{formatCurrency(calculateSummaryTotals().miscIncomeTotal)}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={handleAddExpense}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg flex items-center space-x-2"
                >
                  <PlusIcon className="h-5 w-5" />
                  <span>Add Expense</span>
                </button>
                <button
                  onClick={handleAddOneTimeExpense}
                  className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg flex items-center space-x-2"
                >
                  <PlusIcon className="h-5 w-5" />
                  <span>Add One-Time Expense</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Search and Filters */}
        <div className="mb-6">
          <div className="relative">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search expenses by property, category, mail info, loan number, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
        </div>

        {/* Expenses Table */}
        <div className="bg-white shadow-sm rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th 
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    onClick={() => handleSort('property_name')}
                  >
                    <div className="flex items-center">
                      Property
                      {sortField === 'property_name' && (
                        <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                  <th 
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    onClick={() => handleSort('amount_owed')}
                  >
                    <div className="flex items-center">
                      Amount Owed
                      {sortField === 'amount_owed' && (
                        <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                  <th 
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    onClick={() => handleSort('day_of_month')}
                  >
                    <div className="flex items-center">
                      Due Day
                      {sortField === 'day_of_month' && (
                        <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                  <th 
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    onClick={() => handleSort('last_paid_date')}
                  >
                    <div className="flex items-center">
                      Last Paid Date
                      {sortField === 'last_paid_date' && (
                        <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                  <th 
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    onClick={() => handleSort('mail_info')}
                  >
                    <div className="flex items-center">
                      Mail Info
                      {sortField === 'mail_info' && (
                        <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                  <th 
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    onClick={() => handleSort('balance')}
                  >
                    <div className="flex items-center">
                      Balance
                      {sortField === 'balance' && (
                        <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                  <th 
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    onClick={() => handleSort('interest_rate')}
                  >
                    <div className="flex items-center">
                      Interest Rate
                      {sortField === 'interest_rate' && (
                        <span className="ml-1">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Permanent
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredExpenses.map((expense) => (
                  <tr 
                    key={expense.id} 
                    className="hover:bg-gray-50 cursor-pointer"
                    onDoubleClick={() => handleEditExpense(expense)}
                    title="Double-click to edit"
                  >
                    <td className="px-4 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDeleteExpense(expense)
                          }}
                          className="text-red-600 hover:text-red-900 mr-2"
                          title="Delete Expense"
                        >
                          <TrashIcon className="h-5 w-5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleEditExpense(expense)
                          }}
                          className="text-blue-600 hover:text-blue-900 mr-3"
                          title="Edit Expense"
                        >
                          <PencilIcon className="h-5 w-5" />
                        </button>
                        <div className="text-sm font-medium text-gray-900">
                          {expense.property_name || 'Unknown Property'}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {formatCurrency(expense.amount_owed)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {expense.day_of_month ? `Day ${expense.day_of_month}` : 'N/A'}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {formatDate(expense.last_paid_date)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900 max-w-xs truncate">
                      {expense.mail_info || 'N/A'}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {formatCurrency(expense.balance)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {formatPercentage(expense.interest_rate)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {expense.is_permanent ? 'Yes' : 'No'}
                    </td>
                  </tr>
                ))}
                {filteredExpenses.length > 0 && (
                  <tr className="bg-gray-100 font-semibold">
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      TOTALS
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {formatCurrency(calculateTotals().amount_owed)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      -
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      -
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      -
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      {formatCurrency(calculateTotals().balance)}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      -
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                      -
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Empty State */}
        {filteredExpenses.length === 0 && (
          <div className="text-center py-12">
            <BuildingOfficeIcon className="mx-auto h-12 w-12 text-gray-400" />
            <h3 className="mt-2 text-sm font-medium text-gray-900">No expenses found</h3>
            <p className="mt-1 text-sm text-gray-500">
              {searchTerm ? 'Try adjusting your search criteria.' : 'Get started by adding a new expense.'}
            </p>
            {!searchTerm && (
              <div className="mt-6">
                <button
                  onClick={handleAddExpense}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg flex items-center space-x-2 mx-auto"
                >
                  <PlusIcon className="h-5 w-5" />
                  <span>Add Expense</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Misc Income — current month only, never mixed into expense totals */}
        <div className="mt-12" data-testid="expenses-misc-income-section">
            <h2 className="text-2xl font-bold text-emerald-800 mb-2">Misc Income</h2>
            <p className="text-sm text-emerald-700 mb-6">
              This month only. Credited as income on Profit / Dashboard. Not included in expense or debt totals.
            </p>
            {filteredMiscIncome.length === 0 ? (
              <p className="text-sm text-gray-500">No misc income this month.</p>
            ) : (
            <div className="bg-emerald-50/40 border border-emerald-100 shadow-sm rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-emerald-100">
                  <thead className="bg-emerald-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-emerald-800 uppercase tracking-wider">
                        Description
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-emerald-800 uppercase tracking-wider">
                        Amount
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-emerald-800 uppercase tracking-wider">
                        Date
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-emerald-800 uppercase tracking-wider">
                        Property
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-emerald-50">
                    {filteredMiscIncome.map((row) => (
                      <tr key={row.id} className="hover:bg-emerald-50/40">
                        <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                          <div className="flex items-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteMiscIncome(row)}
                              className="text-red-600 hover:text-red-900 mr-2"
                              title="Delete Misc Income"
                            >
                              <TrashIcon className="h-5 w-5" />
                            </button>
                            <span>{row.mail_info || row.memo || 'Misc Income'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm font-semibold text-emerald-700">
                          {formatCurrency(row.amount_owed || row.amount || 0)}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                          {formatDate(row.last_paid_date || row.expense_date)}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                          {row.property_name || 'Unassigned / Portfolio'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            )}
          </div>

        {/* One-Time Expenses Section */}
        {filteredOneTimeExpenses.length > 0 && (
          <div className="mt-12">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">One-Time Expenses</h2>
            <div className="bg-white shadow-sm rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Description
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Paid Amount
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Date Paid
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Property
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {filteredOneTimeExpenses.map((expense) => (
                      <tr 
                        key={expense.id} 
                        className="hover:bg-gray-50 cursor-pointer"
                        onDoubleClick={() => handleEditOneTimeExpense(expense)}
                        title="Double-click to edit"
                      >
                        <td className="px-4 py-4 whitespace-nowrap">
                          <div className="flex items-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDeleteOneTimeExpense(expense)
                              }}
                              className="text-red-600 hover:text-red-900 mr-2"
                              title="Delete One-Time Expense"
                            >
                              <TrashIcon className="h-5 w-5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleEditOneTimeExpense(expense)
                              }}
                              className="text-blue-600 hover:text-blue-900 mr-3"
                              title="Edit One-Time Expense"
                            >
                              <PencilIcon className="h-5 w-5" />
                            </button>
                            <div className="text-sm font-medium text-gray-900">
                              {expense.mail_info || 'N/A'}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                          {formatCurrency(expense.amount_owed || 0)}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                          {formatDate(expense.last_paid_date)}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                          {expense.property_name || '-'}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm font-medium">
                          <span className="text-xs text-gray-400">—</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Expense Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              {editingExpense ? 'Edit Expense' : 'Add New Expense'}
            </h2>
            <form onSubmit={(e) => {
              e.preventDefault()
              const formData = new FormData(e.currentTarget)
              const expenseData = {
                property_id: formData.get('property_id') as string,
                category: formData.get('category') as string,
                amount: parseFloat(formData.get('amount_owed') as string) || 0,
                expense_date: formData.get('last_paid_date') as string || new Date().toISOString().split('T')[0],
                memo: formData.get('mail_info') as string || '',
                amount_owed: parseFloat(formData.get('amount_owed') as string) || 0,
                day_of_month: formData.get('day_of_month') ? parseInt(formData.get('day_of_month') as string) : undefined,
                last_paid_date: formData.get('last_paid_date') as string || undefined,
                mail_info: formData.get('mail_info') as string || undefined,
                loan_number: formData.get('loan_number') as string || undefined,
                phone_number: (formData.get('phone_number') as string || '').substring(0, 20), // Truncate to 20 chars
                balance: parseFloat(formData.get('balance') as string) || 0,
                interest_rate: parseFloat(formData.get('interest_rate') as string) || 0,
                is_permanent: formData.get('is_permanent') === 'on',
              }
              handleSaveExpense(expenseData)
            }}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Property *</label>
                  <select
                    name="property_id"
                    defaultValue={editingExpense?.property_id || ''}
                    className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    required
                  >
                    <option value="">Select a property</option>
                    {[...properties].sort((a, b) => {
                      const aText = `${a.name} - ${a.address}`
                      const bText = `${b.name} - ${b.address}`
                      return aText.localeCompare(bText)
                    }).map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.name} - {property.address}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Category *</label>
                  <select
                    name="category"
                    defaultValue={editingExpense?.category || ''}
                    className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    required
                  >
                    <option value="">Select category</option>
                    <option value="Property Tax">Property Tax</option>
                    <option value="Insurance">Insurance</option>
                    <option value="Mortgage">Mortgage</option>
                    <option value="HOA">HOA</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Utilities">Utilities</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Amount Owed *</label>
                    <input
                      type="number"
                      name="amount_owed"
                      step="0.01"
                      defaultValue={editingExpense?.amount_owed || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Balance *</label>
                    <input
                      type="number"
                      name="balance"
                      step="0.01"
                      defaultValue={editingExpense?.balance || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Due Day of Month</label>
                    <input
                      type="number"
                      name="day_of_month"
                      min="1"
                      max="31"
                      defaultValue={editingExpense?.day_of_month || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                      placeholder="Enter day (1-31)"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Last Paid Date</label>
                    <input
                      type="date"
                      name="last_paid_date"
                      defaultValue={editingExpense?.last_paid_date || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Mail Info</label>
                  <textarea
                    name="mail_info"
                    rows={3}
                    defaultValue={editingExpense?.mail_info || ''}
                    className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    placeholder="Additional information about the expense"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Loan Number</label>
                    <input
                      type="text"
                      name="loan_number"
                      defaultValue={editingExpense?.loan_number || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Phone Number</label>
                    <input
                      type="tel"
                      name="phone_number"
                      defaultValue={editingExpense?.phone_number || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    name="is_permanent"
                    defaultChecked={Boolean(editingExpense?.is_permanent)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  Permanent monthly expense
                </label>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Interest Rate (%)</label>
                  <input
                    type="number"
                    name="interest_rate"
                    step="0.0001"
                    min="0"
                    max="1"
                    defaultValue={editingExpense?.interest_rate || ''}
                    className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    placeholder="Enter as decimal (e.g., 0.0525 for 5.25%)"
                  />
                </div>
              </div>
              <div className="mt-6 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false)
                    setEditingExpense(null)
                  }}
                  className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
                >
                  {editingExpense ? 'Update Expense' : 'Add Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit One-Time Expense Modal */}
      {showOneTimeModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              {editingOneTimeExpense ? 'Edit One-Time Expense' : 'Add New One-Time Expense'}
            </h2>
            <form onSubmit={(e) => {
              e.preventDefault()
              const formData = new FormData(e.currentTarget)
              const propertyId = formData.get('property_id') as string
              // Only include property_id if a valid value is selected (not empty or "None")
              const expenseData: Partial<Expense> = {
                category: 'One-Time Expense',
                amount: parseFloat(formData.get('amount_owed') as string) || 0,
                expense_date: formData.get('last_paid_date') as string || new Date().toISOString().split('T')[0],
                memo: formData.get('mail_info') as string || '',
                amount_owed: parseFloat(formData.get('amount_owed') as string) || 0,
                last_paid_date: formData.get('last_paid_date') as string || undefined,
                mail_info: formData.get('mail_info') as string || undefined,
                address: 'N/A',
                balance: 0,
                interest_rate: ONE_TIME_EXPENSE_RATE
              }
              
              // Only include property_id if a valid property is selected
              if (propertyId && propertyId !== '' && propertyId !== 'None') {
                expenseData.property_id = propertyId
              }
              
              handleSaveOneTimeExpense(expenseData)
            }}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Description *</label>
                  <textarea
                    name="mail_info"
                    rows={3}
                    defaultValue={editingOneTimeExpense?.mail_info || ''}
                    className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                    placeholder="Enter expense description"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Paid Amount *</label>
                    <input
                      type="number"
                      name="amount_owed"
                      step="0.01"
                      defaultValue={editingOneTimeExpense?.amount_owed || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                      placeholder="0.00"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Date Paid *</label>
                    <input
                      type="date"
                      name="last_paid_date"
                      defaultValue={editingOneTimeExpense?.last_paid_date || ''}
                      className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Property (Optional)</label>
                  <select
                    name="property_id"
                    defaultValue={editingOneTimeExpense?.property_id || ''}
                    className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                  >
                    <option value="">None</option>
                    {[...properties].sort((a, b) => {
                      const aText = `${a.name} - ${a.address}`
                      const bText = `${b.name} - ${b.address}`
                      return aText.localeCompare(bText)
                    }).map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.name} - {property.address}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mt-6 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowOneTimeModal(false)
                    setEditingOneTimeExpense(null)
                  }}
                  className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700"
                >
                  {editingOneTimeExpense ? 'Update One-Time Expense' : 'Add One-Time Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
