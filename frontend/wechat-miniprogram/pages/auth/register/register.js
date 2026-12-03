const userService = require('../../../services/mock-user-service')

Page({
  data: {
    role: 'family',
    username: '',
    password: '',
    confirmPassword: '',
    genders: ['男', '女'],
    genderIndex: 0,
    profile: {
      name: '',
      age: '',
      phone: '',
      emergencyContact: '',
      address: '',
      medicalHistory: '',
      deviceId: ''
    },
    loading: false
  },
  selectRole(e) { this.setData({ role: e.currentTarget.dataset.role }) },
  onAccountInput(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }) },
  onProfileInput(e) { this.setData({ [`profile.${e.currentTarget.dataset.field}`]: e.detail.value }) },
  onGenderChange(e) { this.setData({ genderIndex: Number(e.detail.value) }) },
  submit() {
    if (this.data.loading) return
    const { username, password, confirmPassword, role, profile, genders, genderIndex } = this.data
    if (username.trim().length < 3) return wx.showToast({ title: '账号至少需要 3 个字符', icon: 'none' })
    if (password.length < 6) return wx.showToast({ title: '密码至少需要 6 位', icon: 'none' })
    if (password !== confirmPassword) return wx.showToast({ title: '两次输入的密码不一致', icon: 'none' })
    if (role === 'elderly' && !profile.name.trim()) return wx.showToast({ title: '请填写老人姓名', icon: 'none' })
    const age = Number(profile.age)
    if (role === 'elderly' && (!Number.isInteger(age) || age < 1 || age > 120)) {
      return wx.showToast({ title: '请填写正确的年龄', icon: 'none' })
    }

    const finalProfile = role === 'family'
      ? { name: profile.name.trim(), phone: profile.phone.trim() }
      : {
          name: profile.name.trim(),
          age,
          gender: genders[genderIndex],
          phone: profile.phone.trim(),
          emergencyContact: profile.emergencyContact.trim(),
          address: profile.address.trim(),
          medicalHistory: profile.medicalHistory.trim(),
          ...(profile.deviceId.trim() ? { deviceId: profile.deviceId.trim() } : {})
        }

    this.setData({ loading: true })
    userService.register({ username: username.trim(), password, role, profile: finalProfile })
      .then(user => {
        wx.showToast({ title: '注册成功', icon: 'success' })
        setTimeout(() => userService.enterUserHome(user), 350)
      })
      .catch(error => wx.showToast({ title: error.message, icon: 'none' }))
      .finally(() => this.setData({ loading: false }))
  }
})
