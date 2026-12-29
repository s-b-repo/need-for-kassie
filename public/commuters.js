// Nearby traffic uses one set of templates per scene. Headings in Traffic increase
// clockwise from north, which is -Z. Only the instance transforms change per frame.
import * as THREE from './three.module.min.js'
import { buildCar, bodies } from './cars3d.js'
import { factory, paints } from './model.js'
import { trafficLength } from './roam.js'
import { lacquer, COAT } from './carPaint.js'
import { lamp } from './drivers.js'
import { fan } from './beams.js'

export const palette = [
  0xe9ecef, 0xe9ecef, 0xe9ecef, 0xc9ccd1, 0x8e9499, 0x2a2d33,
  0x15171a, 0x9c1f1f, 0x1f3f7a, 0xc8a24a, 0x3d5a3a, 0x6b6f7a,
].map(c => new THREE.Color(c))
const white = new THREE.Color(0xffffff)
const kinds = ['saloon', 'hatch', 'bakkie', 'taxi', 'lorry', 'metro']
const pi = Math.PI

// Join fixed-colour parts once. Separating the painted skin lets instance tint
// affect just the metal, leaving the glass, lights, tyres and trim untouched.
class Parts {
  p = []
  n = []
  c = []
  k = []
  // coat: what the faces are for the lacquer in carPaint.js. A number, or the name of an
  // attribute on g that already says so per vertex.
  add(g, colour = null, filter = null, coat = COAT.trim) {
    const {position, normal, color} = g.attributes
    const own = typeof coat === 'string' ? g.attributes[coat] : null
    for (let i = 0; i < position.count; i++) {
      if (filter && !filter(color, i)) continue
      this.k.push(own ? own.getX(i) : coat)
      this.p.push(position.getX(i), position.getY(i), position.getZ(i))
      this.n.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      if (colour) this.c.push(colour.r, colour.g, colour.b)
      else this.c.push(color.getX(i), color.getY(i), color.getZ(i))
    }
  }
  box(c, w, h, d, x, y, z, tilt = 0, coat = COAT.trim) {
    const g = new THREE.BoxGeometry(w,h,d).toNonIndexed()
    if (tilt) g.rotateX(tilt)
    g.translate(x,y,z)
    this.add(g,new THREE.Color(c),null,coat)
  }
  finish() {
    const g = new THREE.BufferGeometry()
    for (const [key, values] of [['position',this.p],['normal',this.n],['color',this.c]])
      g.setAttribute(key,new THREE.Float32BufferAttribute(values,3))
    g.setAttribute('coat',new THREE.Float32BufferAttribute(this.k,1))
    return g
  }
}

function deliveryVan(skin, trim) {
  // Three-axle rigid with a forward-control cab and twin rear cargo doors.
  const steel = 0x8995a0, tyre = 0x151c25, glass = 0x172c40
  const box = trim.box.bind(trim)
  box(tyre,1.76,.48,8,0,.8,0)
  skin.box(0xffffff,2.29,1.44,2.28,0,1.55,-3.04)
  skin.box(0xffffff,2.18,.19,2.04,0,2.68,-2.92)
  box(glass,2.15,.87,.09,0,2.18,-4.055,.26,COAT.glass)
  box(tyre,2.23,.09,.27,0,2.63,-3.97)
  box(tyre,1.35,.61,.11,0,1.30,-4.15)
  for (let j=0;j<5;j++) box(steel,1.20,.025,.025,0,1.07+j*.105,-4.21)
  box(steel,2.32,.32,.16,0,.76,-4.13)
  box(0xe5ebf1,.52,.14,.03,0,.76,-4.22)
  box(0xe2e4df,2.4,2.31,5.96,0,2.28,1.19)
  box(tyre,2.3,.14,.13,0,.53,4.16)
  box(0xf4cd2c,2.19,.065,.03,0,.54,4.23)
  box(tyre,.027,2.19,.025,0,2.28,4.18)
  for (const s of [-1,1]) {
    skin.box(0xffffff,.16,.98,2,s*.985,2.13,-2.85)
    box(glass,.045,.76,1.58,s*1.074,2.18,-3.01,0,COAT.glass)
    box(tyre,.32,.045,.07,s*1.13,2.51,-3.96)
    box(tyre,.13,.53,.26,s*1.28,2.29,-3.96)
    box(steel,.095,.16,5.98,s*1.18,1.16,1.19)
    box(steel,.095,.08,5.98,s*1.18,3.42,1.19)
    for(let j=0;j<11;j++) box(0xbec7c8,.025,2.12,.04,s*1.208,2.29,-1.62+j*.56)
    skin.box(0xffffff,.046,.29,5.8,s*1.218,1.72,1.19)
    box(0xf0cb11,.038,.065,5.82,s*1.232,1.29,1.19)
    box(steel,.047,2.14,.03,s*.28,2.29,4.19)
    box(steel,.085,2.28,.045,s*1.14,2.29,4.18)
    for (let j=0;j<3;j++) box(steel,.19,.08,.04,s*1.06,1.54+.72*j,4.20)
    box(0xf4ce1c,.89,.072,.03,s*.64,1.24,4.21)
    for(const z of [-2.2,3.73]) box(tyre,.36,.74,.055,s*.99,.50,z)
  }
  return {
    axles: [-3.02,1.64,2.95], track:1.99, radius:.50, width:2.4,
    head:[.88,.93,-4.23,.45,.18], tail:[.91,.88,4.19,.42,.18],
  }
}

