const config = require('../../config')
const cameraService = require('../../services/camera-service')
const userService = require('../../services/mock-user-service')

const { SERVO_MIN_ANGLE, SERVO_MAX_ANGLE } = cameraService
const SERVO_STEP = 10
const SERVO_READ_ATTEMPTS = 6
const VIDEO_RETRY_DELAYS = [2000, 4000, 8000, 15000]
const VIDEO_START_TIMEOUT = 25000
const VIDEO_STALL_TIMEOUT = 12000

function clampServoAngle(angle) {
  return Math.max(SERVO_MIN_ANGLE, Math.min(SERVO_MAX_ANGLE, angle))
}

function angleMarker(angle) {
  return {
    anglePercent: (clampServoAngle(angle) - SERVO_MIN_ANGLE) / (SERVO_MAX_ANGLE - SERVO_MIN_ANGLE) * 100,
    canTurnLeft: angle > SERVO_MIN_ANGLE,
    canTurnRight: angle < SERVO_MAX_ANGLE
  }
}

Page({
  data: {
    showAccessForm: false,
    development: false,
    cameraId: 'room-1',
    hasViewerAccess: false,
    hasControlAccess: false,
    videoUrl: '',
    playbackId: 0,
    snapshotUrl: '',
    streamState: '等待观看令牌',
    cameraStatus: '',
    checkingStream: false,
    wantsVideo: false,
    controlling: false,
    servoStatus: '等待控制令牌',
    servoMinAngle: SERVO_MIN_ANGLE,
    servoMaxAngle: SERVO_MAX_ANGLE,
    servoStep: SERVO_STEP,
    targetAngle: null,
    actualAngle: null,
    servoReason: '',
    ...angleMarker(0),
    elderlyMode: false
  },

  onLoad() {
    const user = userService.getCurrentUser()
    if (!user) return wx.reLaunch({ url: '/pages/auth/login/login' })
    const development = config.isDevelopmentBuild()
    this.signedIn = true
    this.setData({
      development,
      streamState: development ? '等待观看令牌' : '摄像头服务尚未接入',
      servoStatus: development ? '等待控制令牌' : '云台服务尚未接入',
      elderlyMode: user.role === 'elderly'
    })
    const access = config.getLocalCameraAccess()
    if (access) this.applyCameraAccess(access)
    if (typeof wx.onNetworkStatusChange === 'function' && typeof wx.offNetworkStatusChange === 'function') {
      this.networkHandler = ({ isConnected }) => this.handleNetworkChange(isConnected)
      wx.onNetworkStatusChange(this.networkHandler)
    }
  },

  onShow() {
    if (!this.signedIn) return
    this.pageVisible = true
    if (this.data.wantsVideo) this.reconnect()
    if (this.data.hasControlAccess) this.readServoStatus()
  },

  onHide() {
    this.pageVisible = false
    this.stopVideo()
    this.stopServoPolling()
    this.setData({ videoUrl: '', snapshotUrl: '', checkingStream: false })
  },

  onUnload() {
    this.pageVisible = false
    this.stopVideo()
    this.stopServoPolling()
    if (this.networkHandler) wx.offNetworkStatusChange(this.networkHandler)
    this.cameraAccess = null
  },

  handleNetworkChange(isConnected) {
    const wasOffline = this.offline
    this.offline = !isConnected
    if (!this.pageVisible) return
    if (!isConnected) {
      this.stopVideo()
      this.stopServoPolling()
      if (this.data.wantsVideo) this.setData({ videoUrl: '', streamState: '网络已断开，等待恢复' })
      return
    }
    if (wasOffline && this.data.wantsVideo) this.reconnect()
    if (wasOffline && this.data.hasControlAccess) this.readServoStatus()
  },

  openAccessForm() {
    if (!this.data.development) return wx.showToast({ title: '摄像头服务尚未接入', icon: 'none' })
    this.setData({ showAccessForm: true })
  },

  closeAccessForm() {
    this.setData({ showAccessForm: false })
  },

  saveAccess(e) {
    if (!this.data.development || this.data.controlling) return
    const cameraId = String(e.detail.value.cameraId || '').trim()
    const viewerToken = String(e.detail.value.viewerToken || '').trim()
    const controlToken = String(e.detail.value.controlToken || '').trim()
    if (!cameraId || (!viewerToken && !controlToken)) {
      return wx.showToast({ title: '请填写摄像头编号和至少一种令牌', icon: 'none' })
    }
    const access = { cameraId, viewerToken, controlToken }
    config.saveLocalCameraAccess(access)
    this.applyCameraAccess(access)
  },

  applyCameraAccess({ cameraId, viewerToken, controlToken }) {
    this.stopVideo()
    this.stopServoPolling()
    this.cameraAccess = { cameraId, viewerToken, controlToken }
    this.setData({
      cameraId,
      hasViewerAccess: Boolean(viewerToken),
      hasControlAccess: Boolean(controlToken),
      showAccessForm: false,
      videoUrl: '',
      snapshotUrl: '',
      cameraStatus: '',
      checkingStream: false,
      wantsVideo: false,
      streamState: viewerToken ? '可查看状态、快照或播放视频' : '等待观看令牌',
      servoStatus: controlToken ? '正在读取设备回报' : '等待控制令牌',
      targetAngle: null,
      actualAngle: null,
      servoReason: '',
      ...angleMarker(0)
    })
    if (controlToken) this.readServoStatus()
  },

  checkStreamStatus() {
    if (!this.data.hasViewerAccess) return this.openAccessForm()
    if (this.data.checkingStream) return
    const access = this.cameraAccess
    this.setData({ checkingStream: true, cameraStatus: '' })
    return cameraService.getStreamStatus(access)
      .then(result => {
        if (!this.pageVisible || this.cameraAccess !== access) return
        const status = result || {}
        const sequence = status.frameSequence ?? status.frameSeq ?? status.lastFrameSequence ?? status.lastFrameSeq ??
          status.latestFrameSeq ?? status.latestSequence ?? status.sequence ?? status.seq
        this.setData({ cameraStatus: sequence == null ? '摄像头状态接口已响应' : '帧序号 ' + sequence })
      })
      .catch(error => {
        if (this.pageVisible && this.cameraAccess === access) this.setData({ cameraStatus: error.message })
      })
      .finally(() => {
        if (this.pageVisible && this.cameraAccess === access) this.setData({ checkingStream: false })
      })
  },

  showSnapshot() {
    if (!this.data.hasViewerAccess) return this.openAccessForm()
    const access = this.cameraAccess
    this.stopVideo()
    this.setData({ videoUrl: '', snapshotUrl: '', wantsVideo: false, streamState: '正在读取快照' }, () => {
      if (this.pageVisible && this.cameraAccess === access && !this.data.wantsVideo) {
        this.setData({ snapshotUrl: cameraService.getSnapshotUrl(access) })
      }
    })
  },

  onSnapshotLoad() {
    if (this.data.snapshotUrl) this.setData({ streamState: '摄像头快照' })
  },

  onSnapshotError() {
    if (this.data.snapshotUrl) this.setData({ snapshotUrl: '', streamState: '快照读取失败，请检查观看令牌和设备状态' })
  },

  startStream(checkCamera = false) {
    if (!this.pageVisible || !this.data.wantsVideo || !this.data.hasViewerAccess) return
    this.stopVideo()
    if (this.offline) {
      this.setData({ videoUrl: '', snapshotUrl: '', streamState: '网络已断开，等待恢复' })
      return
    }
    const access = this.cameraAccess
    const attempt = { id: (this.playbackSequence || 0) + 1, lastTime: 0 }
    this.playbackSequence = attempt.id
    this.videoAttempt = attempt
    const mountVideo = () => {
      if (this.videoAttempt !== attempt) return
      this.setData({
        videoUrl: cameraService.getVideoUrl(access),
        playbackId: attempt.id,
        streamState: '正在连接 HLS 视频'
      }, () => {
        if (this.videoAttempt !== attempt) return
        this.watchForVideoStall(attempt, VIDEO_START_TIMEOUT)
        wx.createVideoContext('cameraVideo', this).play()
      })
    }
    this.setData({
      snapshotUrl: '',
      videoUrl: '',
      streamState: checkCamera ? '正在检查摄像头状态' : '正在连接 HLS 视频'
    }, () => {
      if (this.videoAttempt !== attempt) return
      if (!checkCamera) return mountVideo()
      cameraService.getStreamStatus(access)
        .then(status => {
          if (this.videoAttempt !== attempt) return
          if (status && status.online === false) {
            return this.scheduleVideoRetry(attempt, '摄像头暂未上传画面')
          }
          // 设备在线时让播放器请求 HLS，支持服务端按需启动转码。
          mountVideo()
        })
        .catch(error => {
          if (this.videoAttempt !== attempt) return
          if (error.statusCode === 401 || error.statusCode === 403) {
            this.stopVideo()
            this.setData({ wantsVideo: false, streamState: '观看令牌失效，请重新配置' })
            return
          }
          this.scheduleVideoRetry(attempt, error.message || '摄像头状态查询失败')
        })
    })
  },

  stopVideo() {
    this.videoAttempt = null
    clearTimeout(this.videoRetryTimer)
    clearTimeout(this.videoStallTimer)
    this.videoRetryTimer = null
    this.videoStallTimer = null
  },

  togglePlay() {
    if (!this.data.hasViewerAccess) return this.openAccessForm()
    if (!this.data.wantsVideo) return this.reconnect()
    this.stopVideo()
    this.setData({ videoUrl: '', wantsVideo: false, streamState: '画面已暂停' })
  },

  reconnect() {
    if (!this.pageVisible) return
    if (!this.data.hasViewerAccess) return this.openAccessForm()
    this.videoRetryIndex = 0
    this.setData({ wantsVideo: true })
    this.startStream()
  },

  watchForVideoStall(attempt, timeout) {
    clearTimeout(this.videoStallTimer)
    this.videoStallTimer = setTimeout(() => {
      const reason = attempt.lastTime > 0 ? '视频画面中断' : '视频连接超时'
      this.scheduleVideoRetry(attempt, reason)
    }, timeout)
  },

  getVideoAttempt(event) {
    const attempt = this.videoAttempt
    const playbackId = Number(event?.currentTarget?.dataset?.playbackId)
    return attempt && attempt.id === playbackId ? attempt : null
  },

  onVideoWaiting(event) {
    if (!this.getVideoAttempt(event)) return
    this.setData({ streamState: '视频缓冲中' })
  },

  onVideoTimeUpdate(event) {
    const attempt = this.getVideoAttempt(event)
    if (!attempt) return
    const currentTime = Number(event.detail?.currentTime)
    if (!Number.isFinite(currentTime) || currentTime <= 0 || currentTime === attempt.lastTime) return
    attempt.lastTime = currentTime
    this.videoRetryIndex = 0
    this.watchForVideoStall(attempt, VIDEO_STALL_TIMEOUT)
    if (this.data.streamState !== '实时画面') this.setData({ streamState: '实时画面' })
  },

  onVideoLoadedMetadata(event) {
    if (this.getVideoAttempt(event) && this.data.streamState !== '实时画面') {
      this.setData({ streamState: '视频已连接，正在加载画面' })
    }
  },

  onVideoEnded(event) { this.scheduleVideoRetry(this.getVideoAttempt(event), '视频流已结束') },
  onVideoError(event) { this.scheduleVideoRetry(this.getVideoAttempt(event), 'HLS 视频连接失败') },

  scheduleVideoRetry(attempt, reason) {
    if (!attempt || this.videoAttempt !== attempt || !this.data.wantsVideo) return
    this.stopVideo()
    const index = this.videoRetryIndex || 0
    const delay = VIDEO_RETRY_DELAYS[index]
    this.videoRetryIndex = Math.min(index + 1, VIDEO_RETRY_DELAYS.length - 1)
    this.setData({
      videoUrl: '',
      streamState: `${reason}，${delay / 1000} 秒后自动重连`
    })
    this.videoRetryTimer = setTimeout(() => this.startStream(true), delay)
  },

  stopServoPolling() {
    clearTimeout(this.servoTimer)
    this.servoPoll = null
  },

  readServoStatus(attempts = 1) {
    if (!this.pageVisible || !this.data.hasControlAccess || this.data.controlling) return
    this.stopServoPolling()
    const access = this.cameraAccess
    const poll = {}
    this.servoPoll = poll
    const isCurrent = () => this.pageVisible && this.servoPoll === poll
    const waitingStatus = () => this.data.targetAngle === null
      ? '等待设备回报'
      : '服务器已接收指令，暂无角度回报'
    const read = remaining => cameraService.getServoStatus(access)
      .then(report => {
        if (!isCurrent()) return
        const rawAngle = report && report.angle
        const angle = rawAngle == null || rawAngle === '' ? NaN : -Number(rawAngle)
        if (!Number.isFinite(angle)) {
          this.setData({ servoStatus: waitingStatus() })
          return
        }
        const target = this.data.targetAngle
        let servoStatus = '已读取设备回报'
        if (angle !== clampServoAngle(angle)) servoStatus = '设备回报的角度超出水平限位'
        else if (target !== null) {
          servoStatus = target === angle ? '最新回报与目标一致'
            : remaining > 1 ? '等待设备回报目标角度' : '最新回报与目标不同'
        }
        this.setData({
          actualAngle: angle === 0 ? 0 : angle,
          servoReason: typeof report.reason === 'string' ? report.reason : '',
          servoStatus,
          ...angleMarker(target ?? angle)
        })
      })
      .catch(error => {
        if (!isCurrent()) return
        this.setData({ servoStatus: error.statusCode === 404 ? waitingStatus() : error.message })
        if (error.statusCode === 401 || error.statusCode === 403) this.stopServoPolling()
      })
      .then(() => {
        if (isCurrent() && remaining > 1) this.servoTimer = setTimeout(() => read(remaining - 1), 1000)
      })
    return read(attempts)
  },

  refreshServoStatus() {
    if (!this.data.hasControlAccess) return this.openAccessForm()
    this.readServoStatus()
  },

  controlCamera(e) {
    if (!this.pageVisible || !this.data.hasControlAccess || this.data.controlling) return
    const direction = e.currentTarget.dataset.direction
    if (!['left', 'center', 'right'].includes(direction)) return
    // 回报缺失时，以中位作为设置绝对目标的起点，实际角度仍保持未知。
    const angle = this.data.targetAngle ?? this.data.actualAngle ?? 0
    if (direction === 'left' && angle <= SERVO_MIN_ANGLE) return
    if (direction === 'right' && angle >= SERVO_MAX_ANGLE) return
    const target = direction === 'center' ? 0
      : clampServoAngle(angle + (direction === 'left' ? -SERVO_STEP : SERVO_STEP))
    this.stopServoPolling()
    const access = this.cameraAccess
    this.setData({ controlling: true, servoStatus: '正在下发指令' })
    return cameraService.sendServoCommand(access, target === 0 ? 0 : -target)
      .then(() => {
        if (this.cameraAccess !== access) return
        this.setData({
          targetAngle: target,
          servoStatus: '服务器已接收指令，等待设备回报',
          controlling: false,
          ...angleMarker(target)
        })
        this.readServoStatus(SERVO_READ_ATTEMPTS)
      })
      .catch(error => {
        if (this.cameraAccess !== access) return
        this.setData({ servoStatus: error.message, controlling: false })
      })
  }
})
