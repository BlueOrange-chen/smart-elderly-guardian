// 用户、会话与健康数据服务。
// 文件名继续沿用旧名称，避免现有页面的 require 路径失效；实现已切换到后端接口。
const config = require('../config')

const TOKEN_KEY = 'token'
const SESSION_KEY = 'currentUser'
const LEGACY_SESSION_KEY = 'guardian_mock_session_v1'
const SESSION_SERVER_KEY = 'guardian_session_server_v1'
const SELECTED_ELDER_KEY = 'guardian_selected_elder_id_v1'
const LOCAL_DATA_PREFIX = 'guardian_local_data_v2_'

function normalizeRole(role) {
  const value = String(role || '').toUpperCase()
  if (value === 'CAREGIVER' || value === 'FAMILY') return 'family'
  if (value === 'ELDERLY' || value === 'ELDER') return 'elderly'
  return String(role || '').toLowerCase()
}

function unwrapResponse(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  if (value.data !== undefined && Object.keys(value).every(key => ['data', 'message', 'code', 'success', 'status', 'error'].includes(key))) {
    return value.data
  }
  return value
}

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || ''
}

function getLocalProfileKey(user) {
  const account = user.userId ?? user.username
  const server = config.getServiceBaseUrl('data')
  return !server || account === undefined || account === ''
    ? ''
    : 'guardian_local_profile_v1_' + JSON.stringify([server, account])
}

function getLocalProfile(user) {
  const key = getLocalProfileKey(user)
  return (key && wx.getStorageSync(key)) || {}
}

function getCurrentUser() {
  const user = wx.getStorageSync(SESSION_KEY) || null
  if (user && !getToken()) {
    wx.removeStorageSync(SESSION_KEY)
    return null
  }
  return user && { ...user, profile: { ...(user.profile || {}), ...getLocalProfile(user) } }
}

function normalizeSession(raw, previous) {
  const value = unwrapResponse(raw)
  const unwrapped = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const source = unwrapped.user && typeof unwrapped.user === 'object'
    ? { ...unwrapped.user, ...unwrapped, user: undefined }
    : unwrapped
  const oldUser = previous || {}
  const backendRole = source.role || oldUser.backendRole || oldUser.role
  const userId = source.userId !== undefined ? source.userId : (source.id !== undefined ? source.id : oldUser.userId)

  return {
    ...oldUser,
    ...source,
    id: userId,
    userId,
    role: normalizeRole(backendRole),
    backendRole: String(backendRole || '').toUpperCase(),
    profile: { ...(oldUser.profile || {}), ...(source.profile || {}) },
    elder: source.elder !== undefined ? source.elder : (oldUser.elder || null),
    elders: Array.isArray(source.elders) ? source.elders : (oldUser.elders || [])
  }
}

function sessionToken(source) {
  return source && (source.token || (source.user && source.user.token))
}

function saveSession(raw, previous) {
  const value = unwrapResponse(raw)
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const token = sessionToken(source) || getToken()
  const user = normalizeSession(source, previous)
  if (token) user.token = token
  if (token) wx.setStorageSync(TOKEN_KEY, token)
  wx.setStorageSync(SESSION_KEY, user)
  return getCurrentUser()
}

function errorMessage(response) {
  const body = response && response.data
  if (typeof body === 'string' && body.trim()) return body
  if (body && typeof body === 'object') {
    return body.message || body.error || body.msg || `请求失败（${response.statusCode}）`
  }
  return `请求失败（${response && response.statusCode ? response.statusCode : '网络异常'}）`
}

function request(options) {
  const baseUrl = config.getServiceBaseUrl(options.service || 'data')
  const savedToken = getToken()
  const token = options.sessionToken || (options.auth ? savedToken : '')
  if (options.auth && !token) return Promise.reject(new Error('登录状态已失效，请重新登录'))
  if (!baseUrl) {
    return Promise.reject(new Error(config.isDevelopmentBuild()
      ? '请在 config.js 中配置联调服务器地址'
      : '请配置业务接口的 HTTPS 域名'))
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url: baseUrl + options.path,
      method: options.method || 'GET',
      data: options.data,
      timeout: options.timeout || 12000,
      header: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      success(response) {
        if ((options.auth || options.sessionToken) && getToken() !== savedToken) {
          reject(new Error('登录状态已变更，请重新操作'))
          return
        }
        const contentType = Object.keys(response.header || {})
          .find(name => name.toLowerCase() === 'content-type')
        if ((contentType && /text\/html/i.test(response.header[contentType])) ||
            (typeof response.data === 'string' && /^\s*</.test(response.data))) {
          reject(new Error('接口返回网页，请检查后端地址'))
          return
        }
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(unwrapResponse(response.data))
          return
        }
        if (response.statusCode === 503 && options.unavailableMessage) {
          return reject(new Error(options.unavailableMessage))
        }
        if (response.statusCode === 401 && options.auth) logout()
        reject(new Error(errorMessage(response)))
      },
      fail(error) {
        const detail = (error && error.errMsg) || ''
        if (/domain|https|ssl|tls|合法域名/i.test(detail)) {
          return reject(new Error('请检查小程序的域名与 HTTPS 配置'))
        }
        reject(new Error(/timeout/i.test(detail) ? '服务器响应超时，请重试' : '无法连接服务器，请检查网络'))
      }
    })
  })
}

