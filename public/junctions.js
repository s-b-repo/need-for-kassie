// Coordinates are metres from a junction. "before" is upstream on an incoming
// road and "side" is to the right of a driver travelling toward the crossing.
import * as THREE from './three.module.min.js'
import {layout, modeOf, signal, stopArms, stopLine} from './signals.js'
const {sin, cos, PI, abs, hypot, min, max} = Math

export function roadside(node, h, side, before) {
  return [node.x + cos(h)*side - sin(h)*before, node.z + sin(h)*side + cos(h)*before]
}

// Pole, service hatch, border, visor and unlit glass. Local -Z faces traffic.
export function robotGeometry() {
  const positions=[], normals=[], colors=[]
  function part(geometry, hex, x, y, z) {
    const g=geometry.toNonIndexed(), c=new THREE.Color(hex)
    g.translate(x,y,z)
    positions.push(...g.attributes.position.array)
    normals.push(...g.attributes.normal.array)
    for(let i=0;i<g.attributes.position.count;i++) colors.push(c.r,c.g,c.b)
    geometry.dispose()
    g.dispose()
  }
  const box=(w,h,d,...args)=>part(new THREE.BoxGeometry(w,h,d), ...args)
  // Hundreds of these stand in view at once, so the round parts are kept to a few sides.
  part(new THREE.CylinderGeometry(.065,.086,3.95,6,1,true),0xffba12,0,1.975,0)
  part(new THREE.CylinderGeometry(.102,.146,.42,6),0x363c41,0,.21,0)
  box(.1,.28,.04,0x464d4e,0,.71,-.067)
  box(.58,1.35,.035,0xd7d9d2,0,3.6,-.08)
  box(.536,1.305,.048,0x141a1d,0,3.6,-.086)
  box(.37,1.06,.215,0x242626,0,3.6,-.158)
  for(const y of [3.94,3.6,3.26]){
    part(new THREE.CylinderGeometry(.155,.155,.038,9,1,true).rotateX(PI/2),0x111518,0,y,-.266)
    part(new THREE.CircleGeometry(.155,9).rotateY(PI),0x111518,0,y,-.285)
    part(new THREE.CircleGeometry(.13,9).rotateY(PI),0x273134,0,y,-.292)
    box(.32,.03,.21,0x13171a,0,y+.155,-.335)
    for(const s of [-1,1]) box(.022,.13,.19,0x161a1d,.15*s,y+.084,-.34)
  }
  const g=new THREE.BufferGeometry()
  for(const [key,data] of Object.entries({position:positions,normal:normals,color:colors})) g.setAttribute(key,new THREE.Float32BufferAttribute(data,3))
  return g
}

