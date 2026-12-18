import '../assets/styles/Dashboard.css'
import Header from '../components/Header'
import FinanceTrendChart from '../components/charts/FinanceTrendChart.jsx'
import CategoryBreakdownChart from '../components/charts/CategoryBreakdownChart.jsx'
import { buildCategoryBreakdownData, buildMonthKeysForRange, buildTrendData, formatCurrency, monthKeyFromDate } from '../services/financeAnalytics.js'
import { calculateCategoryBudgetMetrics, getActiveBudgetForCategory, getBudgetRangeForPeriod } from '../services/budgetCalculations.js'
import { useCallback, useEffect, useMemo, useState } from 'react'

const Dashboard = ({ expenseEntries, incomeEntries, allExpenseEntries = expenseEntries, allIncomeEntries = incomeEntries, categoryEntries, accounts = [], budgets = [], budgetContributions = [], onAddBudgetFunds, onOpenAddForm, selectedMonth, onMonthChange, budgetCycle, onBudgetCycleChange, payPeriods, onPayPeriodsChange }) => {
  const [selectedCategory, setSelectedCategory] = useState(() => {
    try {
      return localStorage.getItem('finance-tracker-selected-category') || 'all'
    } catch {
      return 'all'
    }
  })
  const [rangeKey, setRangeKey] = useState('6m')
  const [showAddFunds, setShowAddFunds] = useState(false)
  const [fundsAmount, setFundsAmount] = useState('')
  const [fundsAccountId, setFundsAccountId] = useState(accounts[0]?.id ?? '')
  const [visibleMetrics, setVisibleMetrics] = useState({ spent: true, cashLeft: true, allocated: false, availableToAllocate: true })
  const [metricOrder] = useState(['cashLeft', 'spent', 'availableToAllocate', 'allocated'])

  const selectedCategoryIsValid = selectedCategory === 'all' || selectedCategory === 'Uncategorized' || categoryEntries.some((category) => category.name === selectedCategory)
  const resolvedSelectedCategory = selectedCategoryIsValid ? selectedCategory : 'all'

  useEffect(() => {
    try {
      localStorage.setItem('finance-tracker-selected-category', selectedCategory)
    } catch {
      // Ignore storage errors and keep the selection in React state.
    }
  }, [selectedCategory])

  const matchesRange = useCallback((dateValue) => {
    if (!selectedMonth || !dateValue) return false
    const date = new Date(dateValue)
    if (Number.isNaN(date.getTime()) || monthKeyFromDate(dateValue) !== selectedMonth) return false
    if (rangeKey === 'month' || !rangeKey) return true
    const day = date.getDate()
    if (rangeKey === 'fortnightly-1') return day >= 1 && day <= 15
    if (rangeKey === 'fortnightly-2') return day >= 16
    return true
  }, [rangeKey, selectedMonth])

  const earliestAnalyticsMonth = useMemo(() => {
    const dates = [...allExpenseEntries, ...allIncomeEntries].map((entry) => monthKeyFromDate(entry.date)).filter(Boolean).sort()
    return dates[0] || selectedMonth
  }, [allExpenseEntries, allIncomeEntries, selectedMonth])

  const rangeFilteredExpenses = useMemo(() => {
    if (rangeKey === 'all') return allExpenseEntries
    if (rangeKey === 'month' || rangeKey === 'fortnightly-1' || rangeKey === 'fortnightly-2') return allExpenseEntries.filter((entry) => matchesRange(entry.date))
    const monthKeys = buildMonthKeysForRange(selectedMonth, rangeKey)
    return allExpenseEntries.filter((entry) => monthKeys.includes(monthKeyFromDate(entry.date)))
  }, [allExpenseEntries, rangeKey, selectedMonth, matchesRange])

  const rangeFilteredIncome = useMemo(() => {
    if (rangeKey === 'all') return allIncomeEntries
    if (rangeKey === 'month' || rangeKey === 'fortnightly-1' || rangeKey === 'fortnightly-2') return allIncomeEntries.filter((entry) => matchesRange(entry.date))
    const monthKeys = buildMonthKeysForRange(selectedMonth, rangeKey)
    return allIncomeEntries.filter((entry) => monthKeys.includes(monthKeyFromDate(entry.date)))
  }, [allIncomeEntries, rangeKey, selectedMonth, matchesRange])

  const visibleIncome = rangeFilteredIncome
  const uncategorizedEntries = expenseEntries.filter((expense) => !expense.category || expense.category === 'Uncategorized')
  const filteredCategories = resolvedSelectedCategory === 'all' ? categoryEntries : resolvedSelectedCategory === 'Uncategorized' ? [] : categoryEntries.filter((category) => category.name === resolvedSelectedCategory)
  const selectedCategoryEntry = resolvedSelectedCategory === 'all' ? null : categoryEntries.find((category) => category.name === resolvedSelectedCategory) ?? null
  const analyticsIncomeTotal = visibleIncome.reduce((total, entry) => total + Number(entry.amount ?? 0), 0)
  const totalAllocated = categoryEntries.reduce((total, entry) => total + Number(entry.amount ?? 0), 0)
  const totalSpent = resolvedSelectedCategory === 'all' ? expenseEntries.reduce((total, entry) => total + Number(entry.amount ?? 0), 0) : expenseEntries.filter((expense) => (expense.category || 'Uncategorized') === resolvedSelectedCategory).reduce((total, entry) => total + Number(entry.amount ?? 0), 0)
  // Cash left represents unspent allocated budget, not unspent income.
  // In the All categories view, only expenses assigned to budget categories are
  // deducted; Uncategorized spending has no category allocation to compare against.
  const categorizedSpent = categoryEntries.reduce((total, category) => {
    const categorySpent = expenseEntries
      .filter((expense) => expense.category === category.name)
      .reduce((sum, expense) => sum + Number(expense.amount ?? 0), 0)
    return total + categorySpent
  }, 0)
  const selectedCategorySpent = selectedCategoryEntry
    ? expenseEntries.filter((expense) => expense.category === selectedCategoryEntry.name)
        .reduce((total, expense) => total + Number(expense.amount ?? 0), 0)
    : 0
  const totalRemaining = resolvedSelectedCategory === 'all'
    ? totalAllocated - categorizedSpent
    : selectedCategoryEntry
      ? Number(selectedCategoryEntry.amount ?? 0) - selectedCategorySpent
      : 0
  const selectedCategoryLabel = resolvedSelectedCategory === 'all' ? 'All categories' : resolvedSelectedCategory
  const incomeForBudgetPeriod = incomeEntries.reduce((total, entry) => total + Number(entry.amount ?? 0), 0)
  const manualFundsTotal = budgetContributions.reduce((total, entry) => total + Number(entry.amount ?? 0), 0)
  const totalAvailableToAllocate = incomeForBudgetPeriod - totalAllocated + manualFundsTotal

  const submitBudgetFunds = (event) => {
    event.preventDefault()
    const saved = onAddBudgetFunds?.(fundsAmount, fundsAccountId)
    if (saved) {
      setFundsAmount('')
      setShowAddFunds(false)
    }
  }

  const toggleMetric = (metricKey) => setVisibleMetrics((previousState) => ({ ...previousState, [metricKey]: !previousState[metricKey] }))
  const metricCards = [
    { key: 'allocated', label: 'Allocated', value: formatCurrency(totalAllocated) },
    { key: 'availableToAllocate', label: 'Available to allocate', value: formatCurrency(totalAvailableToAllocate) },
    { key: 'spent', label: 'Spent', value: formatCurrency(totalSpent) },
    { key: 'cashLeft', label: 'Cash left', value: formatCurrency(totalRemaining), negative: totalRemaining < 0 },
  ]
  const orderedMetricButtons = [...metricCards].sort((a, b) => metricOrder.indexOf(a.key) - metricOrder.indexOf(b.key))

  const trendData = useMemo(() => buildTrendData({ incomeEntries: allIncomeEntries, expenseEntries: allExpenseEntries, selectedMonth, rangeKey, earliestMonth: earliestAnalyticsMonth }), [allExpenseEntries, allIncomeEntries, rangeKey, selectedMonth, earliestAnalyticsMonth])
  const categoryBreakdownData = useMemo(() => buildCategoryBreakdownData({ expenseEntries: rangeFilteredExpenses, selectedMonth, rangeKey, earliestMonth: earliestAnalyticsMonth }), [rangeFilteredExpenses, rangeKey, selectedMonth, earliestAnalyticsMonth])
  const totalActualExpense = trendData.reduce((total, entry) => total + Number(entry.actualExpenses ?? 0), 0)
  const totalForecastExpense = trendData.reduce((total, entry) => total + Number(entry.forecastExpenses ?? 0), 0)

  const budgetCategory = resolvedSelectedCategory === 'all' || resolvedSelectedCategory === 'Uncategorized' ? null : selectedCategoryEntry
  const budgetMetrics = useMemo(() => {
    if (!budgetCategory) return null
    const activeBudget = getActiveBudgetForCategory({ categoryId: budgetCategory.id, budgets })
    const amount = activeBudget?.amount ?? budgetCategory.amount ?? 0
    const customPeriod = budgetCycle?.startsWith('custom|') ? budgetCycle.split('|') : null
    const periodType = customPeriod ? 'custom' : budgetCycle === 'fortnightly-1' || budgetCycle === 'fortnightly-2' ? '15_days' : 'monthly'
    const selectedMonthDate = selectedMonth ? new Date(`${selectedMonth}-01T00:00:00`) : new Date()
    const range = customPeriod
      ? getBudgetRangeForPeriod('custom', new Date(), customPeriod[1], customPeriod[2])
      : getBudgetRangeForPeriod(periodType, selectedMonthDate, '', '', budgetCycle)

    return calculateCategoryBudgetMetrics({
      category: budgetCategory,
      amount,
      periodType,
      headerCycle: budgetCycle,
      startDate: range.startDate,
      endDate: range.endDate,
      expenses: allExpenseEntries,
      today: new Date(),
    })
  }, [allExpenseEntries, budgetCategory, budgetCycle, budgets, selectedMonth])

  const budgetPeriodLabel = budgetMetrics?.totalDays ? `${budgetMetrics.totalDays} days` : 'Custom range'
  const formatBudgetDate = (dateValue) => dateValue ? new Date(`${dateValue}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
  const dailyRemaining = budgetMetrics?.isTodayInPeriod ? budgetMetrics.todaysAllowance - budgetMetrics.todaysExpenses : 0
  const dailyStatusMessage = !budgetMetrics ? 'Select a category using the View filter above to see its daily budget.' : budgetMetrics.status === 'over_budget' ? `You are ${formatCurrency(Math.abs(budgetMetrics.remainingBudget))} over this budget.` : budgetMetrics.status === 'not_started' ? `Budget starts ${formatBudgetDate(budgetMetrics.startDate)}.` : budgetMetrics.status === 'completed' ? 'Budget period ended.' : budgetMetrics.dailyStatus === 'over' ? `You've exceeded today's recommended spending by ${formatCurrency(Math.abs(budgetMetrics.dailyDifference))}.` : budgetMetrics.dailyStatus === 'on_track' ? `You're at today's recommended spending of ${formatCurrency(budgetMetrics.recommendedDailySpend)}.` : `You can spend up to ${formatCurrency(budgetMetrics.recommendedDailySpend)} today.`

  return (
    <section>
      <Header pageTitle={"Overview"} onOpenAddForm={onOpenAddForm} showMonthFilter monthValue={selectedMonth} onMonthChange={onMonthChange} budgetCycle={budgetCycle} onBudgetCycleChange={onBudgetCycleChange} payPeriods={payPeriods} onPayPeriodsChange={onPayPeriodsChange} />
      <div className="dashboard-filter-bar">
        <div className="dashboard-filter-group"><label htmlFor="dashboard-category-filter">View</label><select id="dashboard-category-filter" value={resolvedSelectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}><option value="all">All categories</option><option value="Uncategorized">Uncategorized</option>{categoryEntries.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select><span className="dashboard-selected-view">Selected: <strong>{resolvedSelectedCategory === 'all' ? 'All categories' : resolvedSelectedCategory}</strong></span></div>
        <div className="dashboard-filter-group dashboard-visibility-group"><span>Visible metrics</span><div className="dashboard-visibility-toggle-group">{orderedMetricButtons.map((metric) => <button key={metric.key} type="button" className={`metric-toggle ${visibleMetrics[metric.key] ? 'is-visible' : 'is-hidden'}`} onClick={() => toggleMetric(metric.key)}>{metric.label}</button>)}</div></div>
      </div>
      <div className="dashboard-summary">{metricCards.filter((metric) => visibleMetrics[metric.key]).sort((a, b) => metricOrder.indexOf(a.key) - metricOrder.indexOf(b.key)).map((metric) => <div className="summary-card" key={metric.key}><p>{metric.label}</p><strong className={metric.negative ? 'amount-negative' : ''}>{metric.value}</strong>{metric.key === 'availableToAllocate' && <><button type="button" className="add-budget-funds-button" onClick={() => setShowAddFunds(true)}>＋ Add funds</button>{manualFundsTotal > 0 && <><span className="budget-funds-note">Includes {formatCurrency(manualFundsTotal)} manually added</span><div className="budget-funds-history">{budgetContributions.map((entry) => <span key={entry.id}>{entry.accountName || accounts.find((account) => account.id === entry.accountId)?.name || 'Other account'} · {formatCurrency(Number(entry.amount ?? 0))}</span>)}</div></>}</>}</div>)}</div>
      {showAddFunds && <div className="budget-funds-overlay" role="dialog" aria-modal="true" aria-labelledby="budget-funds-title"><form className="budget-funds-dialog" onSubmit={submitBudgetFunds}><div className="budget-funds-dialog-header"><h2 id="budget-funds-title">Add funds to Available to Allocate</h2><button type="button" aria-label="Close" onClick={() => setShowAddFunds(false)}>×</button></div><p>Record money from savings or another account as extra budget money. This will not change the account balance.</p><label htmlFor="budget-funds-account">Source account</label><select id="budget-funds-account" value={fundsAccountId} onChange={(event) => setFundsAccountId(event.target.value)} required><option value="">Select an account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><label htmlFor="budget-funds-amount">Amount</label><input id="budget-funds-amount" type="number" min="0.01" step="0.01" value={fundsAmount} onChange={(event) => setFundsAmount(event.target.value)} placeholder="0.00" required /><div className="budget-funds-actions"><button type="button" className="budget-funds-cancel" onClick={() => setShowAddFunds(false)}>Cancel</button><button type="submit" disabled={!accounts.length || !fundsAccountId || !(Number(fundsAmount) > 0)}>Add funds</button></div></form></div>}

      <div className="daily-budget-section">
        <div className="daily-budget-header"><div><p className="chart-eyebrow">Daily budgeting</p><h2>How much can I spend?</h2><p className="daily-budget-description">Daily budgeting uses the month and pay period selected in the header.</p></div>{budgetMetrics?.status === 'over_budget' && <span className="daily-budget-status status-danger">Over budget</span>}{budgetMetrics?.status === 'completed' && <span className="daily-budget-status status-neutral">Period ended</span>}{budgetMetrics?.status === 'active' && budgetMetrics.dailyStatus === 'under' && <span className="daily-budget-status status-good">On track</span>}</div>

        {!budgetCategory ? <div className="daily-budget-empty">Select a specific category from the View filter above to use daily budgeting.</div> : !budgetMetrics?.hasBudget ? <div className="daily-budget-empty">No budget amount is available for <strong>{budgetCategory.name}</strong>. Add a category budget to start tracking daily spending.</div> : <>
          <div className="daily-budget-grid">
            <div className="daily-budget-primary"><span>Recommended daily spending</span>{budgetMetrics.status === 'over_budget' ? <strong className="amount-negative">Over budget</strong> : budgetMetrics.status === 'completed' ? <strong>—</strong> : <strong>{formatCurrency(budgetMetrics.currentDailyAllowance)}<small>/day</small></strong>}<p>{dailyStatusMessage}</p></div>
            <div className="daily-budget-stat"><span>Total budget</span><strong>{formatCurrency(budgetMetrics.budgetAmount)}</strong></div><div className="daily-budget-stat"><span>Total spent</span><strong>{formatCurrency(budgetMetrics.spent)}</strong></div><div className="daily-budget-stat"><span>Remaining</span><strong className={budgetMetrics.remainingBudget < 0 ? 'amount-negative' : ''}>{formatCurrency(budgetMetrics.remainingBudget)}</strong></div><div className="daily-budget-stat"><span>Days elapsed</span><strong>{budgetMetrics.daysElapsed}</strong></div><div className="daily-budget-stat"><span>Days remaining</span><strong>{budgetMetrics.remainingDays}</strong></div><div className="daily-budget-stat"><span>Original daily allowance</span><strong>{formatCurrency(budgetMetrics.originalDailyAllowance)}</strong></div><div className="daily-budget-stat"><span>Today's spending</span><strong>{budgetMetrics.isTodayInPeriod ? formatCurrency(budgetMetrics.todaysExpenses) : '—'}</strong></div><div className="daily-budget-stat"><span>Remaining today</span><strong className={dailyRemaining < 0 ? 'amount-negative' : ''}>{budgetMetrics.isTodayInPeriod ? formatCurrency(dailyRemaining) : '—'}</strong></div>
          </div>
          <div className="daily-budget-progress-area"><div className="daily-budget-progress-labels"><span>{budgetCategory.name} · {budgetPeriodLabel}</span><strong>{Math.min(100, Math.max(0, budgetMetrics.percentageUsed)).toFixed(1)}% used</strong></div><div className="daily-budget-progress-track" role="progressbar" aria-valuenow={Math.min(100, Math.max(0, budgetMetrics.percentageUsed))} aria-valuemin="0" aria-valuemax="100" aria-label={`${budgetCategory.name} budget used`}><div className="daily-budget-progress-fill" style={{ width: `${Math.min(100, Math.max(0, budgetMetrics.percentageUsed))}%` }} /></div><div className="daily-budget-progress-meta"><span>{formatCurrency(budgetMetrics.spent)} spent</span><span>{formatBudgetDate(budgetMetrics.startDate)} – {formatBudgetDate(budgetMetrics.endDate)}</span><span>{formatCurrency(budgetMetrics.budgetAmount)} budget</span></div></div>
        </>}
      </div>

      <div className="analytics-section-heading">
        <div><p className="chart-eyebrow">Explore your finances</p><h2>Analytics</h2><p className="analytics-range-description">Choose the time range for the charts below.</p></div>
        <div className="dashboard-filter-group dashboard-range-group"><label htmlFor="dashboard-range-filter">Analytics range</label><select id="dashboard-range-filter" value={rangeKey} onChange={(event) => setRangeKey(event.target.value)}><option value="month">This month</option><option value="3m">Last 3 months</option><option value="6m">Last 6 months</option><option value="12m">Last 12 months</option><option value="year">This year</option><option value="all">All time</option></select></div>
      </div>
      <div className="analytics-grid"><div className="analytics-card analytics-card-wide"><div className="chart-header"><div><p className="chart-eyebrow">Financial performance</p><h2>Income vs Expenses & Forecast</h2></div><div className="chart-summary-inline"><span>Income</span><strong>{formatCurrency(analyticsIncomeTotal)}</strong><span>Actual expenses</span><strong>{formatCurrency(totalActualExpense)}</strong><span>Estimated forecast</span><strong>{formatCurrency(totalForecastExpense)}</strong></div></div><FinanceTrendChart data={trendData} /></div><div className="analytics-card"><div className="chart-header"><div><p className="chart-eyebrow">Spending mix</p><h2>Expenses by Category</h2></div><div className="chart-summary-inline"><span>Estimated forecast</span><strong>{formatCurrency(totalForecastExpense)}</strong></div></div><CategoryBreakdownChart data={categoryBreakdownData} /></div></div>

      <div className="dashboard-section">
        <h2>{resolvedSelectedCategory === 'all' ? 'Budget left by category' : resolvedSelectedCategory === 'Uncategorized' ? 'Uncategorized expenses' : `${selectedCategoryLabel} breakdown`}</h2>
        {resolvedSelectedCategory === 'Uncategorized'
          ? <div className="entry-list">
              {uncategorizedEntries.length === 0
                ? <p className="empty-state">No uncategorized expenses found for this period.</p>
                : uncategorizedEntries.map((expense) => (
                    <div className="entry-list-item info-card" key={expense.id}>
                      <div className="info-card-header"><p className="info-card-label">Expense</p><span className="budget-card-badge">Uncategorized</span></div>
                      <h3>{expense.title}</h3>
                      <div className="budget-card-metrics">
                        <div><span className="budget-card-label">Amount</span><p>{formatCurrency(Number(expense.amount ?? 0))}</p></div>
                        <div><span className="budget-card-label">Date</span><p>{new Date(expense.date).toLocaleDateString('en-PH')}</p></div>
                      </div>
                    </div>
                  ))}
            </div>
          : filteredCategories.length === 0
            ? <p className="empty-state">{resolvedSelectedCategory === 'all' ? 'Create a budget category to start tracking what is left.' : `No budget category named ${selectedCategoryLabel} has been created yet.`}</p>
            : <div className="entry-list">
                {filteredCategories.map((category) => {
                  const spent = expenseEntries.filter((expense) => expense.category === category.name).reduce((total, expense) => total + Number(expense.amount ?? 0), 0)
                  const remaining = category.amount - spent
                  const isSelected = resolvedSelectedCategory === category.name
                  return (
                    <div className={`entry-list-item info-card ${isSelected ? 'is-selected' : ''}`} key={category.id} onClick={() => setSelectedCategory(category.name)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedCategory(category.name) } }}>
                      <div className="info-card-header"><p className="info-card-label">Category</p><span className="budget-card-badge">Open</span></div>
                      <h3>{category.name}</h3>
                      <div className="budget-card-metrics">
                        <div><span className="budget-card-label">Left</span><p className={remaining < 0 ? 'amount-negative' : ''}>{formatCurrency(remaining)}</p></div>
                        <div><span className="budget-card-label">Spent</span><p>{formatCurrency(spent)} / {formatCurrency(category.amount)}</p></div>
                      </div>
                    </div>
                  )
                })}
              </div>}
      </div>
    </section>
  )
}

export default Dashboard
