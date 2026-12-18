// Fictional KSS traffic marshal. Metres, Y up, looking along local +Z.
// Each rigid piece is one indexed, vertex-coloured mesh. All active officers
// share a kit, but each has independent joint transforms and animation phase.
import * as THREE from './three.module.min.js'

const ink = 0x101c31, navy = 0x233d69, trouser = 0x192e52, sole = 0x111722
const vest = 0xc7fc19, seam = 0x68852b, tape = 0xe0f6fa, white = 0xf9fcff
const orange = 0xff5908, skin = 0x874d34, dark = 0x502a23
const { sin, cos, PI } = Math

// Stack elliptical cross sections. Optional offsets give the knees, chin and
// cap their silhouettes without creating separate meshes for each feature.
function batch() {
  const p = [], c = [], indices = []
  function vertex(x,y,z,color) {
    p.push(x,y,z)
    c.push(color.r,color.g,color.b)
  }
  function band(paint, x, z, rings, sides = 10) {
    const first = p.length / 3
    const colour = new THREE.Color(paint)
    for (let i=0; i<rings.length; i++) {
      const [y,w,d,dx=0,dz=0] = rings[i]
      for (let j=0; j<sides; j++) {
        const a = j * 2 * PI / sides
        vertex(x + dx + w*sin(a),y,z + dz + d*cos(a),colour)
        if (i) {
          const k = first + (i-1)*sides
          const a = k+j, b = k+(j+1)%sides
          indices.push(a,b,a+sides, b,b+sides,a+sides)
        }
      }
    }
    const top = first+(rings.length-1)*sides
    for(let j=1;j<sides-1;j++) indices.push(first,first+j+1,first+j, top,top+j,top+j+1)
  }
  function box(paint, x,y,z, w,h,d, tilt=0) {
    const colour=new THREE.Color(paint)
    // Duplicate face vertices for crisp hard edges.
    for (const face of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]]) {
      const base=p.length/3
      for (const k of face) {
        const a=k&1 ? w/2 : -w/2, b=k&2 ? h/2 : -h/2
        vertex(x+a*cos(tilt)-b*sin(tilt), y+a*sin(tilt)+b*cos(tilt), z+(k&4 ? d/2 : -d/2), colour)
      }
      indices.push(base,base+1,base+2,base,base+2,base+3)
    }
  }
  function finish() {
    const g = new THREE.BufferGeometry()
    g.setIndex(indices)
    g.setAttribute('position', new THREE.Float32BufferAttribute(p,3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(c,3))
    g.computeVertexNormals()
    return g
  }
  return {box,band,finish}
}

function conesAndBoots() {
  const {band,box,finish}=batch()
  for(const s of [-1,1]) {
    const x=0.184*s, z=-0.083*s
    // A weighted stance, with soles flat on the road.
    band(sole,x,z,[[0,.071,.146,0,.048],[.03,.072,.15,0,.048],[.043,.069,.146,0,.048]])
    band(0x202832,x,z,[[.034,.069,.145,0,.048],[.087,.065,.129,0,.047],[.126,.063,.089],[.197,.063,.078]])
    band(trouser,x,z,[[.136,.072,.083],[.165,.081,.087],[.219,.069,.08],[.35,.081,.09,-s*.019],
      [.485,.074,.085,-s*.035,.028],[.532,.085,.098,-s*.041,.027],
      [.735,.1,.11,-s*.058,s*.044],[.9,.104,.119,-s*.09,s*.08],[1.00,.089,.1,-s*.09,s*.08]])
    for(const y of [.247,.302]) band(tape,x-.012*s,z,[[y,.082,.091],[y+.03,.083,.092]],8)
    box(navy,.197*s,.73,z+.053*s,.043,.155,.138,-.12*s)
    box(ink,.201*s,.783,z+.053*s,.048,.026,.141,-.12*s)
    const cx=.76*s, cz=.21+s*.145
    box(sole,cx,.022,cz,.355,.044,.355)
    box(orange,cx,.051,cz,.311,.017,.311)
    const sections=[.056,.195,.262,.344,.41,.534]
    const r=y=>.148-.212*y
    for(let k=1;k<sections.length;k++) {
      const a=sections[k-1], b=sections[k]
      band(k%2 ? orange : white,cx,cz,[[a,r(a),r(a)],[b,r(b),r(b)]],12)
    }
    band(orange,cx,cz,[[.533,.037,.037],[.55,.038,.038]])
    band(ink,cx,cz,[[.55,.025,.025],[.551,.025,.025]])
  }
  band(trouser,0,0,[[.839,.159,.11],[.923,.196,.131],[1.034,.172,.12]])
  band(sole,0,0,[[.972,.195,.132],[1.033,.186,.131]])
  box(0x9baab7,0,1,.13,.071,.038,.014)
  return finish()
}