// A stop sign: red octagon with a white border and STOP, grey on the back. Local -Z faces traffic.
// The picture is drawn here, so the sign has a texture: left half the face, right half bare metal.
export function stopSign() {
  const canvas=document.createElement('canvas')
  canvas.width=512; canvas.height=256
  const g=canvas.getContext('2d')
  g.fillStyle='#8d9296'; g.fillRect(0,0,512,256)
  const ring=(r,fill)=>{
    g.fillStyle=fill; g.beginPath()
    for(let i=0;i<8;i++){const a=PI/8+i*PI/4; g[i?'lineTo':'moveTo'](128+r*cos(a),128+r*sin(a))}
    g.closePath(); g.fill()
  }
  g.fillStyle='#f3f1ea'; g.fillRect(0,0,256,256)
  ring(131,'#f3f1ea'); ring(116,'#b3161b')
  g.fillStyle='#f6f4ee'; g.textAlign='center'; g.textBaseline='middle'
  g.font='900 78px sans-serif'; g.fillText('STOP',128,133,196)
  // The right half: the give-way (yield) sign, South Africa's R2, an inverted triangle with a red border
  // and no words. Its bottom-right corner stays the grey the backs and posts sample.
  const tri=(inset,fill)=>{
    g.fillStyle=fill; g.beginPath()
    g.moveTo(266+inset*1.7,20+inset); g.lineTo(502-inset*1.7,20+inset); g.lineTo(384,236-inset*2); g.closePath(); g.fill()
  }
  tri(0,'#f3f1ea'); tri(5,'#b3161b'); tri(36,'#f6f4ee')
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=4
  const positions=[], normals=[], uvs=[]
  const part=(geometry,uv)=>{
    const q=geometry.toNonIndexed()
    positions.push(...q.attributes.position.array); normals.push(...q.attributes.normal.array)
    for(let i=0;i<q.attributes.position.count;i++) uvs.push(...uv(q.attributes.uv.getX(i),q.attributes.uv.getY(i)))
    geometry.dispose(); q.dispose()
  }
  const metal=()=>[.99,.02]
  part(new THREE.CylinderGeometry(.038,.038,2.75,6,1,true).translate(0,1.375,0),metal)
  // CircleGeometry(…, 8) has a corner on +x: turn it so a flat side is on top.
  part(new THREE.CircleGeometry(.4,8,PI/8).rotateY(PI).translate(0,2.55,-.045),(u,v)=>[u*.5,v])
  part(new THREE.CircleGeometry(.4,8,PI/8).translate(0,2.55,-.04),metal)
  const build=()=>{
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions.splice(0),3))
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals.splice(0),3))
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs.splice(0),2))
    return g
  }
  const geometry=build()
  // The yield sign: the same post, a triangle 0.9 m a side, point down, on the same material.
  part(new THREE.CylinderGeometry(.038,.038,2.75,6,1,true).translate(0,1.375,0),metal)
  const shape=new THREE.Shape([new THREE.Vector2(-.45,.26),new THREE.Vector2(.45,.26),new THREE.Vector2(0,-.52)])
  const face=(x,y)=>[(266+(x+.45)/.9*236)/512,1-(236-(y+.52)/.78*216)/256]
  part(new THREE.ShapeGeometry(shape).rotateY(PI).translate(0,2.45,-.045),face)
  part(new THREE.ShapeGeometry(shape).translate(0,2.45,-.04),metal)
  const yieldGeometry=build()
  const material=new THREE.MeshStandardMaterial({map,roughness:.55,metalness:.15})
  return {geometry,yieldGeometry,material,dispose(){geometry.dispose();yieldGeometry.dispose();material.dispose();map.dispose()}}
}

function sign(width,height) {
  const canvas=document.createElement('canvas')
  canvas.width=512; canvas.height=width>height?96:512
  const g=canvas.getContext('2d'), map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map, toneMapped:false}))
  mesh.visible=false
  const paint=(name,warning=false)=>{
    if(mesh.name===name) return
    mesh.name=name
    const ink=warning?'#11151f':'#f4fffc'
    g.fillStyle=warning?'#ffb619':'#075b50'
    g.fillRect(0,0,512,canvas.height)
    g.strokeStyle=g.fillStyle=ink
    g.lineWidth=warning?10:4
    g.strokeRect(8,8,496,canvas.height-16)
    g.textAlign='center'
    if(warning){
      g.fillStyle='#b71b21'
      g.beginPath(); g.moveTo(256,35);g.lineTo(386,245);g.lineTo(126,245);g.closePath();g.fill()
      g.fillStyle='#fff'
      g.beginPath(); g.moveTo(256,74);g.lineTo(351,224);g.lineTo(161,224);g.closePath();g.fill()
      g.fillStyle=ink;g.font='900 136px sans-serif';g.fillText('!',256,207)
      g.font='900 84px sans-serif';g.fillText('ROBOTS',256,335,456);g.fillText('OUT',256,413)
      g.font='bold 42px sans-serif';g.fillText(name,256,473,468)
    }else{
      g.font='bold 60px sans-serif'
      g.fillText(name.toUpperCase(),256,70,462)
    }
    map.needsUpdate=true
  }
  return {mesh,paint,dispose(){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();map.dispose()}}
}

