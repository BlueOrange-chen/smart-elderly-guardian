const userService = require('../../services/mock-user-service')
Page({
  data: { messages: [], userInput: '', sending: false, suggestions: ['什么是正常的心率范围？', '血氧偏低时应该怎么办？', '如何改善夜间睡眠质量？'] },
  onLoad() { if (!userService.getCurrentUser()) wx.reLaunch({ url: '/pages/auth/login/login' }) },
  onInput(e) { this.setData({ userInput: e.detail.value }) },
  useSuggestion(e) { this.setData({ userInput: e.currentTarget.dataset.text }, () => this.sendMessage()) },
  sendMessage() {
    const content = this.data.userInput.trim()
    if (!content || this.data.sending) return
    this.setData({ messages: this.data.messages.concat({ type: 'user', content }), userInput: '', sending: true })
    userService.chat(content)
      .then(reply => this.setData({ messages: this.data.messages.concat({ type: 'assistant', content: reply }) }))
      .catch(error => this.setData({ messages: this.data.messages.concat({ type: 'assistant', content: error.message }) }))
      .finally(() => this.setData({ sending: false }))
  }
})
