// The Kasi page of the Papers: the people of the street and what he has with them. Every part belongs to the feature
// that keeps it; here they only get a bar with their names and a place to stand.
//   section(redraw) → the nodes of a part     PARTS: [the feature's id, the name on the bar]
export const PARTS = [['keepers', 'The shops'], ['stokvel', 'The stokvel'], ['fuel', 'Fuel and service']]

export function createKasi(h) {
  if (h.mission) return null
  const { el, button } = h
  let part = null
  const there = () => PARTS.map(([id, name]) => ({ id, name, f: h.features.get(id) })).filter((p) => p.f?.section)
  const redraw = () => h.features.get('papers').redraw()
  function page() {
    const all = there(), now = all.find((p) => p.id === part) ?? all[0]
    if (!now) return []
    const bar = el('div', 'rw-sorts rw-kasi')
    if (all.length > 1) for (const p of all) {
      const b = button(p.name, () => { part = p.id; redraw(); h.$('panel').querySelector('.rw-kasi .active')?.focus({ preventScroll: true }) }, p === now ? 'rw-tab active' : 'rw-tab')
      b.setAttribute('aria-pressed', String(p === now))
      bar.append(b)
    }
    return [...(all.length > 1 ? [bar] : []), ...now.f.section(redraw)]
  }
  return {
    // From anywhere: the page, at that part.
    open(id) { part = id; h.features.get('papers').open('Kasi') },
    papers: () => [{ tab: 'Kasi', at: 41, body: page }],
    menu: ({ go }) => [{ group: 'go', rows: [go('Kasi: shops, stokvel, petrol', '', () => { h.features.get('papers').open('Kasi') })] }],
  }
}
