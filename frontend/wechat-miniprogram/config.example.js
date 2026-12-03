const serverHost = ''
const cameraAccessStorageKey = 'guardian_dev_camera_access_v1'
const developmentUrls = {
  data: `http://${serverHost}:8080`,
  health: `http://${serverHost}:8000`,
  camera: `http://${serverHost}:8090`,
  voice: `http://${serverHost}:8010`
}

// 体验版和正式版使用各服务已登记的 HTTPS 域名。
const releaseUrls = {
  data: '',
  health: '',
  camera: '',
  voice: ''
}

function isDevelopmentBuild() {
  if (typeof wx.getAccountInfoSync !== 'function') return false
  const { miniProgram } = wx.getAccountInfoSync()
  return Boolean(miniProgram && miniProgram.envVersion === 'develop')
}

function getServiceBaseUrl(service) {
  if (isDevelopmentBuild()) return serverHost ? developmentUrls[service] || '' : ''
  const url = (releaseUrls[service] || '').trim().replace(/\/+$/, '')
  return /^https:\/\/[^/\s?#]+/i.test(url) ? url : ''
}

function getLocalCameraAccess() {
  if (!isDevelopmentBuild() || !serverHost) return null
  const saved = wx.getStorageSync(cameraAccessStorageKey)
  return saved && saved.server === developmentUrls.camera ? saved.access : null
}

function saveLocalCameraAccess(access) {
  if (isDevelopmentBuild() && serverHost) {
    wx.setStorageSync(cameraAccessStorageKey, { server: developmentUrls.camera, access })
  }
}

module.exports = { isDevelopmentBuild, getServiceBaseUrl, getLocalCameraAccess, saveLocalCameraAccess }
