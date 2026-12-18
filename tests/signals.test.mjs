import {test} from 'node:test'
import assert from 'node:assert/strict'
import {City, Traffic, TILE, trafficLength} from '../public/roam.js'
import {layout,modeOf,signal,StopOrder,DriverSignals} from '../public/signals.js'
import {roadside,robotGeometry} from '../public/junctions.js'
import {load} from './tiles.mjs'

const city = new City()
load(city, Math.floor(3940 / TILE), Math.floor(-22544 / TILE), 1)
const at = (x,z) => [...city.nodes.values()].find(n=>n.signal && Math.hypot(x-n.x,z-n.z)<1)
const point = at(3940,22544), dark=at(3950,22628), live=at(3960,22708)
const [main, cross] = layout(point).inlets
const driver = (node, gap, speed) => {
  const {h,line} = layout(node).inlets[0]
  const [x,z] = roadside(node,h,-1.7,line + 2 + gap)
  return {x,z,speed,h}
}

test('the Simmonds Street opening has three distinct signal situations on the loaded graph',()=>{
  assert.deepEqual([point,dark,live].map(n=>modeOf(n)),['metro','dark','live'])
  assert.equal(main.cross,'Pritchard Street')
  assert.equal(layout(dark).inlets[0].cross,'Helen Joseph Street')
  assert.equal(layout(point).inlets.length,3)
  assert.ok([...city.tiles.values()].some(t=>t.points.some(p=>p.junction===point)))
  const geo=robotGeometry()
  geo.computeBoundingBox()
  assert.ok(geo.boundingBox.max.y>4 && geo.attributes.position.count===geo.attributes.color.count)
  geo.dispose()
})

test('officer holds one approach while the other moves, including both clearance intervals',()=>{
  assert.equal(signal(point,main.h,0),'hold')
  assert.equal(signal(point,cross.h,0),'go')
  for (const [mode,period,ok] of [[0,18,'go'],[1,32,'green']]) {
    let moving=0, stopped=0
    for(let i=0;i<period*10;i++) {
      const codes = [main,cross].map(a=>signal(point,a.h,i/10,mode))
      assert.ok(codes.filter(c=>c===ok).length<=1)
      moving+=codes[0]===ok
      stopped+=codes.every(c=>c==='hold'||c==='red')
    }
    assert.ok(moving>65 && stopped>20)
  }
  assert.equal(signal(point,main.h,0,2),'dark')
  assert.equal(signal(dark,main.h,0,3)==='dark',false)
})

test('a stopped NPC and a driver share the queue, with clearance and expired reservations',()=>{
  const order=new StopOrder()
  for(let i=0;i<8;i++){
    assert.ok(!order.mayEnter(dark,12,i/10,1,0))
    assert.ok(!order.mayEnter(dark,-1,i/10,.4,0))
  }
  assert.ok(order.mayEnter(dark,12,.81,1,0))
  for(let i=8;i<42;i++) assert.ok(!order.mayEnter(dark,-1,i/10,.4,0))
  assert.ok(order.mayEnter(dark,-1,4.21,.4,0))
  assert.ok(!order.mayEnter(dark,-1,8,.4,0))
  assert.ok(!order.mayEnter(point,11,9,.4,0))
  for(let i=0;i<8;i++) assert.ok(!order.mayEnter(point,14,9.1+i/10,.5,0))
  assert.ok(order.mayEnter(point,14,10,.5,0))
})

test('Metro violations trigger once, three different clean stops pay once, reversing away withdraws',()=>{
  const watch=new DriverSignals(), t={order:new StopOrder(),signalMode:0}
  function update(node,gap,speed,time) {
    t.time=time
    return watch.update([node],driver(node,gap,speed),t,2)
  }
  assert.equal(update(point,6,5,0).action,'hold')
  assert.equal(update(point,-.7,12,1).event,'ignored')
  assert.equal(update(point,-1.2,12,1.1).event,null)
  watch.reset()
  t.signalMode=2
  for(const [i,node] of [point,dark,live].entries()) {
    for(let j=0;j<10;j++)update(node,1,0,10*i+2+j/10)
    assert.equal(update(node,.5,1,10*i+3).action,'proceed')
    assert.equal(update(node,-.75,2,10*i+3.5).event,i===2?'bonus':'clean')
  }
  assert.equal(watch.stamps.size,0)
  update(dark,2,0,38)
  assert.equal(update(dark,130,0,40),null)
  assert.equal(update(dark,3,1,41).action,'stop')
  assert.equal(update(dark,-.8,7,41.4).event,'missed')
})

test('moving vehicles stop at the painted line for point duty, then advance under the same cycle',()=>{
  const t=new Traffic(city,1)
  t.n=1
  t.place(0,main.e,1,main.e.len-26)
  t.kind[0]=3
  t.v[0]=8
  t.pace[0]=1
  const player=driver(point,180,0)
  const move=seconds=>{for(let i=0;i<seconds*60;i++)t.update(1/60,player)}
  move(6)
  assert.ok(Math.abs(main.e.len - t.s[0] - main.line - trafficLength[3]/2)<.2)
  assert.equal(t.v[0],0)
  move(3)
  assert.ok(t.v[0]>3)
  t.leave(0)
})
