const userService = require('../../services/mock-user-service')
const healthService = require('../profile/health-data-service')
const latestHealth = require('../profile/latest-health')

Page({
  data: { profile: {}, healthData: {}, updatedAt: '--:--', loading: false, greeting: '您好', healthStatus: { title: '暂无有效读数', state: 'unknown' }, todayPlans: [], planTotal: 0, planCompleted: 0, planAllCompleted: false },
  onShow() {
    if (this.preparePage()) this.startAutoRefresh()
  },
  onHide() { this.stopAutoRefresh() },
  onUnload() {
    this.stopAutoRefresh()
    this.healthRequest = null
  },
  onPullDownRefresh() { return this.getLatestData().finally(() => wx.stopPullDownRefresh()) },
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
    if (user.role !== 'elderly') {
      wx.switchTab({ url: '/pages/index/index' })
      return false
    }
    const hour = new Date().getHours()
    this.setData({ profile: userService.getActiveElderProfile() || user.profile || {}, greeting: hour < 11 ? '早上好' : hour < 18 ? '下午好' : '晚上好' })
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
    this.setData({ todayPlans: summary.plans.slice(0, 4), planTotal: summary.total, planCompleted: summary.completed, planAllCompleted: summary.allCompleted })
  },
  toggleTodayPlan(e) {
    healthService.toggleCarePlanCompletion(e.currentTarget.dataset.id)
    this.loadCareSummary()
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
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
  openAi() { wx.navigateTo({ url: '/pages/elderly-ai/elderly-ai' }) },
  openRecords() { wx.navigateTo({ url: '/pages/elderly-records/elderly-records' }) },
  callFamily() {
    const phone = this.data.profile.emergencyContact
    if (!phone) return wx.showToast({ title: '尚未填写家属电话', icon: 'none' })
    wx.makePhoneCall({ phoneNumber: phone })
  },
  logout() { wx.showModal({ title: '退出账号', content: '确定要退出吗？', success: res => { if (res.confirm) { userService.logout(); wx.reLaunch({ url: '/pages/auth/login/login' }) } } }) }
})
