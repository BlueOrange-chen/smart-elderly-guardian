const userService = require('./services/mock-user-service')

App({
  onLaunch() {
    userService.initialize()
  }
})
