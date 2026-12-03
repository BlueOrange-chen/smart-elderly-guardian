const userService = require('../../services/mock-user-service')

Page({
  data: {
    messages: [],
    userInput: '',
    sending: false,
    suggestions: ['我的心率正常吗？', '血氧低了怎么办？', '怎样睡得更好？']
  },

  onLoad() {
    if (!userService.getCurrentUser()) return wx.reLaunch({ url: '/pages/auth/login/login' })
  },

  onInput(e) {
    this.setData({ userInput: e.detail.value })
  },

  useSuggestion(e) {
    this.setData({ userInput: e.currentTarget.dataset.text }, () => this.sendMessage())
  },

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