// One set of road paint triangles shared by the closest crossings, with each
// corner draped on the terrain. Rebuilt on streaming or after moving a block.
export function junctionDetails(scene,ground,nodeY,low) {
  const paint=new THREE.BufferGeometry(), vertices=new THREE.BufferAttribute(new Float32Array(5000*18),3)
  paint.setAttribute('position',vertices)
  const normals=new THREE.BufferAttribute(new Float32Array(vertices.array.length),3)
  for(let i=0;i<vertices.count;i++)normals.setY(i,1)
  paint.setAttribute('normal',normals)
  paint.setDrawRange(0,0)
  const lines=new THREE.Mesh(paint,new THREE.MeshStandardMaterial({color:0xb4b3a8,side:THREE.FrontSide,roughness:.91,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3}))
  lines.frustumCulled=false
  scene.add(lines)
  const names=Array.from({length:low?4:10},()=>sign(2.7,.49))
  const alerts=Array.from({length:low?2:4},()=>sign(1.28,1.28))
  const boards=[...names,...alerts]
  for(const b of boards)scene.add(b.mesh)
  const lamp=new THREE.InstancedMesh(new THREE.CircleGeometry(.128,18),new THREE.MeshBasicMaterial({toneMapped:false}),360)
  lamp.count=0
  lamp.frustumCulled=false
  scene.add(lamp)
  // Soft radial glow texture shared by traffic signal coronas & wet-tarmac signal reflection pools.
  const glowTex=(()=>{
    const sz=64,data=new Uint8Array(sz*sz*4)
    for(let y=0;y<sz;y++)for(let x=0;x<sz;x++){
      const u=((x+.5)/sz)*2-1,v=((y+.5)/sz)*2-1,r2=u*u+v*v
      const a=r2>=1?0:Math.exp(-r2*4.6)*(1-r2)
      const o=(y*sz+x)*4
      data[o]=data[o+1]=data[o+2]=255
      data[o+3]=Math.round(255*a)
    }
    const t=new THREE.DataTexture(data,sz,sz)
    t.magFilter=t.minFilter=THREE.LinearFilter
    t.needsUpdate=true
    return t
  })()
  const halo=new THREE.InstancedMesh(new THREE.PlaneGeometry(.92,.92),new THREE.MeshBasicMaterial({
    map:glowTex,transparent:true,opacity:.32,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
  }),360)
  halo.name='robot-signal-halos'
  halo.count=0
  halo.frustumCulled=false
  halo.renderOrder=2
  scene.add(halo)
  const groundGlow=new THREE.InstancedMesh(new THREE.PlaneGeometry(6.2,6.2).rotateX(-PI/2),new THREE.MeshBasicMaterial({
    map:glowTex,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,
  }),160)
  groundGlow.name='robot-ground-glow'
  groundGlow.count=0
  groundGlow.frustumCulled=false
  groundGlow.renderOrder=-1
  scene.add(groundGlow)
  const colors={red:new THREE.Color(4,.045,.015),green:new THREE.Color(.015,3.4,.35),amber:new THREE.Color(3,1.3,.025)}
  const haloColors={red:new THREE.Color(1,.14,.06),green:new THREE.Color(.08,1,.32),amber:new THREE.Color(1,.64,.08)}
  const matrix=new THREE.Matrix4()
  let ox=Infinity,oz=Infinity,oldVersion=-1
  function rebuild(nodes,car,version) {
    if(oldVersion===version && hypot(car.x-ox,car.z-oz)<45)return
    oldVersion=version; ox=car.x; oz=car.z
    let i=0
    for(const n of nodes) {
      if(hypot(n.x-ox,n.z-oz)>(low?130:210))continue
      const lift=nodeY(n)-ground(n.x,n.z)
      // Robots get a stop line and a pedestrian crossing. Stop signs get the line alone.
      const signed=n.signal?null:stopArms(n)
      for(const a of signed??layout(n).inlets) {
        if(a.e.len<a.line || a.w<3.4)continue
        function stripe(u,v,start,end) {
          if(i+6>vertices.count)return
          const points=[[u,start],[u,end],[v,end],[v,start]].map(([x,z])=>{
            const [px,pz]=roadside(n,a.h,x,z)
            return [px,ground(px,pz)+lift+.116,pz]
          })
          for(const j of [0,2,1,0,3,2])vertices.setXYZ(i++,...points[j])
        }
        const edge=a.w*.46, end=a.full?edge:-.08
        if(signed){
          const at=stopLine(a)
          for(let s=-edge;s<end;s+=1.5)stripe(s,min(s+1.5,end),at,at-.42)
          continue
        }
        for(let s=-edge;s<end;s+=1.5)stripe(s,min(s+1.5,end),a.line,a.line-.38)
        for(let s=-edge+.1;s+.44<edge;s+=.91)stripe(s,s+.44,a.line-1.45,a.line-3.65)
      }
    }
    paint.setDrawRange(0,i);vertices.needsUpdate=true
  }
  function update(nodes,car,version,traffic,closed,env=null) {
    rebuild(nodes,car,version)
    let count=0, gcount=0, nn=0, na=0
    const night=Math.min(1,Math.max(0,env?.night??.25))
    const wet=Math.min(1,Math.max(0,env?.wet??0))
    halo.material.opacity=.18+.44*night+.18*wet
    const showGround=night>.18||wet>.35
    groundGlow.material.opacity=showGround?(night*.18+wet*(.08+.22*night)):0
    for(const b of boards)b.mesh.visible=false
    const blink=Math.floor(traffic.time*2)%2
    for(const n of nodes) {
      if(!n.signal)continue
      const kind=closed?'dark':modeOf(n,traffic.signalMode), dist=hypot(n.x-car.x,n.z-car.z)
      for(const q of n.heads??[]) {
        if(q.gone)continue
        const {arm:h,x,y,z}=q
        if(dist<88 && cos(h-car.h)>.48 && (x-car.x)*sin(h)-(z-car.z)*cos(h)>-1) {
          if(nn<names.length && q.cross && q.cross!=='Cross street'){
            const b=names[nn++]
            b.paint(q.cross)
            b.mesh.visible=true
            b.mesh.rotation.y=-h
            b.mesh.position.set(x,y+2.58,z); b.mesh.translateZ(.16)
          }
          if(!closed && kind!=='live' && na<alerts.length) {
            const b=alerts[na++]
            b.paint(kind==='metro'?'METRO POINT DUTY':'4-WAY STOP',true)
            b.mesh.visible=true
            b.mesh.rotation.y=-h
            b.mesh.position.set(x,y+1.34,z); b.mesh.translateZ(.17)
          }
        }
        if(kind==='dark'||kind==='metro'||(kind==='flash'&&!blink)||count>=360)continue
        const code=kind==='flash'?'red':signal(n,h,traffic.time,traffic.signalMode)
        const ly=y+(code==='red'?3.94:code==='green'?3.26:3.6)
        matrix.makeRotationY(-h).setPosition(x-sin(h)*.301,ly,z+cos(h)*.301)
        lamp.setMatrixAt(count,matrix)
        lamp.setColorAt(count,colors[code])
        matrix.makeRotationY(-h).setPosition(x-sin(h)*.316,ly,z+cos(h)*.316)
        halo.setMatrixAt(count,matrix)
        halo.setColorAt(count,haloColors[code])
        count++
        if(showGround&&dist<110&&gcount<160){
          matrix.makeTranslation(x-sin(h)*1.3,y+.08,z+cos(h)*1.3)
          groundGlow.setMatrixAt(gcount,matrix)
          groundGlow.setColorAt(gcount,haloColors[code])
          gcount++
        }
      }
    }
    lamp.count=count
    halo.count=count
    halo.visible=count>0
    groundGlow.count=gcount
    groundGlow.visible=gcount>0&&groundGlow.material.opacity>.005
    if(count){
      lamp.instanceMatrix.needsUpdate=lamp.instanceColor.needsUpdate=true
      halo.instanceMatrix.needsUpdate=halo.instanceColor.needsUpdate=true
    }
    if(gcount)groundGlow.instanceMatrix.needsUpdate=groundGlow.instanceColor.needsUpdate=true
  }
  return {update, lamp, halo, groundGlow, lines, boards, dispose(){
    for(const b of boards)b.dispose()
    glowTex.dispose()
    for(const m of [lamp,halo,groundGlow,lines]){m.removeFromParent();m.geometry.dispose();m.material.dispose();m.dispose?.()}
  }}
}
