const config = require('../config')

const SERVO_MIN_ANGLE = -40
const SERVO_MAX_ANGLE = 40

function getCameraPath(access) {
  return '/api/cameras/' + encodeURIComponent(access.cameraId)
}

function getViewerUrl(access, path) {
  return config.getServiceBaseUrl('camera') + path + '?token=' + encodeURIComponent(access.viewerToken)
}

function getVideoUrl(access) {
  return getViewerUrl(access, '/api/live/' + encodeURIComponent(access.cameraId) + '.m3u8')
}

function getSnapshotUrl(access) {
  return getViewerUrl(access, getCameraPath(access) + '/snapshot.jpg')
}

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method: options.method || 'GET',
      data: options.data,
      timeout: 5000,
      header: options.header,
      success(response) {
        const statusCode = response.statusCode
        if (statusCode >= 200 && statusCode < 300) {
          const body = response.data
          if (typeof body === 'string' && /^\s*</.test(body)) return reject(new Error('摄像头接口返回了网页'))
          return resolve(body && body.data !== undefined ? body.data : body)
        }
        const message = statusCode === 401 || statusCode === 403 ? '摄像头令牌无效或已过期' : `摄像头请求失败（${statusCode}）`
        const error = new Error(message)
        error.statusCode = statusCode
        reject(error)
      },
      fail(error) {
        const detail = (error && error.errMsg) || ''
        reject(new Error(/domain|https|ssl|tls|合法域名/i.test(detail)
          ? '请检查小程序的域名与 HTTPS 配置'
          : '无法连接摄像头服务'))
      }
    })
  })
}

function getStreamStatus(access) {
  return request(getViewerUrl(access, getCameraPath(access) + '/status'))
}

function getServoStatus(access) {
  const url = config.getServiceBaseUrl('camera') + getCameraPath(access) + '/servo/status'
  return request(url, { header: { 'X-Stream-Token': access.controlToken } })
}

function sendServoCommand(access, targetAngle) {
  if (!Number.isFinite(targetAngle) || targetAngle < SERVO_MIN_ANGLE || targetAngle > SERVO_MAX_ANGLE) {
    return Promise.reject(new Error('目标角度超出水平限位'))
  }
  const url = config.getServiceBaseUrl('camera') + getCameraPath(access) + '/servo/command'
  return request(url, {
    method: 'POST',
    header: { 'Content-Type': 'application/json', 'X-Stream-Token': access.controlToken },
    data: { target_angle: targetAngle }
  })
}

module.exports = {
  SERVO_MIN_ANGLE,
  SERVO_MAX_ANGLE,
  getVideoUrl,
  getSnapshotUrl,
  getStreamStatus,
  getServoStatus,
  sendServoCommand
}