// Vector KSS lettering cut into front and back patches.
function patch(box,x,y,z,size) {
  const unit=size/19
  const side=Math.sign(z)
  box(ink,x,y,z,size,unit*8,.008)
  const line=(a,b,w,h,tilt=0)=>box(white,x+side*unit*a,y+unit*b,z+side*.005,unit*w,unit*h,.004,tilt*side)
  line(-7.6,0,1.1,5.5)
  line(-5.75,1.15,1.2,4,-.8)
  line(-5.75,-1.15,1.2,4,.8)
  for(const a of [0,6]) {
    for(const b of [-2.2,0,2.2]) line(a,b,4.5,1.1)
    line(a-1.7,1.1,1.1,2.2)
    line(a+1.7,-1.1,1.1,2.2)
  }
}
function torso() {
  const {box,band,finish}=batch()
  band(vest,0,0,[[1.022,.186,.135],[1.133,.174,.131],[1.293,.188,.142],
    [1.423,.208,.137],[1.482,.21,.098],[1.531,.084,.078]],16)
  for(const y of [1.077,1.163]) {
    band(seam,0,0,[[y,.187,.139],[y+.058,.186,.138]],16)
    band(tape,0,0,[[y+.008,.189,.14],[y+.05,.188,.14]],16)
  }
  for(const s of [-1,1]) {
    for(const face of [-1,1]) {
      box(seam,s*.122,1.35,face*.103,.059,.293,.026,-s*.15)
      box(tape,s*.122,1.35,face*.11,.044,.285,.024,-s*.15)
    }
    box(ink,s*.056,1.469,.109,.037,.139,.023,-s*.71)
    box(navy,s*.056,1.481,.118,.028,.124,.018,-s*.71)
    box(ink,s*.079,1.248,.127,.091,.019,.016)
  }
  box(ink,0,1.218,.143,.012,.384,.01)
  patch(box,.058,1.343,.145,.094)
  patch(box,0,1.353,-.145,.217)
  band(navy,0,0,[[1.467,.11,.104],[1.553,.087,.084]])
  band(skin,0,0,[[1.528,.062,.066],[1.621,.068,.068]])
  return finish()
}

function head() {
  const {box,band,finish}=batch()
  // Pivot just under the jaw. Small ears, swept visor and tinted glasses.
  band(skin,0,0,[[.014,.043,.052,0,.04],[.052,.076,.084,0,.016],
    [.107,.087,.099],[.172,.086,.096],[.229,.063,.075]],14)
  band(0xa46240,0,.093,[[.071,.017,.016],[.084,.019,.024],[.12,.009,.012]],6)
  box(dark,0,.052,.1,.047,.006,.006)
  for(const s of [-1,1]){
    band(skin,s*.086,0,[[.065,.009,.011],[.101,.015,.024],[.126,.009,.015]],7)
    box(ink,s*.041,.111,.092,.073,.046,.018,s*.055)
    box(0x355979,s*.041,.117,.102,.06,.014,.003,s*.055)
    box(ink,s*.08,.117,.053,.009,.012,.091)
  }
  box(ink,0,.119,.101,.03,.009,.009)
  band(ink,0,0,[[.141,.098,.111],[.165,.101,.113]],14)
  band(navy,0,0,[[.163,.103,.117],[.208,.099,.111],[.232,.078,.083],[.243,.04,.043]],14)
  band(tape,0,0,[[.163,.104,.119],[.176,.104,.119]],14)
  band(ink,0,.101,[[.143,.103,.078],[.155,.103,.08]],16)
  patch(box,0,.193,.114,.067)
  return finish()
}
function sleeve() {
  const {band,finish}=batch()
  band(navy,0,0,[[-.318,.048,.05],[-.193,.066,.067],[-.075,.074,.081],
    [.002,.079,.085],[.054,.054,.059],[.073,.021,.022]])
  band(vest,0,0,[[-.207,.069,.07],[-.13,.076,.078]])
  band(tape,0,0,[[-.19,.073,.074],[-.147,.076,.079]])
  return finish()
}
function forearm(side) {
  const {band,finish}=batch()
  band(navy,0,0,[[-.263,.039,.04],[-.109,.053,.057],[-.025,.059,.059],[.026,.046,.048]])
  band(tape,0,0,[[-.248,.048,.05],[-.186,.051,.053]])
  band(white,0,0,[[-.365,.045,.022],[-.301,.054,.029],[-.271,.038,.032],[-.245,.044,.044]])
  for(let k=0;k<4;k++) {
    const len=[.069,.081,.076,.055][k]
    const x=(k-1.5)*.022*side
    band(white,x,0,[[-.36-len,.008,.009,x*.29],[-.343,.013,.014]],6)
  }
  band(white,-side*.042,.006,[[-.37,.011,.013,-side*.039],[-.301,.021,.02]],7)
  return finish()
}