function model(k, addBatch, material, paint = material, anisotropy = 4) {
  const skin = new Parts(), trim = new Parts()
  let info, labels = null
  if (k === 4) { info = deliveryVan(skin,trim); skin.k.fill(COAT.paint) }
  else {
    const vehicle = [9,1,3,0,0,6][k] // the saloon is the three-box Bafana (cars3d body 9)
    const spec = bodies[vehicle]
    const size = trafficLength[k]/spec.length
    // The traffic model, not the rounded one the player drives: it is drawn 32 times over.
    const source = buildCar({...factory[vehicle], paint:7, graphics:k===3?1:0, wing:0, glow:0},{detail:1})
    const byName = name=>source.getObjectByName(name)
    const shell = byName('body').geometry
    const bodyColour = new THREE.Color(paints[7])
    const enamel = (c,i) => Math.abs(c.getX(i)-bodyColour.r)<1e-6 &&
      Math.abs(c.getY(i)-bodyColour.g)<1e-6 && Math.abs(c.getZ(i)-bodyColour.b)<1e-6
    if (k===3||k===5) trim.add(shell,null,null,'coat')
    else {
      skin.add(shell,white,enamel,COAT.paint)
      trim.add(shell,null,(c,i)=>!enamel(c,i))
    }
    trim.add(byName('glass').geometry,null,null,COAT.glass)
    trim.add(byName('lamps').geometry)
    // Retain local taxi route boards, GP plates and fictional KSS markings.
    const decal = byName('decals')
    if (decal) {
      const mat = decal.material.clone()
      mat.map = decal.material.map.clone()
      mat.map.anisotropy = anisotropy
      mat.map.needsUpdate = true
      labels = addBatch('labels',decal.geometry.clone().scale(1,1,size),mat)
    }
    // Exact lens rectangles come from the existing vehicle geometries.
    const lens = (anchor,w,h) => [anchor.x,anchor.y,anchor.z*size+Math.sign(anchor.z)*.029,w,h]
    const {head,tail}=source.userData.anchors
    info = {
      axles:[spec.front*size,spec.rear*size], track:spec.track, radius:spec.wheel, width:spec.width,
      head:lens(head[1],k===3?.32:.31,k===0?.08:.12),
      tail:lens(tail[1],k===3||k===2?.14:.31,k===3||k===2?.29:.11),
    }
    if (labels) info.labels = labels
    for(const layer of [trim,skin]) for(let i=2;i<layer.p.length;i+=3) layer.p[i]*=size
    source.userData.dispose()
  }
  info.trim = addBatch('body',trim.finish(),material)
  if(skin.p.length) info.skin = addBatch('paint',skin.finish(),paint)
  return info
}

