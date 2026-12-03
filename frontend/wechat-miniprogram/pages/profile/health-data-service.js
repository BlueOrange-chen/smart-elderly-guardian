// 小程序端健康数据、任务计划和首次使用引导的本地存储服务。
const userService = require('../../services/mock-user-service')

// 旧历史没有可信的设备归属和采集时间，从新版统计中隔离。
const HISTORY_KEY = 'healthHistoryV2'
const CARE_PLANS_KEY = 'carePlansV1'
const GUIDE_KEY = 'onboardingGuideV1'
const MAX_HISTORY_ITEMS = 1000
const MAX_HISTORY_AGE = 90 * 24 * 60 * 60 * 1000

function numberOrNull(value) {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function normalizeHealthData(data) {
  const source = data || {}
  return {
    heartRate: numberOrNull(source.heartRate !== undefined ? source.heartRate : source.heart_Rate),
    bloodOxygen: numberOrNull(source.bloodOxygen !== undefined ? source.bloodOxygen : source.blood_Oxygen),
    temperature: numberOrNull(source.temperature),
    humidity: numberOrNull(source.humidity)
  }
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function dateKey(timestamp) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function appendHealthSnapshot(data) {
  const normalized = normalizeHealthData(data)
  const timestamp = data.measuredAt
  const now = Date.now()
  if (!Number.isFinite(timestamp) || timestamp > now || timestamp < now - MAX_HISTORY_AGE) return
  if (!normalized.heartRate && !normalized.bloodOxygen) return

  const history = getHealthHistory()
  const deviceId = String(data.deviceId || '')
  const readingId = data.id ?? data.recordId ?? timestamp
  const id = JSON.stringify([deviceId, String(readingId)])
  if (history.some(item => item.id === id)) return

  const snapshot = { id, timestamp, date: dateKey(timestamp), ...normalized }
  const nextHistory = history.concat(snapshot)
    .filter(item => item.timestamp >= now - MAX_HISTORY_AGE)
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-MAX_HISTORY_ITEMS)
  userService.setUserData(HISTORY_KEY, nextHistory)
}

function getHealthHistory() {
  const history = userService.getUserData(HISTORY_KEY, [])
  return Array.isArray(history) ? history : []
}

function average(sum, count) {
  return count ? Math.round(sum / count * 10) / 10 : null
}

function getDailyHealthTrend(days) {
  const duration = Number(days) || 7
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - duration + 1)
  const groups = {}
  getHealthHistory()
    .filter(item => Number(item.timestamp) >= start.getTime())
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp))
    .forEach((item) => {
      const key = item.date || dateKey(item.timestamp)
      if (!groups[key]) groups[key] = { date: key, count: 0, heartSum: 0, heartCount: 0, oxygenSum: 0, oxygenCount: 0 }
      const group = groups[key]
      group.count += 1
      if (numberOrNull(item.heartRate)) { group.heartSum += Number(item.heartRate); group.heartCount += 1 }
      if (numberOrNull(item.bloodOxygen)) { group.oxygenSum += Number(item.bloodOxygen); group.oxygenCount += 1 }
    })
  return Object.keys(groups).sort().map((key) => {
    const group = groups[key]
    return {
      date: key,
      label: key.slice(5).replace('-', '/'),
      count: group.count,
      heartRate: average(group.heartSum, group.heartCount),
      bloodOxygen: average(group.oxygenSum, group.oxygenCount)
    }
  })
}

function getHealthReportSummary(days) {
  const duration = Number(days) || 7
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - duration + 1)
  const snapshots = getHealthHistory()
    .filter(item => Number(item.timestamp) >= start.getTime())
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp))
  let heartSum = 0
  let heartCount = 0
  let oxygenSum = 0
  let oxygenCount = 0
  let abnormalCount = 0
  snapshots.forEach((item) => {
    const heartRate = numberOrNull(item.heartRate)
    const bloodOxygen = numberOrNull(item.bloodOxygen)
    if (heartRate) { heartSum += heartRate; heartCount += 1 }
    if (bloodOxygen) { oxygenSum += bloodOxygen; oxygenCount += 1 }
    if ((heartRate && (heartRate < 60 || heartRate > 100)) || (bloodOxygen && bloodOxygen < 95)) abnormalCount += 1
  })
  const latest = snapshots.length ? snapshots[snapshots.length - 1] : null
  return {
    days: duration,
    recordCount: snapshots.length,
    abnormalCount,
    averageHeartRate: average(heartSum, heartCount),
    averageBloodOxygen: average(oxygenSum, oxygenCount),
    latest
  }
}

function getTodayKey() {
  return dateKey(Date.now())
}

function getCarePlans() {
  const plans = userService.getUserData(CARE_PLANS_KEY, [])
  return (Array.isArray(plans) ? plans : []).slice().sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
}

function saveCarePlans(plans) {
  userService.setUserData(CARE_PLANS_KEY, plans)
  return plans
}

function addCarePlan(payload) {
  const plans = getCarePlans()
  const plan = {
    id: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: String(payload.title || '').trim(),
    type: payload.type || 'medicine',
    time: payload.time || '08:00',
    completedDates: [],
    createdAt: Date.now()
  }
  return saveCarePlans(plans.concat(plan))
}

function deleteCarePlan(id) {
  return saveCarePlans(getCarePlans().filter(item => item.id !== id))
}

function toggleCarePlanCompletion(id, targetDate = getTodayKey()) {
  const plans = getCarePlans().map((item) => {
    if (item.id !== id) return item
    const completedDates = Array.isArray(item.completedDates) ? item.completedDates.slice() : []
    const index = completedDates.indexOf(targetDate)
    if (index >= 0) completedDates.splice(index, 1)
    else completedDates.push(targetDate)
    return { ...item, completedDates: completedDates.slice(-90) }
  })
  saveCarePlans(plans)
  return getTodayCarePlans(targetDate)
}

function getTodayCarePlans(targetDate = getTodayKey()) {
  return getCarePlans().map(item => ({
    ...item,
    completed: Array.isArray(item.completedDates) && item.completedDates.includes(targetDate)
  }))
}

function getTodayCareSummary(targetDate = getTodayKey()) {
  const plans = getTodayCarePlans(targetDate)
  const completed = plans.filter(item => item.completed).length
  return { plans, total: plans.length, completed, allCompleted: plans.length > 0 && completed === plans.length }
}

function hasSeenGuide() {
  return userService.getUserData(GUIDE_KEY, false) === true
}

function markGuideSeen() {
  userService.setUserData(GUIDE_KEY, true)
}

module.exports = {
  normalizeHealthData,
  appendHealthSnapshot,
  getHealthHistory,
  getDailyHealthTrend,
  getHealthReportSummary,
  dateKey,
  getTodayKey,
  getCarePlans,
  addCarePlan,
  deleteCarePlan,
  toggleCarePlanCompletion,
  getTodayCarePlans,
  getTodayCareSummary,
  hasSeenGuide,
  markGuideSeen
}
