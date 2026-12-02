/* eslint-disable */
/* tslint:disable */

/**
 * Mock Service Worker (2.7.3).
 * @see https://github.com/mswjs/msw
 * - Please do not modify this file.
 * - Please do not source this file directly.
 */

const INTEGRITY_CHECKSUM = '08544321685'
const IS_MOCK_DEV = false
const bypassHeaderName = 'x-msw-intention'

const activeClientIds = new Set()

self.addEventListener('install', function () {
  self.skipWaiting()
})

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('message', async function (event) {
  const clientId = event.source.id

  if (!clientId) {
    return
  }

  const client = await self.clients.get(clientId)

  if (!client) {
    return
  }

  const allClients = await self.clients.matchAll({
    type: 'window',
  })

  switch (event.data) {
    case 'KEEPALIVE_REQUEST': {
      sendToClient(client, {
        type: 'KEEPALIVE_RESPONSE',
      })
      break
    }

    case 'INTEGRITY_CHECK_REQUEST': {
      sendToClient(client, {
        type: 'INTEGRITY_CHECK_RESPONSE',
        payload: {
          checksum: INTEGRITY_CHECKSUM,
          packageVersion: '2.7.3',
        },
      })
      break
    }

    case 'MOCK_ACTIVATE': {
      activeClientIds.add(clientId)

      sendToClient(client, {
        type: 'MOCKING_ENABLED',
        payload: true,
      })
      break
    }

    case 'MOCK_DEACTIVATE': {
      activeClientIds.delete(clientId)
      break
    }

    case 'CLIENT_CLOSED': {
      activeClientIds.delete(clientId)

      const remainingClients = allClients.filter((c) => {
        return c.id !== clientId
      })

      if (remainingClients.length === 0) {
        self.registration.unregister()
      }
      break
    }
  }
})

self.addEventListener('fetch', function (event) {
  const { request } = event

  if (request.mode === 'navigate') {
    return
  }

  if (request.headers.get(bypassHeaderName) === 'bypass') {
    return
  }

  const url = new URL(request.url)

  // Bypass for non-http/https
  if (!url.protocol.startsWith('http')) {
    return
  }

  event.respondWith(
    handleRequest(event, request).catch((error) => {
      console.error(
        '[MSW] Failed to mock a "%s" request to "%s": %s',
        request.method,
        request.url,
        error
      )
      return fetch(request)
    })
  )
})

async function handleRequest(event, request) {
  const client = await resolveMainClient(event)
  const response = await getResponse(event, client, request)

  // Send request passthrough if no mock was returned
  if (!response) {
    return fetch(request)
  }

  return response
}

async function resolveMainClient(event) {
  const client = await self.clients.get(event.clientId)

  if (client) {
    return client
  }

  const allClients = await self.clients.matchAll({
    type: 'window',
  })

  return allClients[0]
}

async function getResponse(event, client, request) {
  const clonedRequest = request.clone()

  if (!client) {
    return fetch(request)
  }

  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()

    channel.port1.onmessage = (event) => {
      const { data } = event

      if (!data) {
        return resolve()
      }

      if (data.error) {
        return reject(data.error)
      }

      if (data.type === 'MOCK_NOT_FOUND') {
        return resolve()
      }

      if (data.type === 'MOCK_SUCCESS') {
        const response = deserializeResponse(data.payload)
        return resolve(response)
      }
    }

    client.postMessage(
      {
        type: 'REQUEST',
        payload: {
          id: String(Date.now() + Math.random()),
          url: request.url,
          method: request.method,
          headers: Object.fromEntries(request.headers.entries()),
          destination: request.destination,
          mode: request.mode,
          credentials: request.credentials,
          cache: request.cache,
          redirect: request.redirect,
          referrer: request.referrer,
          referrerPolicy: request.referrerPolicy,
          integrity: request.integrity,
          body: null,
        },
      },
      [channel.port2]
    )
  })
}

function deserializeResponse(payload) {
  return new Response(payload.body, {
    status: payload.status,
    statusText: payload.statusText,
    headers: payload.headers,
  })
}

function sendToClient(client, message) {
  client.postMessage(message)
}
