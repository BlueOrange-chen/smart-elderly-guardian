const userService = require('../../services/mock-user-service')
const healthService = require('./health-data-service')

const CACHE_KEY = 'latestHealthV2'
const MAX_READING_AGE = 5 * 60 * 1000

function updatePage(page, healthData, failed = false) {
  const measuredAt = healthData.measuredAt
  const date = Number.isFinite(measuredAt) ? new Date(measuredAt) : null
  const pad = value => String(value).padStart(2, '0')
  const updatedAt = date ? pad(date.getMonth() + 1) + '/' + pad(date.getDate()) + ' ' +
    pad(date.getHours()) + ':' + pad(date.getMinutes()) : '--:--'
  const { heartRate, bloodOxygen } = healthService.normalizeHealthData(healthData)
  let title = '暂无有效读数'
  let state = 'unknown'
  if (failed) title = '数据刷新失败'
  else if ((heartRate || bloodOxygen) && !date) title = '采集时间未知'
  else if (date && measuredAt > Date.now()) title = '采集时间异常'
  else if (date && Date.now() - measuredAt > MAX_READING_AGE) title = '读数已过期'
  else if ((heartRate && (heartRate < 60 || heartRate > 100)) || (bloodOxygen && bloodOxygen < 95)) {
    title = '最新读数需关注'
    state = 'warning'
  } else if (heartRate && bloodOxygen) {
    title = '最新读数在参考范围内'
    state = 'normal'
  } else if (heartRate || bloodOxygen) {
    title = '部分指标暂无读数'
  }
  page.setData({ healthData, updatedAt, healthStatus: { title, state } })
}

function restoreLatestHealth(page) {
  const context = userService.getActiveElderContext()
  if (userService.sameElderContext(page.healthContext, context)) return false
  page.healthContext = context
  page.healthRequest = null
  page.setData({ loading: false })
  const cached = userService.getUserData(CACHE_KEY, null)
  const healthData = context.elderId && cached && cached.deviceId === context.deviceId ? cached.data : {}
  updatePage(page, healthData || {})
  return true
}

function refreshLatestHealth(page) {
  restoreLatestHealth(page)
  const context = page.healthContext
  if (!context.elderId) {
    wx.showToast({ title: '当前未选择老人账号', icon: 'none' })
    return Promise.resolve()
  }
  if (page.healthRequest) return page.healthRequest
  page.setData({ loading: true })

  const isCurrent = () => page.healthRequest === request &&
    userService.sameElderContext(context, userService.getActiveElderContext())
  const request = userService.getLatestSensorData(context.elderId, context.deviceId)
    .then(healthData => {
      if (!isCurrent()) return
      const data = healthData || {}
      updatePage(page, data)
      userService.setUserData(CACHE_KEY, { deviceId: context.deviceId, data })
      if (healthData) healthService.appendHealthSnapshot({ ...healthData, deviceId: healthData.deviceId || context.deviceId })
    })
    .catch(error => {
      if (page.healthRequest !== request) return
      if (!userService.getToken()) return wx.reLaunch({ url: '/pages/auth/login/login' })
      if (!isCurrent()) return
      updatePage(page, page.data.healthData, true)
      wx.showToast({ title: error.message, icon: 'none' })
    })
    .finally(() => {
      if (page.healthRequest !== request) return
      page.healthRequest = null
      page.setData({ loading: false })
    })
  page.healthRequest = request
  return request
}

module.exports = { restoreLatestHealth, refreshLatestHealth }
