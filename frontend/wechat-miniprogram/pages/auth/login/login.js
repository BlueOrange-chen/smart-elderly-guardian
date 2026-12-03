const userService = require('../../../services/mock-user-service')
const config = require('../../../config')

Page({
  data: { username: '', password: '', loading: false, development: false },
  onLoad() {
    this.setData({ development: config.isDevelopmentBuild() })
    const user = userService.getCurrentUser()
    if (user) userService.enterUserHome(user)
  },
  onUsernameInput(e) { this.setData({ username: e.detail.value }) },
  onPasswordInput(e) { this.setData({ password: e.detail.value }) },
  submit() {
    if (this.data.loading) return
    if (!this.data.username.trim() || !this.data.password) return wx.showToast({ title: '请输入账号和密码', icon: 'none' })
    this.setData({ loading: true })
    userService.login(this.data.username, this.data.password)
      .then(user => {
        wx.showToast({ title: '登录成功', icon: 'success' })
        setTimeout(() => userService.enterUserHome(user), 300)
      })
      .catch(error => wx.showToast({ title: error.message, icon: 'none' }))
      .finally(() => this.setData({ loading: false }))
  },
  openRegister() { wx.navigateTo({ url: '/pages/auth/register/register' }) }
})
