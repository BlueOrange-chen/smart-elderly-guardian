const userService = require('../../services/mock-user-service')

function formatTime(timestamp) {
  if (timestamp === null) return '时间未知'
  const date = new Date(timestamp)
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

Page({
  data: { records: [], loading: true, error: '' },
  onLoad() { if (!userService.getCurrentUser()) return wx.reLaunch({ url: '/pages/auth/login/login' }); this.loadData() },
  onUnload() { this.recordsRequest = null },
  onPullDownRefresh() { return this.loadData().finally(() => wx.stopPullDownRefresh()) },
  loadData() {
    if (this.recordsRequest) return this.recordsRequest
    const elderId = userService.getActiveElderId()
    if (!elderId) {
      this.setData({ loading: false, error: '当前账号缺少老人编号' })
      return Promise.resolve()
    }
    this.setData({ loading: true, error: '' })
    const request = userService.getAbnormalData(elderId, { limit: 10 })
      .then(source => {
        if (this.recordsRequest !== request) return
        const records = source.filter(item => item && item.isAbnormal !== false).map((item, index) => {
          const timeValue = item.timestamp || item.createdAt || item.recordedAt || item.createTime || item.time
          const heartRate = Number(item.heartRate !== undefined ? item.heartRate : (item.heart_Rate !== undefined ? item.heart_Rate : item.pulse))
          const bloodOxygen = Number(item.bloodOxygen !== undefined ? item.bloodOxygen : (item.blood_Oxygen !== undefined ? item.blood_Oxygen : item.spo2))
          const timestamp = userService.parseTimestamp(timeValue)
          return { id: item.id || index, time: formatTime(timestamp), timestamp: timestamp ?? 0, heartRate: heartRate > 0 && (heartRate < 60 || heartRate > 100) ? heartRate : null, bloodOxygen: bloodOxygen > 0 && bloodOxygen < 95 ? bloodOxygen : null }
        }).filter(item => item.heartRate || item.bloodOxygen).sort((a, b) => b.timestamp - a.timestamp).slice(0, 10)
        this.setData({ records })
      })
      .catch(error => {
        if (this.recordsRequest !== request) return
        if (!userService.getToken()) return wx.reLaunch({ url: '/pages/auth/login/login' })
        this.setData({ error: error.message || '暂时无法获取记录，请稍后再试' })
      })
      .finally(() => {
        if (this.recordsRequest !== request) return
        this.recordsRequest = null
        this.setData({ loading: false })
      })
    this.recordsRequest = request
    return request
  }
})
