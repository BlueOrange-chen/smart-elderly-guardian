// 根据本地健康记录生成可保存的健康报告。
const userService = require('../../services/mock-user-service')
const healthService = require('./health-data-service')

function pad(value) {
  return String(value).padStart(2, '0')
}

function formatDate(date) {
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
}

function drawRoundedRect(context, x, y, width, height, radius, color) {
  context.beginPath()
  context.moveTo(x + radius, y)
  context.lineTo(x + width - radius, y)
  context.arcTo(x + width, y, x + width, y + radius, radius)
  context.lineTo(x + width, y + height - radius)
  context.arcTo(x + width, y + height, x + width - radius, y + height, radius)
  context.lineTo(x + radius, y + height)
  context.arcTo(x, y + height, x, y + height - radius, radius)
  context.lineTo(x, y + radius)
  context.arcTo(x, y, x + radius, y, radius)
  context.closePath()
  context.setFillStyle(color)
  context.fill()
}

Page({
  data: {
    role: 'family',
    period: 7,
    personName: '老人',
    personInfo: '',
    report: {},
    reportImage: '',
    generating: false
  },

  onLoad() {
    const user = userService.getCurrentUser()
    if (!user) return wx.reLaunch({ url: '/pages/auth/login/login' })
    const profile = userService.getActiveElderProfile() || user.profile || {}
    const personName = profile.name || '老人'
    const gender = profile.gender
    const age = profile.age
    this.profile = profile
    this.setData({ role: user.role, personName, personInfo: [gender, age ? `${age}岁` : ''].filter(Boolean).join(' · ') })
  },

  onReady() {
    this.canvasReady = true
    this.loadReport()
  },

  changePeriod(e) {
    if (this.data.generating) return wx.showToast({ title: '报告正在生成，请稍候', icon: 'none' })
    const period = Number(e.currentTarget.dataset.period)
    if (period === this.data.period) return
    this.setData({ period, reportImage: '' }, () => this.loadReport())
  },

  loadReport() {
    const report = healthService.getHealthReportSummary(this.data.period)
    const end = new Date()
    const start = new Date()
    start.setDate(start.getDate() - this.data.period + 1)
    report.rangeText = `${formatDate(start)}—${formatDate(end)}`
    report.generatedAt = formatDate(end)
    this.setData({ report }, () => {
      if (this.canvasReady) this.generateReportImage()
    })
  },

  generateReportImage(callback) {
    if (this.data.generating) return
    this.setData({ generating: true })
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const width = info.windowWidth * 694 / 750
    const height = info.windowWidth * 1500 / 750
    this.canvasSize = { width, height }
    const context = wx.createCanvasContext('reportCanvas', this)
    const report = this.data.report
    const latest = report.latest || {}
    const scale = width / 347
    const px = value => value * scale

    context.setFillStyle('#edf5ff')
    context.fillRect(0, 0, width, height)
    context.setFillStyle('#247cff')
    context.fillRect(0, 0, width, px(94))
    context.setFillStyle('#ffffff')
    context.setFontSize(px(22))
    context.fillText('安心守护 · 健康报告', px(22), px(38))
    context.setFontSize(px(12))
    context.fillText(`${this.data.period}天健康情况概览`, px(22), px(64))
    context.setTextAlign('right')
    context.fillText(report.generatedAt || '', width - px(22), px(38))
    context.setTextAlign('left')

    drawRoundedRect(context, px(18), px(110), width - px(36), px(70), px(14), '#ffffff')
    context.setFillStyle('#25344a')
    context.setFontSize(px(20))
    context.fillText(this.data.personName, px(34), px(140))
    context.setFillStyle('#7c899b')
    context.setFontSize(px(11))
    context.fillText(this.data.personInfo || '个人健康资料', px(34), px(160))
    context.setTextAlign('right')
    context.fillText(report.rangeText || '', width - px(34), px(151))
    context.setTextAlign('left')

    context.setFillStyle('#5e6e83')
    context.setFontSize(px(13))
    context.fillText('最近一次数据', px(22), px(209))
    drawRoundedRect(context, px(18), px(220), px(150), px(94), px(14), '#ffffff')
    drawRoundedRect(context, px(179), px(220), px(150), px(94), px(14), '#ffffff')
    context.setFillStyle('#ff6572')
    context.setFontSize(px(12))
    context.fillText('心率', px(34), px(246))
    context.setFillStyle('#25344a')
    context.setFontSize(px(29))
    context.fillText(String(latest.heartRate || '--'), px(34), px(285))
    context.setFillStyle('#8693a5')
    context.setFontSize(px(11))
    context.fillText('次/分钟', px(105), px(284))
    context.setFillStyle('#25a8b8')
    context.setFontSize(px(12))
    context.fillText('血氧', px(195), px(246))
    context.setFillStyle('#25344a')
    context.setFontSize(px(29))
    context.fillText(String(latest.bloodOxygen || '--'), px(195), px(285))
    context.setFillStyle('#8693a5')
    context.setFontSize(px(11))
    context.fillText('%', px(265), px(284))

    context.setFillStyle('#5e6e83')
    context.setFontSize(px(13))
    context.fillText('本期统计', px(22), px(346))
    const statItems = [
      { label: '本地记录', value: `${report.recordCount || 0} 次`, color: '#5d7de8' },
      { label: '平均心率', value: report.averageHeartRate ? `${report.averageHeartRate} bpm` : '--', color: '#ff6572' },
      { label: '平均血氧', value: report.averageBloodOxygen ? `${report.averageBloodOxygen}%` : '--', color: '#25a8b8' },
      { label: '异常次数', value: `${report.abnormalCount || 0} 次`, color: report.abnormalCount ? '#ee665c' : '#25a67a' }
    ]
    statItems.forEach((item, index) => {
      const y = px(360 + index * 48)
      drawRoundedRect(context, px(18), y, width - px(36), px(40), px(10), '#ffffff')
      context.setFillStyle('#68788e')
      context.setFontSize(px(12))
      context.fillText(item.label, px(34), y + px(25))
      context.setFillStyle(item.color)
      context.setFontSize(px(14))
      context.setTextAlign('right')
      context.fillText(item.value, width - px(34), y + px(26))
      context.setTextAlign('left')
    })

    drawRoundedRect(context, px(18), px(568), width - px(36), px(78), px(13), report.abnormalCount ? '#fff1ef' : '#eaf8f3')
    context.setFillStyle(report.abnormalCount ? '#db5c51' : '#1d936f')
    context.setFontSize(px(15))
    context.fillText(report.abnormalCount ? '本期存在需要关注的数据' : '本期记录未发现明显异常', px(34), px(598))
    context.setFillStyle('#6f7d90')
    context.setFontSize(px(10))
    context.fillText(report.abnormalCount ? '建议结合身体感受再次测量，必要时及时就医。' : '请继续保持规律测量和健康生活。', px(34), px(623))

    context.setFillStyle('#8794a5')
    context.setFontSize(px(10))
    context.fillText('说明：本报告根据当前设备内保存的数据生成，仅供健康参考，不能替代医疗诊断。', px(22), px(684))
    context.fillText('数据来源：安心守护小程序本地健康记录', px(22), px(710))
    context.setFillStyle('#247cff')
    context.setFontSize(px(12))
    context.fillText('安心守护，让关心一直都在', px(22), px(748))

    context.draw(false, () => {
      wx.canvasToTempFilePath({
        canvasId: 'reportCanvas',
        x: 0,
        y: 0,
        width,
        height,
        destWidth: Math.round(width * 3),
        destHeight: Math.round(height * 3),
        fileType: 'png',
        quality: 1,
        success: (res) => {
          this.setData({ reportImage: res.tempFilePath, generating: false })
          if (callback) callback(res.tempFilePath)
        },
        fail: (error) => {
          console.error('生成健康报告失败', error)
          this.setData({ generating: false })
          wx.showToast({ title: '报告图片生成失败', icon: 'none' })
        }
      }, this)
    })
  },

  withReportImage(action) {
    if (this.data.reportImage) return action(this.data.reportImage)
    this.generateReportImage(action)
  },

  saveReport() {
    this.withReportImage((path) => {
      wx.saveImageToPhotosAlbum({
        filePath: path,
        success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
        fail: (error) => {
          if (String(error.errMsg || '').includes('auth deny')) {
            wx.showModal({ title: '需要相册权限', content: '请在设置中允许保存图片到相册。', confirmText: '去设置', success: res => { if (res.confirm) wx.openSetting() } })
          } else wx.showToast({ title: '保存失败，请重试', icon: 'none' })
        }
      })
    })
  },

  shareReport() {
    this.withReportImage((path) => {
      if (wx.showShareImageMenu) wx.showShareImageMenu({ path, fail: () => wx.previewImage({ urls: [path] }) })
      else wx.previewImage({ urls: [path] })
    })
  }
})
