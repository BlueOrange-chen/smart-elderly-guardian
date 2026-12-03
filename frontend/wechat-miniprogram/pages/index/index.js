const userService = require('../../services/mock-user-service')
const healthService = require('../profile/health-data-service')
const latestHealth = require('../profile/latest-health')

Page({
  data: { healthData: {}, loading: false, updatedAt: '--:--', userName: '家属', elderName: '尚未关联老人', elderAge: '', elderGender: '', hasLinkedElder: false, todayPlans: [], planTotal: 0, planCompleted: 0, planAllCompleted: false },
  onShow() {
    if (this.preparePage()) this.startAutoRefresh()
  },
  onHide() { this.stopAutoRefresh() },
  onUnload() {
    this.stopAutoRefresh()
    this.healthRequest = null
  },
  startAutoRefresh() {
    this.stopAutoRefresh()
    this.healthRefreshTimer = setInterval(() => {
      if (!this.data.loading && userService.getActiveElderId()) this.getLatestData()
    }, 10000)
  },
  stopAutoRefresh() {
    if (!this.healthRefreshTimer) return
    clearInterval(this.healthRefreshTimer)
    this.healthRefreshTimer = null
  },
  preparePage() {
    const user = userService.getCurrentUser()
    if (!user) {
      wx.reLaunch({ url: '/pages/auth/login/login' })
      return false
    }
    if (user.role !== 'family') {
      wx.reLaunch({ url: '/pages/elderly/elderly' })
      return false
    }
    const profile = user.profile || {}
    const elder = userService.getActiveElderProfile()
    this.setData({
      userName: profile.name || user.username,
      elderName: elder ? elder.name : '尚未关联老人',
      elderAge: elder ? (elder.age || '') : '',
      elderGender: elder ? (elder.gender || '') : '',
      hasLinkedElder: Boolean(elder)
    })
    this.loadCareSummary()
    latestHealth.restoreLatestHealth(this)
    if (this.healthContext.elderId) this.getLatestData()
    if (!this.guideChecked) {
      this.guideChecked = true
      this.showGuideIfNeeded()
    }
    return true
  },
  getLatestData() { return latestHealth.refreshLatestHealth(this) },
  loadCareSummary() {
    const summary = healthService.getTodayCareSummary()
    this.setData({ todayPlans: summary.plans.slice(0, 3), planTotal: summary.total, planCompleted: summary.completed, planAllCompleted: summary.allCompleted })
  },
  toggleTodayPlan(e) {
    healthService.toggleCarePlanCompletion(e.currentTarget.dataset.id)
    this.loadCareSummary()
  },
  openProfileEdit() { wx.navigateTo({ url: '/pages/profile/edit' }) },
  openHealthTrends() { wx.navigateTo({ url: '/pages/profile/health-trends' }) },
  openCarePlan() { wx.navigateTo({ url: '/pages/profile/care-plan' }) },
  openHealthReport() { wx.navigateTo({ url: '/pages/profile/health-report' }) },
  openGuide() { wx.navigateTo({ url: '/pages/profile/guide?manual=1' }) },
  showGuideIfNeeded() {
    if (healthService.hasSeenGuide()) return
    healthService.markGuideSeen()
    setTimeout(() => wx.navigateTo({ url: '/pages/profile/guide' }), 300)
  },
  openCamera() { wx.navigateTo({ url: '/pages/camera/camera' }) },
  logout() {
    wx.showModal({ title: '退出登录', content: '确定要退出当前账号吗？', success: (res) => { if (res.confirm) { userService.logout(); wx.reLaunch({ url: '/pages/auth/login/login' }) } } })
  }
})
