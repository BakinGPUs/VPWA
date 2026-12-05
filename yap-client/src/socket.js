//websocket spojenie so serverom (nove spravy a zmeny kanalov naziv)
const BASE_URL = process.env.API_URL || 'http://localhost:3333'
const SOCKET_URL = BASE_URL.replace(/^http/, 'ws') + '/socket'

var ws = null
var handlers = {}
var reconnectTimer = null
var requestId = 0
var reconnecting = false
var myChannel = null

//co sa ma stat ked pride event zo servera
export function onEvent (event, handler) {
  handlers[event] = handler
}

export function connectSocket (token, userId) {
  disconnectSocket()
  var current = new WebSocket(SOCKET_URL + '?token=' + encodeURIComponent(token))
  ws = current

  current.onopen = () => {
    //prihlasime sa na svoj kanal users/:id
    myChannel = 'users/' + userId
    requestId++
    current.send(JSON.stringify({ type: 'subscribe', channel: myChannel, id: String(requestId) }))
    //po znovupripojeni si dotiahneme co sme zmeskali
    if (reconnecting) {
      reconnecting = false
      if (handlers.reconnect) handlers.reconnect()
    }
  }

  current.onmessage = (event) => {
    var message = JSON.parse(event.data)
    if (message.type === 'event' && handlers[message.event]) {
      handlers[message.event](message.data)
    }
  }

  current.onclose = () => {
    //ked spadne spojenie, skusime sa pripojit znova o 3s
    if (current !== ws) return
    reconnecting = true
    reconnectTimer = setTimeout(() => connectSocket(token, userId), 3000)
  }
}

//poslanie eventu na server cez nas kanal (napr. typing)
export function sendEvent (event, data) {
  if (!ws || ws.readyState !== WebSocket.OPEN || !myChannel) return
  requestId++
  ws.send(JSON.stringify({ type: 'message', channel: myChannel, event: event, data: data, id: String(requestId) }))
}

export function disconnectSocket () {
  clearTimeout(reconnectTimer)
  reconnecting = false
  if (ws) {
    var old = ws
    ws = null
    old.close()
  }
}
