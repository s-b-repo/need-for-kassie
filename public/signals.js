// Fictional signal timing and faults for the game. Never a feed of live road conditions.
const {sin,cos,abs,max,min,hypot,round,atan2,PI} = Math
export const modes = ['Mixed', 'All working', 'Power cut', 'Metro directing']
const layouts = new WeakMap()
export function layout(node) {
  const cached = layouts.get(node)
  if(cached && cached.count === node.edges.length) return cached
  const approaches = []
  for (const e of node.edges) {
    if (e.dead || e.kind > 8) continue
    const a = node.key === e.a, p = e.pts, i = a ? 0 : p.length-2, j = a ? 2 : p.length-4
    const h = atan2(p[i]-p[j],p[j+1]-p[i+1])
    approaches.push({h, e, w:e.width, incoming: !a || !(e.flags & 1)})
  }
  const inlets = approaches.filter(r=>r.incoming)
  inlets.sort((a,b)=>b.w-a.w || a.h-b.h)
  const axis = inlets[0]?.h ?? 0
  for(const r of inlets) {
    const across=approaches.filter(p=>abs(cos(p.h-r.h))<.7).sort((a,b)=> b.w-a.w)[0]
    r.line = min(16, (across?.w ?? 6.8)*.5 + 4.6)
    r.cross = across?.e.name || 'Cross street'
    r.full = !!(r.e.flags & 1)
  }
  const x=round(node.x),z=round(node.z)
  const key = (Math.imul(x,73856093)^Math.imul(z,19349663))>>>0
  // The first three blocks of the opening drive demonstrate different states.
  const demo = x===3940 && z===22544
  const fault = demo ? 'metro' : x===3950 && z===22628 ? 'dark' :
       x===3960 && z===22708 ? 'live' : key%25<2 ? 'metro' : key%25<4 ? 'dark' : key%25===4 ? 'flash':'live'
  const info={count: node.edges.length, inlets, axis, key, fault, demo}
  layouts.set(node,info)
  return info
}
// Junctions without robots. In South Africa nearly every one has stop signs: on the side road
// where a bigger road passes through, on the leg of a T, or on every approach (a 4-way stop)
// where the roads are equals. Returns the approaches (from layout) that must stop.
const stopSets = new WeakMap()
const RANK = [0, 1, 2, 3, 4, 5, 6, 6]
export function stopArms(node) {
  const cached = stopSets.get(node)
  if (cached && cached.count === node.edges.length) return cached.arms
  let arms = []
  const roads = node.edges.filter(e => !e.dead && e.kind <= 7)
  // Not at robots, on freeways, in tunnels or on traffic circles (those give way instead).
  if (!node.signal && roads.length >= 3 && roads.length <= 6 && !roads.some(e => e.kind === 0 || e.flags & (4 | 16))) {
    const ends = roads.map(e => {
      const a = node.key === e.a, p = e.pts, i = a ? 0 : p.length - 2, j = a ? 2 : p.length - 4
      return { e, h: atan2(p[i] - p[j], p[j + 1] - p[i + 1]), rank: RANK[e.kind], lift: e.lift ? e.lift[a ? 0 : e.lift.length - 1] : 0 }
    })
    if (!ends.some(r => r.lift > 0.3)) {
      const top = min(...ends.map(r => r.rank))
      let through = ends.filter(r => r.rank === top)
      const straight = (m, from) => {
        let best = null, score = 0.82
        for (const r of from) if (r !== m && -cos(r.h - m.h) > score) { score = -cos(r.h - m.h); best = r }
        return best
      }
      if (through.length === ends.length) {
        // Equal roads: a T gives way on its leg, a crossroads is an all-way stop.
        through = []
        if (ends.length === 3 && layout(node).key % 10 >= 2)
          for (const m of ends) { const o = straight(m, ends); if (o) { through = [m, o]; break } }
      } else if (through.length === 1) {
        // The main road changes class here: it carries straight on.
        const o = straight(through[0], ends)
        if (o) through.push(o)
      }
      const must = new Set(ends.filter(r => !through.includes(r) && !(r.e.flags & 64) && r.e.len > 22).map(r => r.e))
      arms = layout(node).inlets.filter(a => must.has(a.e))
      arms.all = arms.length > 1 && !through.length
    }
  }
  stopSets.set(node, { count: node.edges.length, arms })
  return arms
}
// Metres from the middle of the junction to the stop line of an approach.
export const stopLine = (arm) => max(3.4, arm.line - 2.6)
// Robots somebody holds for him, as the KSS does for an ambulance: green along heading h and red across it until `until`
// (the traffic's clock, the same as signal()'s time). A dead robot works while it is held.
const held = new Map()
export const hold = (node, h, until) => { held.set(node, { h, until }) }
export function release(time = Infinity) { for (const [node, w] of held) if (w.until <= time) held.delete(node) }
// Load-shedding: which robots have no power now, (node) => true. Whatever the menu makes of the others, these are out.
let out = null
export const outage = (fn) => { out = fn }
export function modeOf(node,mode=0){
  if (held.size && held.has(node)) return 'live'
  if (out?.(node)) return 'dark'
  return mode===1 ? 'live' : mode===2 ? 'dark' : mode===3 ? 'metro' : layout(node).fault
}
export function armFor(node,h) {
  const arms=layout(node).inlets
  let best=null,score=-1
  for(const arm of arms) {
    const d=cos(arm.h-h)
    if(d>score){best=arm;score=d}
  }
  return best
}
export function signal(node,h,time,mode=0) {
  const kind=modeOf(node,mode), way=held.size ? held.get(node) : null
  if(way) return abs(cos(h-way.h))>.707 ? 'green':'red'
  if(kind==='dark' || kind==='flash') return kind
  // A race comes through town: its lookouts hold the robot for the way it goes (racefield.js).
  if(node.wave!==undefined){
    const ours=abs(cos(h-node.wave))>=.707
    return kind==='metro' ? (ours?'go':'hold') : ours?'green':'red'
  }
  const {axis,key,demo}=layout(node)
  const cross=abs(cos(h-axis))<.707
  if(kind==='metro'){
    const t=(time+(demo?11:key%18)+(cross?9:0))%18
    return t<7.7 ? 'go':'hold'
  }
  const t=phase(node,h,time)
  return t<12?'green':t<14.5?'amber':'red'
}
// Where a robot is in its round of 32 seconds for somebody coming from h.
const phase=(node,h,time)=>{const {axis,key}=layout(node);return (time+key%32+(abs(cos(h-axis))<.707?16:0))%32}
// Seconds until it turns green for him, 0 while it is. null when nobody can say: it is out, flashing, or held.
export function untilGreen(node,h,time,mode=0){
  if(modeOf(node,mode)!=='live' || node.wave!==undefined || held.has(node)) return null
  const t=phase(node,h,time)
  return t<12?0:32-t
}
// In-game first-arrival queue. Grant a single crossing, then clear the box before
// the next vehicle enters. Discard a waiting car if it has left or been recycled.
export class StopOrder {
  constructor(){this.lines=new WeakMap()}
  // Whether another car is crossing now: a driver at a give-way sign waits only for that.
  busy(node,car,clock){
    const line=this.lines.get(node)
    return !!line && line.until>clock && line.served!==car
  }
  mayEnter(node,car,clock,gap,speed) {
    if(gap>6) return false
    let line=this.lines.get(node)
    if(!line){
      line={queue:new Map(),served:null,until:0}
      this.lines.set(node,line)
    }
    if(line.served===car && line.until>clock) return true
    if(gap< -1) return true
    if(speed>.65) return false
    for(const [id,entry] of line.queue) if(clock-entry.last>.5) line.queue.delete(id)
    let entry=line.queue.get(car)
    if(!entry){entry={began:clock};line.queue.set(car,entry)}
    entry.last=clock
    if(clock-entry.began<.8 || clock<line.until || line.queue.keys().next().value!==car) return false
    line.queue.delete(car)
    line.served=car
    line.until=clock+3.35
    return true
  }
}
// State for both the dashboard and the bonus for stopping at three different junctions.
export class DriverSignals {
  constructor(){this.stamps=new Set();this.reset()}
  reset(){this.active=null;this.last=null}
  update(nodes,car,traffic,halfLength) {
    const fx=sin(car.h),fz=-cos(car.h)
    let closest=null
    for(const node of nodes) {
      const dx=node.x-car.x,dz=node.z-car.z
      const ahead=dx*fx+dz*fz
      if(ahead < 0 || ahead>90 || closest && ahead>closest.ahead) continue
      const arm=armFor(node,car.h)
      if(!arm || cos(arm.h-car.h)<.74) continue
      // At a junction with stop signs, only the approaches that carry a sign are controlled.
      if(!node.signal && !stopArms(node).includes(arm)) continue
      const offset=-(dx*cos(arm.h)+dz*sin(arm.h))
      if(abs(offset)>arm.w/2+1.6 || !arm.full && offset>1.2) continue
      const gap=dx*sin(arm.h)-dz*cos(arm.h)-(node.signal?arm.line:stopLine(arm))-halfLength
      closest={node,arm,gap,ahead}
    }
    if(!closest){this.active=null;return null}
    const {node,arm,gap}=closest
    const sign=!node.signal
    const kind=sign?'sign':modeOf(node,traffic.signalMode)
    const code=sign?'stop':signal(node,arm.h,traffic.time,traffic.signalMode)
    if(!this.active || this.active.node!==node || this.active.kind!==kind){
      this.active={node,kind,stopped:false,granted:false,passed:gap<-.6}
    }
    const a=this.active
    let action=code
    if(!a.passed && gap<=7 && gap>=-1 && car.speed<.65 && ['red','dark','flash','hold','stop'].includes(code)) a.stopped=true
    if(sign) action=a.stopped?'proceed':'stop'
    else if(kind==='dark'||kind==='flash'){
      if(!a.passed && !a.granted) a.granted = gap>=-1 && traffic.order.mayEnter(node,-1,traffic.time,gap,car.speed)
      action=a.granted?'proceed':a.stopped?'wait':'stop'
    }
    let event=null
    if(!a.passed && gap<-.6) {
      a.passed=true
      const ok = ['go','green','proceed','amber'].includes(action)
      if(!ok) {
        this.stamps.clear()
        event=kind==='metro'?'ignored':'missed'
      } else if(a.stopped && !this.stamps.has(node.key)) {
        this.stamps.add(node.key)
        if(this.stamps.size===3){ event='bonus';this.stamps.clear() }
        else event='clean'
      }
    }
    return {...closest,kind,code,action,passed:a.passed,event,stamps:this.stamps.size}
  }
}
