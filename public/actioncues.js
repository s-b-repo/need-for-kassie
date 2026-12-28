// Pure contextual "What's Happening Nearby" action cue priority resolver.
// Legal & robot prompts (bust fine/bribe, speed trap, robot window, unpaid fines) ALWAYS take
// strict top priority so existing gameplay and tests (e.g. "[Z] Fine R400") stay 100% verbatim.
// When no legal prompt is active and the player is calm, surfaces at most ONE non-intrusive,
// clickable nearby interactive opportunity in #rw-offer (zero extra persistent HUD clutter).

const { abs, max, min } = Math
const finite = (x, fb = 0) => (Number.isFinite(x) ? x : fb)

export const CUE_PRIORITY = [
  'legal',
  'racer',
  'scene',
  'venue',
  'guard',
  'workshop',
  'fines',
  'strip',
  'spin',
  'phone',
]

export function resolveActionCue(ctx = {}) {
  // 1. Legal / robot prompts from offerLine() ALWAYS outrank everything verbatim.
  if (typeof ctx.legalText === 'string' && ctx.legalText.length > 0) {
    return {
      id: 'legal',
      key: '',
      action: '',
      text: ctx.legalText,
      clickable: false,
      tone: 'legal',
    }
  }

  // Suppress non-legal street cues when busy (panel, race, mission, bust, prompt card, wreck).
  if (ctx.busy) return null

  const speed = abs(finite(ctx.speed, 0))
  const heat = max(0, finite(ctx.heat, 0))

  // 2. Street Ladder / roaming racer alongside (hoot or flash brights to duel).
  if (ctx.racer && heat <= 0) {
    const name = ctx.racer.name ? ` · ${ctx.racer.name}` : ''
    return {
      id: 'racer',
      key: '2',
      action: 'hoot',
      text: `[2] Hoot or []] Flash to duel${name}`,
      clickable: true,
      tone: 'purple',
    }
  }

  // 3. Filmable pavement street moment nearby while slow.
  if (ctx.scene && speed < 6.5 && heat <= 0) {
    const title = ctx.scene.title ? ` “${ctx.scene.title}”` : ' street scene'
    return {
      id: 'scene',
      key: '3',
      action: 'film',
      text: `[3] Film${title}`,
      clickable: true,
      tone: 'gold',
    }
  }

  // 4. Open spaza, tavern, club, rank dance crew, kerb car wash / food stand, or bazaar shop.
  if (ctx.venue && speed < 3.2 && heat <= 0) {
    const verb = ctx.venue.verb || (ctx.venue.crew ? 'Tip' : 'Enter')
    const name = ctx.venue.name || 'venue'
    return {
      id: 'venue',
      key: '4',
      action: 'enter',
      text: `[4] ${verb} ${name}`,
      clickable: true,
      tone: 'mint',
    }
  }

  // 5. Car guard nearby while stopped (R20 tip for block shield + intel).
  if (ctx.guard && speed < 2.2 && heat <= 0) {
    return {
      id: 'guard',
      key: 'G',
      action: 'tip-guard',
      text: '[G] Tip car guard R20 · Watch car + intel',
      clickable: true,
      tone: 'mint',
    }
  }

  // 6. Damaged car near a workshop or panel beater.
  if (ctx.workshop && ctx.damaged && speed < 9 && heat <= 0) {
    const name = ctx.workshop.name || 'Workshop'
    return {
      id: 'workshop',
      key: 'F3',
      action: 'workshop',
      text: `Stop at sign · ${name} (Repairs & Tune)`,
      clickable: true,
      tone: 'gold',
    }
  }

  // 7. Unpaid traffic fines while stopped (preserves existing offerLine() behavior).
  if (typeof ctx.finesText === 'string' && ctx.finesText.length > 0 && speed < 2) {
    return {
      id: 'fines',
      key: 'Z',
      action: 'fine',
      text: ctx.finesText,
      clickable: true,
      tone: 'warn',
    }
  }

  // 8. Approaching a Drift or Speed Strip entrance.
  if (ctx.strip && heat <= 0) {
    const kind = ctx.strip.kind === 'drift' ? 'Drift strip' : 'Speed strip'
    const name = ctx.strip.name ? ` · ${ctx.strip.name}` : ''
    return {
      id: 'strip',
      key: '',
      action: 'strip',
      text: `${kind} ahead${name} · Push hard`,
      clickable: false,
      tone: 'blue',
    }
  }

  // 9. Inside a Gauteng Spin Pitch while slow.
  if (ctx.spinPitch && speed < 6.5 && heat <= 0) {
    const name = ctx.spinPitch.name || 'Spin pitch'
    return {
      id: 'spin',
      key: 'W+S',
      action: 'spin',
      text: `${name} · Hold W+S+Steer for donuts or [\`] Toys`,
      clickable: false,
      tone: 'fire',
    }
  }

  // 10. Unread phone messages while calm & parked.
  if (ctx.unreadTexts && speed < 2.5 && heat <= 0) {
    return {
      id: 'phone',
      key: 'Y',
      action: 'phone',
      text: '[Y] Unread message on phone',
      clickable: true,
      tone: 'blue',
    }
  }

  return null
}

// Smooth hysteresis wrapper so cues don't flicker when straddling a distance boundary.
// Legal cues ALWAYS apply immediately with zero delay!
export function createCueController({ minHold = 0.55 } = {}) {
  let shown = null
  let age = 0

  return {
    update(dt, ctx) {
      const t = max(0, min(0.25, finite(dt, 0)))
      const next = resolveActionCue(ctx)

      // Legal cues and busy clears always apply immediately.
      if (next?.id === 'legal' || ctx?.busy) {
        shown = next
        age = 0
        return shown
      }

      if (!shown) {
        shown = next
        age = 0
        return shown
      }

      age += t
      if (next && next.id === shown.id) {
        shown = next
        return shown
      }

      // Higher-priority cue preempts immediately; lower-priority or clear waits minHold.
      const curRank = CUE_PRIORITY.indexOf(shown.id)
      const nextRank = next ? CUE_PRIORITY.indexOf(next.id) : 999
      if (nextRank < curRank || age >= minHold) {
        shown = next
        age = 0
      }
      return shown
    },
    clear() {
      shown = null
      age = 0
    },
    get current() { return shown },
  }
}
