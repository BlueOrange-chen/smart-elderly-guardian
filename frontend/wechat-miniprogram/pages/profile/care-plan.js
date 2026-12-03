// 本地每日用药和健康测量计划。
const userService = require('../../services/mock-user-service')
const healthService = require('./health-data-service')

const PLAN_TYPES = [
  { value: 'medicine', label: '按时用药', icon: '药', defaultTitle: '按时服药' },
  { value: 'pressure', label: '测量血压', icon: '压', defaultTitle: '测量血压' },
  { value: 'oxygen', label: '测量血氧', icon: '氧', defaultTitle: '测量血氧' },
  { value: 'other', label: '其他事项', icon: '事', defaultTitle: '健康照护' }
]

Page({
  data: {
    role: 'family',
    plans: [],
    completed: 0,
    formVisible: false,
    typeLabels: PLAN_TYPES.map(item => item.label),
    typeIndex: 0,
    form: { title: '', time: '08:00' }
  },

  onLoad() {
    const user = userService.getCurrentUser()
    if (!user) return wx.reLaunch({ url: '/pages/auth/login/login' })
    this.setData({ role: user.role })
  },

  onShow() {
    this.loadPlans()
  },

  loadPlans() {
    const summary = healthService.getTodayCareSummary()
    const plans = summary.plans.map((item) => {
      const type = PLAN_TYPES.find(option => option.value === item.type) || PLAN_TYPES[3]
      return { ...item, typeLabel: type.label, icon: type.icon }
    })
    this.setData({ plans, completed: summary.completed })
  },

  toggleForm() {
    this.setData({ formVisible: !this.data.formVisible })
  },

  onTitleInput(e) {
    this.setData({ 'form.title': e.detail.value })
  },

  onTypeChange(e) {
    this.setData({ typeIndex: Number(e.detail.value) })
  },

  onTimeChange(e) {
    this.setData({ 'form.time': e.detail.value })
  },

  addPlan() {
    const type = PLAN_TYPES[this.data.typeIndex]
    const title = String(this.data.form.title || '').trim() || type.defaultTitle
    if (healthService.getCarePlans().length >= 30) return wx.showToast({ title: '最多可以添加30项计划', icon: 'none' })
    healthService.addCarePlan({ title, type: type.value, time: this.data.form.time })
    this.setData({ formVisible: false, typeIndex: 0, form: { title: '', time: '08:00' } })
    this.loadPlans()
    wx.showToast({ title: '计划已添加', icon: 'success' })
  },

  togglePlan(e) {
    healthService.toggleCarePlanCompletion(e.currentTarget.dataset.id)
    this.loadPlans()
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' })
  },

  deletePlan(e) {
    const id = e.currentTarget.dataset.id
    const plan = this.data.plans.find(item => item.id === id)
    wx.showModal({
      title: '删除计划',
      content: `确定删除“${plan ? plan.title : '这项计划'}”吗？`,
      confirmColor: '#e45c52',
      success: (res) => {
        if (!res.confirm) return
        healthService.deleteCarePlan(id)
        this.loadPlans()
      }
    })
  }
})
