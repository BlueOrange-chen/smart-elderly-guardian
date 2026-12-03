// 小程序主要功能的首次使用引导。
const userService = require('../../services/mock-user-service')
const healthService = require('./health-data-service')

const SLIDES = [
  { icon: '数', theme: 'blue', title: '查看健康数据', desc: '首页会显示心率、血氧、室内温度和湿度。点击刷新，可以获取最新数据并保存一条本地健康记录。', tip: '健康数据出现明显异常或身体不适时，请及时联系家人或医生。' },
  { icon: '看', theme: 'purple', title: '查看摄像头', desc: '进入摄像头页面后，可以查看老人家中的实时画面。画面中断时，点击“重新连接”即可再次尝试。', tip: '离开摄像头页面后，画面连接会自动停止。' },
  { icon: '转', theme: 'cyan', title: '控制摄像头方向', desc: '摄像头只支持水平转动。点击向左、向右或回中按钮，每次转动10度，左右最大各40度。', tip: '请勿用手强行转动摄像头，以免损坏舵机。' },
  { icon: '护', theme: 'green', title: '趋势、计划和报告', desc: '健康趋势可查看7天或30天变化；每日计划可以记录用药和测量；健康报告可以生成图片保存或分享。', tip: '这些测试版数据保存在当前设备，清理小程序数据后会被删除。' }
]

Page({
  data: {
    role: 'family',
    slides: SLIDES,
    current: 0
  },

  onLoad() {
    const user = userService.getCurrentUser()
    if (!user) return wx.reLaunch({ url: '/pages/auth/login/login' })
    this.setData({ role: user.role })
    healthService.markGuideSeen()
  },

  onSlideChange(e) {
    this.setData({ current: e.detail.current })
  },

  previous() {
    if (this.data.current > 0) this.setData({ current: this.data.current - 1 })
  },

  next() {
    if (this.data.current < SLIDES.length - 1) this.setData({ current: this.data.current + 1 })
    else this.finish()
  },

  finish() {
    const pages = getCurrentPages()
    if (pages.length > 1) wx.navigateBack()
    else userService.enterUserHome(userService.getCurrentUser())
  }
})