function initialize() {
  const server = config.getServiceBaseUrl('data')
  if (!server || wx.getStorageSync(SESSION_SERVER_KEY) !== server || !getToken()) logout()
  wx.removeStorageSync(LEGACY_SESSION_KEY)
  if (server) wx.setStorageSync(SESSION_SERVER_KEY, server)
}

function confirmSession(result, defaults) {
  const token = sessionToken(result)
  if (!token) return Promise.reject(new Error('登录响应中缺少 token'))
  const loginUser = normalizeSession(result, defaults)
  return request({ path: '/api/auth/me', sessionToken: token }).then(account => {
    if (!account || typeof account !== 'object' || Array.isArray(account)) {
      throw new Error('服务器未返回账号资料')
    }
    const user = normalizeSession(account, loginUser)
    if (user.role !== 'elderly' && user.role !== 'family') throw new Error('服务器未返回有效账号角色')
    return saveSession({ ...user, token })
  })
}

function register(payload) {
  return request({ path: '/api/auth/register', method: 'POST', data: payload }).then(result => {
    if (sessionToken(result)) {
      return confirmSession(result, { username: payload.username, role: payload.role, profile: payload.profile })
    }
    return login(payload.username, payload.password).then(user => {
      if (user.profile && Object.keys(user.profile).length) return user
      return updateProfile(payload.profile)
    })
  })
}

function login(username, password) {
  const account = String(username || '').trim()
  return request({
    path: '/api/auth/login',
    method: 'POST',
    data: { username: account, password }
  }).then(result => confirmSession(result, { username: account }))
}

function logout() {
  wx.removeStorageSync(TOKEN_KEY)
  wx.removeStorageSync(SESSION_KEY)
  wx.removeStorageSync(SELECTED_ELDER_KEY)
}

// 当前后端文档未提供资料修改接口，因此资料编辑先作为当前设备的本地补充信息保存。
const EDITABLE_PROFILE_FIELDS = ['name', 'gender', 'age', 'phone', 'emergencyContactName',
  'emergencyContact', 'address', 'medicalHistory']

function updateProfile(profile) {
  const current = getCurrentUser()
  if (!current) throw new Error('登录状态已失效，请重新登录')
  const key = getLocalProfileKey(current)
  if (!key) throw new Error('当前账号缺少标识，无法保存资料')
  const changes = { ...getLocalProfile(current) }
  for (const field of EDITABLE_PROFILE_FIELDS) {
    if (profile[field] !== undefined) changes[field] = profile[field]
  }
  wx.setStorageSync(key, changes)
  return getCurrentUser()
}

function elderIdOf(elder) {
  if (!elder || typeof elder !== 'object') return ''
  const value = elder.elderId !== undefined ? elder.elderId
    : (elder.id !== undefined ? elder.id : elder.userId)
  return value === undefined || value === null ? '' : String(value)
}

function normalizeElder(elder) {
  if (!elder) return null
  const profile = elder.profile || {}
  return {
    ...elder,
    ...profile,
    id: elderIdOf(elder),
    elderId: elderIdOf(elder),
    username: elder.username || elder.elderUsername || profile.username || '',
    name: profile.name || elder.name || elder.elderName || elder.username || '老人',
    initial: String(profile.name || elder.name || elder.elderName || elder.username || '老').slice(0, 1),
    age: profile.age !== undefined ? profile.age : elder.age,
    gender: profile.gender || elder.gender || '',
    phone: profile.phone ?? elder.phone ?? '',
    emergencyContact: profile.emergencyContact ?? elder.emergencyContact ?? '',
    address: profile.address ?? elder.address ?? '',
    medicalHistory: profile.medicalHistory ?? elder.medicalHistory ?? '',
    deviceId: profile.deviceId || elder.deviceId || '',
    relationship: elder.relationship || profile.relationship || ''
  }
}

