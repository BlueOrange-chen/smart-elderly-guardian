// 最近 7 天或 30 天的本地健康趋势。
const userService = require('../../services/mock-user-service')
const healthService = require('./health-data-service')

Page({
  data: {
    role: 'family',
    period: 7,
    series: [],
    snapshotCount: 0,
    latest: null,
    hasData: false
  },

  onLoad() {
    const user = userService.getCurrentUser()
    if (!user) return wx.reLaunch({ url: '/pages/auth/login/login' })
    this.setData({ role: user.role })
  },

  onReady() {
    this.canvasReady = true
    this.loadTrend()
  },

  onShow() {
    if (this.canvasReady) this.loadTrend()
  },

  changePeriod(e) {
    const period = Number(e.currentTarget.dataset.period)
    if (period === this.data.period) return
    this.setData({ period }, () => this.loadTrend())
  },

  loadTrend() {
    const series = healthService.getDailyHealthTrend(this.data.period)
    const snapshotCount = series.reduce((sum, item) => sum + item.count, 0)
    const latest = series.length ? series[series.length - 1] : null
    this.setData({ series, snapshotCount, latest, hasData: series.length > 0 }, () => {
      if (series.length) this.drawChart(series)
    })
  },

  drawChart(series) {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const width = info.windowWidth * 694 / 750
    const height = info.windowWidth * 520 / 750
    const context = wx.createCanvasContext('trendCanvas', this)
    context.setFillStyle('#ffffff')
    context.fillRect(0, 0, width, height)
    this.drawPanel(context, series, {
      top: 22,
      height: height * .36,
      width,
      title: '心率（次/分钟）',
      key: 'heartRate',
      min: 40,
      max: 140,
      color: '#ff6572'
    })
    this.drawPanel(context, series, {
      top: height * .52,
      height: height * .32,
      width,
      title: '血氧（%）',
      key: 'bloodOxygen',
      min: 80,
      max: 100,
      color: '#25a8b8',
      showDates: true
    })
    context.draw()
  },

  drawPanel(context, series, options) {
    const left = 40
    const right = 15
    const top = options.top + 26
    const bottom = options.top + options.height
    const plotWidth = options.width - left - right
    const plotHeight = bottom - top
    context.setFillStyle('#33445a')
    context.setFontSize(12)
    context.fillText(options.title, left, options.top + 12)
    context.setStrokeStyle('#e7edf5')
    context.setLineWidth(1)
    for (let row = 0; row <= 2; row += 1) {
      const y = top + plotHeight * row / 2
      context.beginPath()
      context.moveTo(left, y)
      context.lineTo(options.width - right, y)
      context.stroke()
      const value = Math.round(options.max - (options.max - options.min) * row / 2)
      context.setFillStyle('#93a0b2')
      context.setFontSize(9)
      context.fillText(String(value), 8, y + 3)
    }

    const points = series.map((item, index) => {
      const value = item[options.key]
      const x = series.length === 1 ? left + plotWidth / 2 : left + plotWidth * index / (series.length - 1)
      const normalized = value === null ? null : Math.max(0, Math.min(1, (value - options.min) / (options.max - options.min)))
      return { x, y: normalized === null ? null : bottom - normalized * plotHeight, value, label: item.label }
    })
    context.setStrokeStyle(options.color)
    context.setLineWidth(2.5)
    context.beginPath()
    let drawing = false
    points.forEach((point) => {
      if (point.y === null) { drawing = false; return }
      if (!drawing) { context.moveTo(point.x, point.y); drawing = true } else context.lineTo(point.x, point.y)
    })
    context.stroke()
    points.forEach((point, index) => {
      if (point.y === null) return
      context.setFillStyle(options.color)
      context.beginPath()
      context.arc(point.x, point.y, 3, 0, Math.PI * 2)
      context.fill()
      if (options.showDates) {
        const interval = Math.max(1, Math.ceil(points.length / 5))
        if (index % interval === 0 || index === points.length - 1) {
          context.setFillStyle('#7f8da0')
          context.setFontSize(9)
          context.fillText(point.label, Math.max(4, point.x - 12), bottom + 18)
        }
      }
    })
  }
})