function shadows() {
  const p=[],c=[],idx=[]
  function shadow(x,z,width,depth,opacity){
    for(let i=0;i<6;i++) {
      const r=i/5
      for(let j=0;j<14;j++){
        const a=j*PI/7
        p.push(x+width*r*sin(a),.013,z+depth*r*cos(a))
        c.push(.004,.006,.012,opacity*(1-r*r)**3)
        if(i){
          const start=p.length/3-15, end=start+(j===13 ? -13 : 1)
          idx.push(start,start+14,end,end,start+14,end+14)
        }
      }
    }
  }
  shadow(0,.015,.72,.41,.28)
  for(const s of [-1,1]) {
    shadow(.184*s,-.083*s+.048,.18,.27,.76)
    shadow(.76*s,.21+s*.145,.37,.37,.62)
  }
  const g=new THREE.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,4))
  return g
}

let shared, serial=0
function loadKit(){
  if(!shared) shared = {
    geometry:[conesAndBoots(),torso(),head(),sleeve(),forearm(-1),forearm(1),shadows()],
    fabric:new THREE.MeshLambertMaterial({vertexColors:true}),
    shade:new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}),
    count:0,
  }
  shared.count++
  return shared
}

export function createMarshal() {
  const group = new THREE.Group()
  group.name='KSS traffic marshal'
  const kit=loadKit()
  const mesh=(name,key,parent,x,y,z)=>{
    const m=new THREE.Mesh(kit.geometry[key], key===6 ? kit.shade : kit.fabric)
    m.name=name
    m.position.set(x,y,z)
    m.castShadow=key!==6
    parent.add(m)
    return m
  }
  mesh('boots and cones',0,group,0,0,0)
  mesh('contact shadows',6,group,0,0,0)
  const pivot=new THREE.Group()
  pivot.position.y=1
  group.add(pivot)
  const chest=mesh('vest',1,pivot,0,-1,0)
  const face=mesh('head',2,chest,0,1.537,.013)
  const arms=[-1,1].map((s,i)=>{
    const arm=mesh('shoulder '+s,3,chest,s*.207,1.438,0)
    const lower=mesh('elbow '+s,4+i,arm,0,-.309,0)
    return {arm,lower,s}
  })
  const phase=(serial++ * 2.39996) % (PI*2)
  let mix, last, disposed=false
  group.userData.update=(clockSeconds,stopBoolean)=>{
    if(disposed) return
    const goal=stopBoolean ? 1 : 0
    const dt=clockSeconds-last
    // Blend changes smoothly. A first frame or a time jump starts in the requested pose.
    if(last===undefined || dt<0 || dt>.6) mix=goal
    else mix+=(goal-mix)*(1-Math.exp(-dt*11))
    last=clockSeconds
    const t=clockSeconds+phase
    const sweep=(1+sin(4.45*clockSeconds+phase))*.5
    const go=1-mix
    pivot.rotation.y=.06*sin(t*1.6)-go*.16*sweep
    pivot.rotation.z=.017*sin(t*1.8)
    face.rotation.y=.38*sin(.93*t)+.13*sin(t*1.78)
    face.rotation.x=.045*sin(3*t)
    for(const {arm,lower,s} of arms) {
      const left=s>0
      // In stop, raise the right palm and bar the lane with the opposite arm.
      // In go, sweep the right forearm forward and inward, pointing left with the other.
      const lift=left ? 1.47+go*.15*sin(t*3) : mix*1.46+go*(.63+.54*sweep)
      const bend=left ? .12+.08*sin(t*3.6) : mix*1.57+go*(.44+1.19*sweep)
      const yaw=left ? -.09 : mix*.17+go*(1.22-.7*sweep)
      arm.rotation.set(0,yaw,s*(lift+.026*sin(t*3+s)),'YXZ')
      lower.rotation.set(-.08,0,s*bend,'ZXY')
    }
  }
  group.userData.dispose=()=>{
    if(disposed) return
    disposed=true
    group.removeFromParent()
    group.clear()
    if(--kit.count===0) {
      for(const g of kit.geometry) g.dispose()
      kit.fabric.dispose()
      kit.shade.dispose()
      shared=null
    }
  }
  group.userData.update(0,true)
  last=undefined
  return group
}