function getLinkedElders() {
  const user = getCurrentUser()
  return user && Array.isArray(user.elders) ? user.elders.map(normalizeElder).filter(Boolean) : []
}

function getSelectedElder() {
  const user = getCurrentUser()
  if (!user) return null
  if (user.role === 'elderly') {
    const ownElder = user.elder
      ? { ...user.elder, profile: { ...(user.elder.profile || {}), ...(user.profile || {}) } }
      : { id: user.elderId !== undefined ? user.elderId : user.userId, username: user.username, profile: user.profile || {} }
    return normalizeElder(ownElder)
  }

  const elders = getLinkedElders()
  const selectedId = String(wx.getStorageSync(SELECTED_ELDER_KEY) || '')
  return elders.find(item => elderIdOf(item) === selectedId) || elders[0] || null
}

function selectElder(elderId) {
  const selected = getLinkedElders().find(item => elderIdOf(item) === String(elderId))
  if (!selected) throw new Error('没有找到该老人账号')
  wx.setStorageSync(SELECTED_ELDER_KEY, elderIdOf(selected))
  return selected
}

function getActiveElderId() {
  const elder = getSelectedElder()
  return elder ? elderIdOf(elder) : ''
}

function getActiveElderProfile() {
  return getSelectedElder()
}

function getActiveElderContext() {
  const elder = getActiveElderProfile()
  return { token: getToken(), elderId: elderIdOf(elder), deviceId: String((elder && elder.deviceId) || '') }
}

function sameElderContext(first, second) {
  return Boolean(first && second && first.token === second.token &&
    first.elderId === second.elderId && first.deviceId === second.deviceId)
}

function linkElder(elderUsername, relationship) {
  return request({
    path: '/api/auth/elders/link',
    method: 'POST',
    auth: true,
    data: {
      elderUsername: String(elderUsername || '').trim(),
      relationship: String(relationship || '').trim()
    }
  }).then(result => {
    const current = getCurrentUser()
    const updated = saveSession(Array.isArray(result) ? { elders: result } : (result || {}), current)
    const elders = Array.isArray(result) ? result : updated.elders
    if (Array.isArray(elders) && elders.length) {
      const linked = elders.find(item => item.username === String(elderUsername || '').trim()) || elders[elders.length - 1]
      wx.setStorageSync(SELECTED_ELDER_KEY, elderIdOf(linked))
    }
    return updated
  })
}

function bindDevice(deviceId) {
  const normalized = String(deviceId || '').trim()
  return request({
    path: '/api/auth/device',
    method: 'PUT',
    auth: true,
    data: { deviceId: normalized }
  }).then(result => {
    const current = getCurrentUser()
    const response = result || {}
    return saveSession({ ...response, profile: { ...(response.profile || {}), deviceId: normalized } }, current)
  })
}

