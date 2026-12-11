// Purpose: Hook for managing a real-time socket connection.
import { useEffect, useMemo } from 'react'
import { io } from 'socket.io-client'
import { API_ORIGIN } from '../services/apiConfig.js'

export default function useSocket() {
  const token = localStorage.getItem('token')
  const socket = useMemo(() => io(API_ORIGIN, {
    autoConnect: false,
    auth: { token },
    transports: ['websocket', 'polling'],
  }), [token])

  useEffect(() => {
    if (token) socket.connect()
    return () => socket.disconnect()
  }, [socket, token])

  return socket
}
