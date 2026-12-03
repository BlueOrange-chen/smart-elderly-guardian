// 家属和老人共用的个人资料、账号关联与设备绑定页面。
const userService = require('../../services/mock-user-service')

const EMPTY_PROFILE = {
  name: '',
  gender: '男',
  age: '',
  phone: '',
  emergencyContactName: '',
  emergencyContact: '',
  address: '',
  medicalHistory: '',
  deviceId: ''
}

Page({
  data: {
    role: 'family',
    profile: { ...EMPTY_PROFILE },
    genders: ['男', '女'],
    genderIndex: 0,
    saving: false,
    elderUsername: '',
    relationship: '',
    linking: false,
    linkedElders: [],
    selectedElderId: '',
    binding: false
  },

  onLoad() {
    this.loadPageData()
  },

  loadPageData() {
    const user = userService.getCurrentUser()
    if (!user) return wx.reLaunch({ url: '/pages/auth/login/login' })
    const source = user.role === 'elderly'
      ? (userService.getActiveElderProfile() || user.profile || {})
      : (user.profile || {})
    const profile = { ...EMPTY_PROFILE, ...source }
    const genderIndex = this.data.genders.indexOf(profile.gender)
    this.setData({
      role: user.role,
      profile,
      genderIndex: genderIndex < 0 ? 0 : genderIndex,
      linkedElders: userService.getLinkedElders(),
      selectedElderId: userService.getActiveElderId()
    })
    wx.setNavigationBarTitle({ title: user.role === 'elderly' ? '我的个人信息' : '账号与家庭' })
  },

  onProfileInput(e) {
    this.setData({ [`profile.${e.currentTarget.dataset.field}`]: e.detail.value })
  },

  onLinkInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  onGenderChange(e) {
    this.setData({ genderIndex: Number(e.detail.value) })
  },

  isValidPhone(phone) {
    return !phone || /^1\d{10}$/.test(phone)
  },

  saveProfile() {
    if (this.data.saving) return
    const { role, genders, genderIndex } = this.data
    const profile = { ...this.data.profile }
    if (role === 'elderly') {
      if (!String(profile.name || '').trim()) return wx.showToast({ title: '请填写姓名', icon: 'none' })
      const age = Number(profile.age)
      if (!Number.isInteger(age) || age < 1 || age > 120) return wx.showToast({ title: '请填写正确的年龄', icon: 'none' })
    }
    if (![profile.phone, profile.emergencyContact].every(phone => this.isValidPhone(String(phone || '').trim()))) {
      return wx.showToast({ title: '请填写正确的手机号码', icon: 'none' })
    }

    profile.name = String(profile.name || '').trim()
    profile.phone = String(profile.phone || '').trim()
    profile.emergencyContactName = String(profile.emergencyContactName || '').trim()
    profile.emergencyContact = String(profile.emergencyContact || '').trim()
    profile.address = String(profile.address || '').trim()
    profile.medicalHistory = String(profile.medicalHistory || '').trim()
    profile.gender = genders[genderIndex]

    this.setData({ saving: true })
    try {
      userService.updateProfile(profile)
      wx.showToast({ title: '已保存到当前设备', icon: 'success' })
      this.setData({ saving: false })
    } catch (error) {
      wx.showToast({ title: error.message || '保存失败', icon: 'none' })
      this.setData({ saving: false })
    }
  },

  linkElder() {
    if (this.data.linking) return
    const elderUsername = this.data.elderUsername.trim()
    const relationship = this.data.relationship.trim()
    if (!elderUsername) return wx.showToast({ title: '请输入老人账号', icon: 'none' })
    if (!relationship) return wx.showToast({ title: '请输入与老人的关系', icon: 'none' })

    this.setData({ linking: true })
    userService.linkElder(elderUsername, relationship)
      .then(() => {
        wx.showToast({ title: '关联成功', icon: 'success' })
        this.setData({ elderUsername: '', relationship: '' })
        this.loadPageData()
      })
      .catch(error => wx.showToast({ title: error.message || '关联失败', icon: 'none' }))
      .finally(() => this.setData({ linking: false }))
  },

  selectElder(e) {
    try {
      const elder = userService.selectElder(e.currentTarget.dataset.id)
      this.setData({ selectedElderId: elder.elderId })
      wx.showToast({ title: `已选择${elder.name}`, icon: 'none' })
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' })
    }
  },

  bindDevice() {
    if (this.data.binding) return
    const deviceId = String(this.data.profile.deviceId || '').trim()
    if (!deviceId) return wx.showToast({ title: '请输入设备编号', icon: 'none' })
    this.setData({ binding: true })
    userService.bindDevice(deviceId)
      .then(() => wx.showToast({ title: '设备绑定成功', icon: 'success' }))
      .catch(error => wx.showToast({ title: error.message || '设备绑定失败', icon: 'none' }))
      .finally(() => this.setData({ binding: false }))
  }
})