function appendQuery(path, params) {
  const entries = Object.keys(params || {})
    .filter(key => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
  return entries.length ? `${path}?${entries.join('&')}` : path
}

function extractList(result) {
  if (Array.isArray(result)) return result
  if (!result || typeof result !== 'object') return []
  if (Array.isArray(result.content)) return result.content
  if (Array.isArray(result.records)) return result.records
  if (Array.isArray(result.results)) return result.results
  if (Array.isArray(result.list)) return result.list
  if (Array.isArray(result.data)) return result.data
  return []
}

function valueOf(record, keys, fallback) {
  for (let index = 0; index < keys.length; index += 1) {
    const value = record[keys[index]]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return fallback
}

function normalizeSensorData(record) {
  const item = record || {}
  const rawHeartRate = valueOf(item, ['heartRate', 'heart_Rate', 'heart_rate', 'pulse'], null)
  const rawBloodOxygen = valueOf(item, ['bloodOxygen', 'blood_Oxygen', 'blood_oxygen', 'spo2', 'SpO2'], null)
  const heartRateValid = Number.isFinite(Number(rawHeartRate)) && Number(rawHeartRate) > 0
  const oxygen = Number(rawBloodOxygen)
  const bloodOxygenValid = Number.isFinite(oxygen) && oxygen > 0 && oxygen <= 100
  const heartRate = heartRateValid ? rawHeartRate : '暂无有效读数'
  const bloodOxygen = bloodOxygenValid ? rawBloodOxygen : '暂无有效读数'
  const timestamp = valueOf(item, ['recordedAt', 'timestamp', 'createdAt', 'createTime', 'time'], '')
  return {
    ...item,
    heartRate,
    heart_Rate: heartRate,
    heartRateValid,
    bloodOxygen,
    blood_Oxygen: bloodOxygen,
    bloodOxygenValid,
    temperature: valueOf(item, ['temperature', 'temp'], '--'),
    humidity: valueOf(item, ['humidity'], '--'),
    timestamp,
    measuredAt: parseTimestamp(timestamp)
  }
}

function parseTimestamp(value) {
  if (typeof value === 'number' || (typeof value === 'string' && /^\d{10,13}$/.test(value))) {
    const number = Number(value)
    const milliseconds = number < 1e12 ? number * 1000 : number
    return Number.isFinite(new Date(milliseconds).getTime()) && milliseconds > 0 ? milliseconds : null
  }
  if (typeof value !== 'string' || !value.trim()) return null
  const direct = Date.parse(value)
  if (Number.isFinite(direct)) return direct
  const localTime = Date.parse(value.replace(/-/g, '/').replace('T', ' '))
  return Number.isFinite(localTime) ? localTime : null
}

function getSensorData(elderId, limit) {
  if (!elderId) return Promise.reject(new Error('请先关联或选择老人账号'))
  const path = appendQuery(`/api/elders/${encodeURIComponent(elderId)}/sensor-data`, { limit: limit || 100 })
  return request({ path, auth: true }).then(result => extractList(result).filter(item => item && typeof item === 'object').map(normalizeSensorData))
}

function getLatestSensorData(elderId, deviceId) {
  return getSensorData(elderId, 10).then(records => {
    const eligible = records.filter(record => !deviceId || !record.deviceId || String(record.deviceId) === deviceId)
    eligible.sort((a, b) => (b.measuredAt || 0) - (a.measuredAt || 0))
    return eligible[0] || null
  })
}

function getAbnormalData(elderId, params) {
  if (!elderId) return Promise.reject(new Error('请先关联或选择老人账号'))
  const path = appendQuery(`/api/elders/${encodeURIComponent(elderId)}/abnormal-data`, params || { limit: 5 })
  return request({ path, auth: true }).then(extractList)
}

function chat(message) {
  return request({
    service: 'health',
    path: '/api/ai-chat',
    method: 'POST',
    data: { message },
    timeout: 45000,
    unavailableMessage: 'AI 服务暂未就绪，请稍后再试'
  }).then(result => {
    if (result && result.status === 'success' && typeof result.reply === 'string' && result.reply.trim()) {
      return result.reply
    }
    const message = result && result.message
    throw new Error(typeof message === 'string' && message.trim() ? message : 'AI 服务暂时不可用')
  })
}

function localDataKey() {
  const user = getCurrentUser()
  if (!user) return ''
  const owner = getActiveElderId() || user.userId || user.username
  return LOCAL_DATA_PREFIX + JSON.stringify([config.getServiceBaseUrl('data'), user.userId ?? user.username, owner])
}

function setUserData(key, value) {
  const storageKey = localDataKey()
  if (!storageKey) return
  const data = wx.getStorageSync(storageKey) || {}
  wx.setStorageSync(storageKey, { ...data, [key]: value })
}

function getUserData(key, fallback) {
  const storageKey = localDataKey()
  if (!storageKey) return fallback
  const data = wx.getStorageSync(storageKey) || {}
  return data[key] !== undefined ? data[key] : fallback
}

function routeForRole(role) {
  return normalizeRole(role) === 'elderly' ? '/pages/elderly/elderly' : '/pages/index/index'
}

function enterUserHome(user) {
  if (user && normalizeRole(user.role) === 'family') wx.switchTab({ url: '/pages/index/index' })
  else wx.reLaunch({ url: '/pages/elderly/elderly' })
}

module.exports = {
  initialize,
  register,
  login,
  logout,
  getToken,
  getCurrentUser,
  updateProfile,
  getLinkedElders,
  getSelectedElder,
  getActiveElderId,
  getActiveElderContext,
  sameElderContext,
  getActiveElderProfile,
  selectElder,
  linkElder,
  bindDevice,
  getSensorData,
  getLatestSensorData,
  getAbnormalData,
  chat,
  parseTimestamp,
  normalizeSensorData,
  extractList,
  setUserData,
  getUserData,
  routeForRole,
  enterUserHome
}