// One reusable wheel template, sized to the radius and track of each model. The outer face
// looks along +X. Only the tyre is solid; the rim, the dark well, five split spokes and the
// hub are flat layers on its face, which is all that shows on a car in traffic.
function wheel() {
  const parts = new Parts()
  // Turned on a lathe: a flat tread, and a shoulder that rounds into the sidewall.
  const tyre = new THREE.LatheGeometry([[0,-.33],[.86,-.33],[1,-.24],[1,.23],[.96,.3],[.84,.335],[.66,.33]].map(([a,b])=>new THREE.Vector2(a,b)),20).toNonIndexed()
  tyre.rotateZ(-pi/2)
  parts.add(tyre,new THREE.Color(0x14171c))
  const face = (x,colour,points) => {
    const c = new THREE.Color(colour)
    for (const [y,z] of points) {
      parts.p.push(x,y,z)
      parts.n.push(1,0,0)
      parts.c.push(c.r,c.g,c.b)
      parts.k.push(COAT.trim)
    }
  }
  const disc = (r,x,colour,sides) => {
    const points = []
    for (let i=0;i<sides;i++) {
      const a=i/sides*2*pi, b=(i+1)/sides*2*pi
      points.push([0,0],[r*Math.cos(a),r*Math.sin(a)],[r*Math.cos(b),r*Math.sin(b)])
    }
    face(x,colour,points)
  }
  disc(.7,.345,0xacb6be,20)
  disc(.62,.36,0x1a1e24,20)
  for (let i=0;i<5;i++) {
    const a=i*pi/2.5, c=Math.cos(a), sn=Math.sin(a)
    const at = (u,v) => [u*c-v*sn,u*sn+v*c]
    // A split spoke, narrow at the hub and wider at the rim.
    for (const s of [-1,1]) {
      const q=[at(.1,s*.07-.035),at(.64,s*.12-.04),at(.64,s*.12+.04),at(.1,s*.07+.035)]
      face(.375,0xbfc4cb,[q[0],q[1],q[2],q[0],q[2],q[3]])
    }
  }
  disc(.18,.39,0x8a949d,12)
  return parts.finish()
}

function falloff() {
  const data = new Uint8Array(64*64*4)
  for(let y=0;y<64;y++)for(let x=0;x<64;x++) {
    const r2=((x-31.5)**2+(y-31.5)**2)/992.25
    const off=(y*64+x)*4
    data[off]=data[off+1]=data[off+2]=255
    data[off+3]=Math.round(255*Math.max(0,1-r2)**2)
  }
  const t = new THREE.DataTexture(data,64,64)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate=true
  return t
}

// Sculpted rounded-chassis contact shadow with deeper wheel-well pockets so cars sit solidly
// grounded on sunlit tarmac instead of floating over a circular blob.
function chassisShadow() {
  const sz = 64, data = new Uint8Array(sz * sz * 4)
  for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
    const u = ((x + 0.5) / sz) * 2 - 1, v = ((y + 0.5) / sz) * 2 - 1
    const qx = Math.max(0, Math.abs(u) - 0.36), qy = Math.max(0, Math.abs(v) - 0.52)
    const sd = Math.hypot(qx, qy) - 0.14
    const body = Math.max(0, Math.min(1, 1 - (sd + 0.06) / 0.44))
    const soft = body * body * (3 - 2 * body)
    // Four subtle darker contact pads directly under the tyres.
    const wx = Math.abs(u) - 0.36, wy = Math.abs(v) - 0.42
    const wheel = Math.exp(-(wx * wx * 28 + wy * wy * 22)) * 0.28
    const alpha = Math.min(1, soft * 0.88 + wheel * soft)
    const off = (y * sz + x) * 4
    data[off] = data[off + 1] = data[off + 2] = 255
    data[off + 3] = Math.round(255 * alpha)
  }
  const t = new THREE.DataTexture(data, sz, sz)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

// Soft anisotropic star-glare texture for nighttime headlamp & taillight bloom ribbons.
function glareTexture() {
  const sz = 64, data = new Uint8Array(sz * sz * 4)
  for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
    const u = ((x + 0.5) / sz) * 2 - 1, v = ((y + 0.5) / sz) * 2 - 1
    const r2 = u * u + v * v
    const core = Math.exp(-r2 * 14)
    const halo = Math.exp(-r2 * 4.5) * 0.48
    const streak = Math.exp(-(v * v * 36 + u * u * 2.8)) * 0.52
    const edge = Math.max(0, 1 - r2)
    const a = Math.min(1, (core + halo + streak) * edge)
    const off = (y * sz + x) * 4
    data[off] = data[off + 1] = data[off + 2] = 255
    data[off + 3] = Math.round(255 * a)
  }
  const t = new THREE.DataTexture(data, sz, sz)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

