import { Event as ShimEvent, EventTarget as ShimEventTarget } from 'event-target-shim'
import { install } from 'react-native-quick-crypto'

install()

// @solana/kit RPC subscriptions (live circle updates) use EventTarget + CustomEvent. Hermes may not ship them,
// so define only what is missing; event-target-shim v6 supports the `signal` option kit uses to unsubscribe.
if (typeof globalThis.Event === 'undefined') globalThis.Event = ShimEvent
if (typeof globalThis.EventTarget === 'undefined') globalThis.EventTarget = ShimEventTarget
if (typeof globalThis.CustomEvent === 'undefined') {
  globalThis.CustomEvent = class CustomEvent extends globalThis.Event {
    constructor(type, init = {}) {
      super(type, init)
      this.detail = init.detail ?? null
    }
  }
}
