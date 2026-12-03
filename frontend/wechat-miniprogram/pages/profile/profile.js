const userService = require('../../services/mock-user-service')
const RECENT_LIMIT = 3

function pad(value) {
  return String(value).padStart(2, '0')
}

function normalizeRecord(item, index) {
  const timestamp = item.timestamp || item.createdAt || item.recordedAt || item.createTime || item.time
  const timestampValue = userService.parseTimestamp(timestamp)
  const date = timestampValue === null ? null : new Date(timestampValue)
  const bloodOxygen = Number(item.bloodOxygen !== undefined ? item.bloodOxygen : (item.blood_Oxygen !== undefined ? item.blood_Oxygen : item.spo2))
  const heartRate = Number(item.heartRate !== undefined ? item.heartRate : (item.heart_Rate !== undefined ? item.heart_Rate : item.pulse))
  const dateKey = date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : '日期未知'
  const timeText = date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : '时间未知'

  return {
    id: item.id || `${timestamp || 'unknown'}-${index}`,
    timestampValue: timestampValue ?? 0,
    dateKey,
    timeText,
    bloodOxygen: bloodOxygen > 0 && bloodOxygen < 95 ? bloodOxygen : null,
    heartRate: heartRate > 0 && (heartRate < 60 || heartRate > 100) ? heartRate : null
  }
}

function buildDateGroups(records) {
  const map = {}
  records.forEach((record) => {
    if (!map[record.dateKey]) map[record.dateKey] = []
    map[record.dateKey].push(record)
  })
  return Object.keys(map).map(date => ({ date, count: map[date].length, records: map[date] }))
}

Page({
  data: {
    allRecords: [],
    recentRecords: [],
    displayedRecords: [],
    dateGroups: [],
    selectedDate: '',
    maxDate: '',
    viewMode: 'recent',
    loading: true,
    errorMessage: ''
  },

  onLoad() {
    if (!userService.getCurrentUser()) return wx.reLaunch({ url: '/pages/auth/login/login' })
    const now = new Date()
    this.setData({ maxDate: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` })
  },

  onShow() {
    if (!userService.getCurrentUser()) return wx.reLaunch({ url: '/pages/auth/login/login' })
    const context = userService.getActiveElderContext()
    if (!userService.sameElderContext(this.recordsContext, context) || this.data.errorMessage) return this.loadData()
  },

  onUnload() { this.recordsRequest = null },

  onPullDownRefresh() {
    return this.loadData().finally(() => wx.stopPullDownRefresh())
  },

  loadData() {
    const context = userService.getActiveElderContext()
    if (userService.sameElderContext(this.recordsContext, context) && this.recordsRequest) {
      return this.recordsRequest
    }
    this.recordsContext = context
    this.recordsRequest = null
    this.setData({
      allRecords: [], recentRecords: [], displayedRecords: [], dateGroups: [], selectedDate: '', viewMode: 'recent'
    })
    if (!context.elderId) {
      this.setData({ loading: false, errorMessage: '请先在编辑资料中关联老人账号' })
      return Promise.resolve()
    }
    this.setData({ loading: true, errorMessage: '' })
    const isCurrent = () => this.recordsRequest === request &&
      userService.sameElderContext(context, userService.getActiveElderContext())
    const request = userService.getAbnormalData(context.elderId, { days: 30 })
      .then(source => {
        if (!isCurrent()) return
        const records = source
          .filter(item => item && item.isAbnormal !== false)
          .map(normalizeRecord)
          .filter(item => item.bloodOxygen || item.heartRate)
          .sort((a, b) => b.timestampValue - a.timestampValue)
        const recentRecords = records.slice(0, RECENT_LIMIT)
        const dateGroups = buildDateGroups(records)

        this.setData({
          allRecords: records,
          recentRecords,
          displayedRecords: recentRecords,
          dateGroups,
          selectedDate: '',
          viewMode: 'recent'
        })
      })
      .catch(error => {
        if (this.recordsRequest !== request) return
        if (!userService.getToken()) return wx.reLaunch({ url: '/pages/auth/login/login' })
        if (isCurrent()) this.setData({ errorMessage: error.message || '数据加载失败，请检查网络后重试' })
      })
      .finally(() => {
        if (this.recordsRequest !== request) return
        this.recordsRequest = null
        this.setData({ loading: false })
      })
    this.recordsRequest = request
    return request
  },

  onDateChange(e) {
    this.showDate(e.detail.value)
  },

  selectDate(e) {
    this.showDate(e.currentTarget.dataset.date)
  },

  showDate(date) {
    const displayedRecords = this.data.allRecords.filter(item => item.dateKey === date)
    this.setData({ selectedDate: date, displayedRecords, viewMode: 'date' })
  },

  showRecent() {
    this.setData({ selectedDate: '', displayedRecords: this.data.recentRecords, viewMode: 'recent' })
  }
})