// shadows: the car bodies cast sun shadows (one more depth-only draw a batch). Wheels, lamps
// and the ground decals never do. limit: how many cars at most, reach: out to how many metres.
// parked: cars standing with nobody in them, so no lamps lit, no brake lights and no beams.
export function createCommuters(scene,{low=false,shadows:cast=!low,limit=low?24:32,reach=110,parked=false,anisotropy=low?4:8}={}) {
  const root=new THREE.Group(), far=reach*reach, farHold=far*1.69 // reach*1.3, squared: selected cars keep their model out to here
  root.name=parked?'parked-cars':'commuters'
  scene.add(root)
  const batches=[], resources=new Set()
  function batch(name,geometry,material,factor=1,casts=false){
    const mesh=new THREE.InstancedMesh(geometry,material,limit*factor)
    mesh.name=name
    mesh.count=0
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.castShadow=casts
    resources.add(geometry)
    resources.add(material)
    if (material.map) resources.add(material.map)
    batches.push(mesh)
    root.add(mesh)
    return mesh
  }
  const coat=()=>lacquer(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.44,metalness:.16}),{mixed:true})
  // The paint has a colour for each car and the rest does not, which are two programs. One material for
  // both would have three change its program, and work out which one it needs, at every other draw.
  const bodyMaterial=coat(), paintMaterial=coat()
  const fleet=kinds.map((name,k)=>model(k,(part,g,m)=>batch(name+'-'+part,g,m,1,cast),bodyMaterial,paintMaterial,anisotropy))
  const tyres=batch('commuter-wheels',wheel(),bodyMaterial,6)
  const lenses=batch('commuter-lights',new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({toneMapped:false}),4)
  const tf=falloff(), sf=chassisShadow(), gf=glareTexture(), ground=new THREE.PlaneGeometry(1,1).rotateX(-pi/2)
  const shadows=batch('commuter-contact',ground,new THREE.MeshBasicMaterial({
    map:sf,color:0x02040c,transparent:true,depthWrite:false,opacity:.92
  }))
  shadows.renderOrder=-2
  // Subtle anisotropic headlamp & brake-light glare sprites at night for cinematic traffic ribbons.
  const glare=batch('commuter-glare',new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({
    map:gf,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,toneMapped:false,opacity:0
  }),4)
  glare.renderOrder=2
  // Dipped beams on the road (beams.js fan: a flat band with the kerb-side reach), and the tail lamps'
  // red on the road behind, brighter under braking. The same material as the contact shadows (a map, no
  // colour per car), so no new program is built when the first car lights up at dusk.
  const pools=batch('commuter-headlight-pools',ground,new THREE.MeshBasicMaterial({
    map:fan(THREE),color:0xffe6b0,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false
  }))
  const tails=batch('commuter-tail-pools',ground,new THREE.MeshBasicMaterial({
    map:tf,color:0x6a0804,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false
  }))
  const brakes=batch('commuter-brake-pools',ground,new THREE.MeshBasicMaterial({
    map:tf,color:0xff1808,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false
  }))
  let selected=new Set(), prevSelected=new Set()
  const slots=new Int32Array(limit), distances=new Float64Array(limit)
  function nearest(t,player){
    // Rank by distance using fixed top-K typed arrays (zero heap allocations). A car already
    // modelled ranks a quarter closer so it keeps its model across the limit boundary.
    const tmpSel=prevSelected; prevSelected=selected; selected=tmpSel
    selected.clear()
    const px=player.x, pz=player.z, tx=t.x, tz=t.z, th=t.h, tkind=t.kind, n=t.n
    let count=0, worstSlot=0, worstDist=-1
    for(let i=0;i<n;i++){
      const dx=tx[i]-px, dz=tz[i]-pz, d=dx*dx+dz*dz
      if(!(d<=farHold)||!fleet[tkind[i]]||!Number.isFinite(th[i])) continue
      const score=prevSelected.has(i)?d*.75:d
      if(count<limit){
        slots[count]=i; distances[count]=score
        if(score>worstDist){worstDist=score;worstSlot=count}
        count++
      }else if(score<worstDist){
        slots[worstSlot]=i; distances[worstSlot]=score
        worstDist=score
        for(let j=0;j<limit;j++) if(distances[j]>worstDist){worstDist=distances[j];worstSlot=j}
      }
    }
    for(let i=0;i<count;i++) selected.add(slots[i])
  }
  const base=new THREE.Matrix4(), tmp=new THREE.Matrix4(), local=new THREE.Matrix4()
  const lamps=new THREE.Color(), tail=new THREE.Color(), amber=new THREE.Color(1,.5,.04), unlit=new THREE.Color(.3,.32,.34)
  const phase=new Map(), poolState=[]
  // Cache parked transforms so stationary/unchanged parked sets skip all matrix math & uploads.
  const pkIdx=new Int32Array(limit), pkX=new Float64Array(limit), pkY=new Float64Array(limit), pkZ=new Float64Array(limit)
  const pkH=new Float64Array(limit), pkKind=new Uint8Array(limit), pkTint=new Uint8Array(limit)
  let pkCount=-1, pkSkipSize=-1
  const prevCounts=new Int32Array(batches.length)
  let allZero=true, last=0, lastDusk=-1, disposed=false
  function place(mesh,matrix,colour){
    if(colour)mesh.setColorAt(mesh.count,colour)
    mesh.setMatrixAt(mesh.count++,matrix)
  }
  function setWheelLocal(spin, r, s){
    const e=local.elements, cs=Math.cos(spin)*r, sn=Math.sin(spin)*r
    e[0]=s<0?-r:r; e[1]=0; e[2]=0; e[3]=0
    e[4]=0; e[5]=cs; e[6]=sn; e[7]=0
    e[8]=0; e[9]=s<0?sn:-sn; e[10]=s<0?-cs:cs; e[11]=0
    e[15]=1
  }
  // skip: traffic indices the host draws itself (a wreck swapped for a full, dented car).
  function update(t,player,night=0,clock=0,skip=null){
    if(disposed)return selected
    nearest(t,player)
    const tx=t.x, ty=t.y, tz=t.z, th=t.h, tv=t.v, tkind=t.kind, ttint=t.tint
    if(parked){
      const skipSize=skip?skip.size:0
      let same=skipSize===0&&pkSkipSize===0&&selected.size===pkCount
      if(same){
        let k=0
        for(const i of selected){
          if(pkIdx[k]!==i||pkX[k]!==tx[i]||pkY[k]!==(ty?ty[i]:0)||pkZ[k]!==tz[i]||pkH[k]!==th[i]||pkKind[k]!==tkind[i]||pkTint[k]!==ttint[i]){same=false;break}
          k++
        }
      }
      if(same)return selected
      pkSkipSize=skipSize
      let k=0
      for(const i of selected){
        pkIdx[k]=i; pkX[k]=tx[i]; pkY[k]=ty?ty[i]:0; pkZ[k]=tz[i]; pkH[k]=th[i]; pkKind[k]=tkind[i]; pkTint[k]=ttint[i]
        k++
      }
      pkCount=k
    }
    if(selected.size===0&&allZero){
      last=clock
      if(!parked&&phase.size>0){for(const [slot,st] of phase){phase.delete(slot);poolState.push(st)}}
      return selected
    }
    for(const mesh of batches)mesh.count=0
    if(!parked){
      for (const [slot, st] of phase) if(!selected.has(slot)){phase.delete(slot);poolState.push(st)}
    }
    const dt=Math.max(0, Math.min(clock-last,.15))
    last=clock
    const dusk=parked?0:Math.max(0,Math.min(1,(night-.16)*3))
    if(dusk!==lastDusk){
      lastDusk=dusk
      pools.material.opacity=.42*dusk
      tails.material.opacity=brakes.material.opacity=.55*dusk
      glare.material.opacity=.58*dusk
      lamps.setRGB(.4+.6*dusk,.43+.54*dusk,.45+.31*dusk)
    }
    const blink=!parked&&Math.floor(clock*2.6)%2===0
    const le=local.elements
    for(const i of selected){
      if(skip?.has(i))continue
      const k=tkind[i], data=fleet[k]
      const hazard=blink&&((t.wrecked?.[i]&&t.state?.[i])||t.crashed?.[i]>0)
      const turn=!parked&&t.sig?.[i]&&t.drv?.[i]&&lamp(t.drv[i],clock)?t.sig[i]:0
      base.makeRotationY(-th[i]).setPosition(tx[i],(ty?ty[i]:0)+.07,tz[i])
      place(data.trim,base)
      if(data.skin)place(data.skin,base,palette[ttint[i]]??palette[0])
      if(data.labels)place(data.labels,base)
      let spin=0, braking=false
      if(!parked){
        const speed=tv[i]
        let state=phase.get(i)
        if(!state){state=poolState.pop()??{spin:0,v:0,braking:0};state.spin=0;state.v=speed;state.braking=0;phase.set(i,state)}
        if(speed<state.v-.025)state.braking=clock+.13
        state.v=speed
        state.spin=(state.spin-speed*dt/data.radius)%(2*pi)
        spin=state.spin
        braking=state.braking>clock||speed<.25
      }
      const dark=dusk>0&&!!t.drv?.[i]?.dark // a drinker who forgot the lights (drivers.js)
      tail.setRGB(braking?1:dark?.2:.26+.57*dusk,braking?.067:.008,.008)
      const axles=data.axles, halfTrack=data.track*.5, rad=data.radius
      for(let si=0;si<2;si++){
        const s=si?1:-1
        setWheelLocal(spin,rad,s)
        le[12]=s*halfTrack; le[13]=rad
        for(let a=0,alen=axles.length;a<alen;a++){
          le[14]=axles[a]
          place(tyres,tmp.multiplyMatrices(base,local))
        }
        for(let j=0;j<2;j++){
          const l=j?data.tail:data.head
          le[0]=l[3]; le[1]=0; le[2]=0; le[3]=0
          le[4]=0; le[5]=l[4]; le[6]=0; le[7]=0
          le[8]=0; le[9]=0; le[10]=.018; le[11]=0
          le[12]=s*l[0]; le[13]=l[1]; le[14]=l[2]; le[15]=1
          const lc=hazard||turn===s?amber:j?tail:dark?unlit:lamps
          place(lenses,tmp.multiplyMatrices(base,local),lc)
          if(dusk>0&&(j?!dark||braking:!dark)){
            const gw=j?(braking?.95:.62):1.15, gh=j?(braking?.52:.34):.52
            le[0]=gw; le[5]=gh; le[10]=1; le[14]=l[2]+(j?.04:-.04)
            place(glare,tmp.multiplyMatrices(base,local),lc)
          }
        }
      }
      le[0]=data.width*2.06; le[1]=0; le[2]=0; le[3]=0
      le[4]=0; le[5]=1; le[6]=0; le[7]=0
      le[8]=0; le[9]=0; le[10]=trafficLength[k]*1.65; le[11]=0
      le[12]=0; le[13]=.041; le[14]=0; le[15]=1
      place(shadows,tmp.multiplyMatrices(base,local))
      if(dusk>0&&(!dark||braking)){
        le[0]=dark?0:6.4; le[5]=1; le[10]=16; le[12]=0; le[13]=.047; le[14]=data.head[2]-8.6
        place(pools,tmp.multiplyMatrices(base,local))
        le[0]=data.width*1.35; le[5]=1; le[10]=braking?3.4:2.4; le[12]=0; le[13]=.046; le[14]=data.tail[2]+(braking?1.5:1.05)
        place(braking?brakes:tails,tmp.multiplyMatrices(base,local))
      }
    }
    let anyActive=false
    for(let bi=0,blen=batches.length;bi<blen;bi++){
      const mesh=batches[bi], c=mesh.count
      if(c>0)anyActive=true
      mesh.visible=c>0
      if(c===0&&prevCounts[bi]===0)continue
      prevCounts[bi]=c
      if(!mesh.visible)continue
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
    allZero=!anyActive
    return selected
  }
  function dispose(){
    if(disposed)return
    disposed=true
    scene.remove(root)
    for(const m of batches)m.dispose()
    for(const item of resources)item.dispose()
    phase.clear()
    poolState.length=0
    selected.clear()
    prevSelected.clear()
  }
  return {update,dispose}
}
// The full model of a traffic kind, for a car the host draws on its own (a wreck): the vehicle
// (none for the lorry, which is built here) and the paint nearest its tint.
export const KIND_VEHICLE = [9,1,3,0,null,6]
const nearestPaint = palette.map((c) => {
  let best = 7, d0 = Infinity
  paints.forEach((p, n) => {
    if (!p) return
    const q = new THREE.Color(p), d = (q.r-c.r)**2+(q.g-c.g)**2+(q.b-c.b)**2
    if (d < d0) { d0 = d; best = n }
  })
  return best
})
export const paintFor = (tint) => nearestPaint[tint] ?? 7
