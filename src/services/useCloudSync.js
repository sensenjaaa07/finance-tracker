import { useEffect, useRef, useState } from 'react'

const EMPTY_DATA = {
  expenses: [],
  income: [],
  categories: [],
  categoryEntries: {},
  accounts: [],
  transfers: [],
  budgets: [],
  budgetContributions: [],
  budgetCycle: 'monthly',
  payPeriods: [],
}

const restoreDates = (value, key = '') => {
  if (Array.isArray(value)) return value.map((item) => restoreDates(item, key))
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string' && /date$/i.test(key)) {
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? value : date
    }
    return value
  }
  return Object.fromEntries(Object.entries(value).map(([entryKey, entryValue]) => [entryKey, restoreDates(entryValue, entryKey)]))
}

const restoreAccounts = (data) => {
  if (Array.isArray(data?.accounts)) return data.accounts
  const legacyAccounts = data?.netWorth && typeof data.netWorth === 'object' ? Object.values(data.netWorth).flatMap((entries) => entries ?? []) : []
  const byId = new Map()
  legacyAccounts.forEach((entry) => {
    if (entry?.id) byId.set(entry.id, entry)
  })
  return Array.from(byId.values())
}

const applyData = (data, setters) => {
  const restored = restoreDates(data ?? EMPTY_DATA)
  setters.setExpenseEntries(Array.isArray(restored?.expenses) ? restored.expenses : [])
  setters.setIncomeEntries(Array.isArray(restored?.income) ? restored.income : [])
  setters.setCategoryDefinitions(Array.isArray(restored?.categories) ? restored.categories : [])
  setters.setCategoryEntriesByMonth(restored?.categoryEntries && typeof restored.categoryEntries === 'object' ? restored.categoryEntries : {})
  setters.setAccountEntries(restoreAccounts(restored))
  setters.setTransfers(Array.isArray(restored?.transfers) ? restored.transfers : [])
  setters.setBudgets(Array.isArray(restored?.budgets) ? restored.budgets : [])
  setters.setBudgetContributions(Array.isArray(restored?.budgetContributions) ? restored.budgetContributions : [])
  const restoredCycle = typeof restored?.budgetCycle === 'string' ? restored.budgetCycle : 'monthly'
  const restoredPeriods = Array.isArray(restored?.payPeriods) ? restored.payPeriods : []
  const customMatch = restoredCycle.match(/^custom\|(\d{4}-\d{2}-\d{2})\|(\d{4}-\d{2}-\d{2})$/)
  const migratedPeriods = customMatch && !restoredPeriods.some((period) => period.start === customMatch[1] && period.end === customMatch[2])
    ? [...restoredPeriods, { start: customMatch[1], end: customMatch[2] }]
    : restoredPeriods
  setters.setBudgetCycle(restoredCycle === 'fortnightly-1' || restoredCycle === 'fortnightly-2' ? 'monthly' : restoredCycle)
  setters.setPayPeriods(migratedPeriods)
}

const readCloudData = async () => {
  const response = await fetch('/api/data', { method: 'GET', cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } })
  if (!response.ok) throw new Error(`Unable to load Redis data (${response.status}).`)
  return response.json()
}

const saveCloudData = async (data) => {
  const response = await fetch('/api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
  if (!response.ok) throw new Error(`Unable to save Redis data (${response.status}).`)
  return response.json()
}

export default function useCloudSync(data, setters) {
  const [cloudReady, setCloudReady] = useState(false)
  const [syncStatus, setSyncStatus] = useState('loading')
  const [cloudError, setCloudError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const skipNextSave = useRef(false)
  const saveTimer = useRef(null)
  const settersRef = useRef(setters)
  const dataRef = useRef(data)

  useEffect(() => {
    settersRef.current = setters
  }, [setters])

  useEffect(() => {
    dataRef.current = data
  }, [data])

  useEffect(() => {
    let cancelled = false
    const loadFromRedis = async () => {
      try {
        const result = await readCloudData()
        const stored = result?.data
        if (cancelled) return
        skipNextSave.current = true
        applyData(stored?.data ?? EMPTY_DATA, settersRef.current)
        setCloudError('')
        setCloudReady(true)
        setSyncStatus('connected')
      } catch (error) {
        console.error('Redis load failed:', error)
        if (!cancelled) {
          setCloudError(error.message || 'Unable to connect to Redis.')
          setCloudReady(false)
          setSyncStatus('offline')
        }
      }
    }
    loadFromRedis()
    return () => { cancelled = true }
  }, [loadAttempt])

  useEffect(() => {
    if (!cloudReady) return undefined
    if (skipNextSave.current) { skipNextSave.current = false; return undefined }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      try {
        setSyncStatus('saving')
        await saveCloudData(dataRef.current)
        setCloudError('')
        setSyncStatus('connected')
      } catch (error) {
        console.error('Redis save failed:', error)
        setCloudError(error.message || 'Unable to save to Redis.')
        setSyncStatus('offline')
      }
    }, 150)
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [cloudReady, data.expenses, data.income, data.categories, data.categoryEntries, data.accounts, data.transfers, data.budgets, data.budgetContributions, data.budgetCycle, data.payPeriods])

  const retryCloudSync = () => {
    setCloudReady(false)
    setSyncStatus('loading')
    setCloudError('')
    setLoadAttempt((attempt) => attempt + 1)
  }

  return { cloudReady, syncStatus, cloudError, retryCloudSync }
}
