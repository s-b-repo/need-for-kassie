import { activeStorage } from './accounts.js'
import { tracks } from './model.js'
import { wallet, money } from './career.js'
import { createReputation } from './reputation.js'
import { acts, cast, chapters, choices, missions, resolve, needs, shown, spoken, ending, allEndings, court, courtCase, dealOutcome, probationOffer, probationOutcome, sceneOf } from './saga.js'
import { blueside } from './blueside.js'
import { earned, leftBy } from './legacy.js'
import { replies, nature, NATURE, sprints, foes, sprintBonus, showdownBonus, bossSignature, answerTime, QUICK, COMBO, createDirector, createView, allowed, setState, checkpoint, resume, collect } from './missionbeats.js'

// The whole campaign lives in saga.js: three acts, their chapters, the scenes between them and the two choices.
// Sprints carry a course and the rival's pace in m/s. Showdowns carry a foe. Drives name an open-world mission.
export const stages = chapters
const storageKey='need-for-kassie:career:2'
// The choices made so far ({ koos, trust }), kept beside the chapter count.
const choiceKey='need-for-kassie:saga:1'
// How the player answered for Sbu in each chapter ({ [chapter]: 'heart' | 'fire' }): missionbeats.js replies.
const toneKey='need-for-kassie:saga-tone:1'
// The first release had six chapters. Map its saved count onto the longer story.
const legacyKey='need-for-kassie:career:1'
const legacy=[0,1,2,4,6,7,8]
const legacyIds=['fare','cut','sponsor','heat','boss','final']
const num=i=>String(i+1).padStart(2,'0')
const roman=n=>['I','II','III','IV'][n-1]??String(n)
// A drive with no stops is a chase: it is won by losing the KSS.
const chase=s=>!!s.roam&&!!s.heat&&!missions[s.roam]?.stops
const tag=stage=>stage.foe?'Showdown':chase(stage)?'Police chase':stage.roam?'Free roam':stage.police?'Police heat':'Sprint'
const goal=s=>s.goal??(s.foe?'Defeat '+s.foe:s.roam==='rank-run'?'Finish the rank run on time':s.roam?'Lose the unmarked unit':'Win '+tracks[s.track].name)
const escape=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
function town(){
  let buildings=''
  for(let i=0;i<42;i++){
    const x=i*41-30,y=430-Math.sin(i*1.73)*55-Math.cos(i*3.39)*70
    buildings+='<rect x="'+x+'" y="'+y+'" width="52" height="410" fill="#27192f"/>'
    for(let j=0;j<8;j++)for(let k=0;k<4;k++)if((i*j+k*j+i)%5<2)
      buildings+='<rect x="'+(x+9*k+4)+'" y="'+(y+8+11*j)+'" width="5" height="3" fill="#ffbf5a" opacity=".55"/>'
  }
  return `<svg class="sk-town" viewBox="0 0 1600 900" aria-hidden="true">
    <defs>
      <linearGradient id="skSky" x2="0" y2="1"><stop stop-color="#241739"/><stop offset=".3" stop-color="#b24454"/><stop offset=".61" stop-color="#ffb142"/><stop offset="1" stop-color="#22192c"/></linearGradient>
      <linearGradient id="skStreet" x2="0" y2="1"><stop stop-color="#302333"/><stop offset="1" stop-color="#0a111e"/></linearGradient>
      <pattern id="skPrint" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.4" fill="#240a24" opacity=".19"/></pattern>
    </defs>
    <rect width="1600" height="900" fill="url(#skSky)"/>
    <circle cx="1070" cy="320" r="215" fill="#ffd765"/>
    <path d="M0 294L480 270 620 246 1590 230 650 261 510 275ZM570 352L788 333 1201 330 982 350Z" fill="#ffc070" opacity=".45"/>
    <g fill="#522039"><path d="M0 450L520 363 680 395 925 316 1180 345 1350 300 1600 370V590H0Z"/>
      <path d="M1346 496L1356 218H1330V177H1356V143H1363V95H1367V143H1374V177H1400V218H1374L1384 496Z"/>
      <path d="M1330 186H1400M1330 196H1400M1330 206H1400" stroke="#ffb675" stroke-width="3"/>
      <path d="M642 426Q682 322 663 247H764Q745 325 785 426ZM809 426Q849 319 830 238H937Q918 323 958 426Z"/>
    </g>
    ${buildings}
    <g stroke="#161527" fill="none"><path d="M0 204Q315 320 524 233Q772 335 1051 183Q1367 330 1600 203M0 219Q280 354 524 248Q784 398 1051 198Q1350 362 1600 220" stroke-width="4"/>
      <path d="M524 220V550M1051 164V550M476 232H572M992 182H1110" stroke-width="11"/></g>
    <path d="M0 535H1600V900H0Z" fill="url(#skStreet)"/>
    <path d="M0 570H1600M0 602H1600M0 711H1600M800 535L385 900M800 535L1200 900M800 535L0 763M800 535L1600 763" stroke="#fdac7040" stroke-width="3"/>
    <rect width="1600" height="900" fill="url(#skPrint)"/>
  </svg>`
}
const skyline=town()
function portrait(level){
  const jacket=level>=7?'#9f63d8':level>=2?'#ffba26':'#178c8f'
  return `<svg class="sk-face" viewBox="0 0 730 760" aria-hidden="true">
    <g stroke="#21162a" stroke-width="9" stroke-linejoin="round">
      <path fill="${jacket}" d="M4 755L34 604 132 536 236 499 309 459 524 408 641 541 706 631 733 755Z"/>
      <path fill="#120f22" d="M133 756L184 539 223 493 410 480 512 755Z"/>
      <path fill="#804137" d="M244 353L237 549 289 642 464 537 502 339Z"/>
      <path fill="#421e2b" d="M245 377L241 517 316 566 482 431 471 337Z"/>
      <path fill="${jacket}" d="M202 391L126 446 110 574 174 612 256 760 244 514Z"/>
      <path fill="${jacket}" d="M280 756L407 532 486 418 544 370 596 402 642 563 538 583 455 698 454 755Z"/>
      <path fill="#b86444" d="M174 167L233 80 421 73 502 169 490 352 416 431 266 495 200 473 186 422 156 396 151 311 169 259Z"/>
      <path fill="#301824" d="M168 233L143 197 155 133 138 109 171 95 186 59 221 50 246 28 280 35 331 20 351 34 409 27 441 51 476 51 480 73 517 91 513 116 539 141 521 164 530 207 490 322 417 343 409 249 370 220 384 164 309 172 232 163 188 179Z"/>
    </g>
    <path fill="#713038" d="M259 494L368 426 399 357 342 268 405 241 427 314 461 296 478 359 402 441Z"/>
    <path fill="#f19b57" d="M171 235L197 179 297 188 217 209 193 252ZM166 313L189 323 202 339 160 367ZM236 377L276 305 332 302 320 322 274 328Z"/>
    <path fill="#401e2b" d="M166 294L185 271 243 282 210 306ZM226 346L247 284 278 271 361 234 340 300 282 305Z"/>
    <path d="M180 270L223 286 189 286ZM285 286L331 261 313 285Z" fill="#ffe8c3"/>
    <g fill="#1c1524"><circle cx="195" cy="281" r="7"/><circle cx="303" cy="276" r="8"/>
      <path d="M161 253L196 248 231 265 223 278 188 266 158 269ZM257 270L309 235 363 229 334 247 269 282ZM148 361L192 372 240 351 258 355 248 366 195 386 160 375Z"/>
      <path d="M176 388L215 384 241 373 302 377 276 389 218 394 195 403 173 403ZM185 419L235 420 291 399 258 427 196 434ZM188 439L218 459 273 451 356 400 398 333 432 349 398 411 330 469 255 501 199 479Z"/>
      <path d="M375 63L291 65 250 96 219 91 178 143 222 129 319 143 393 128 471 203 451 114Z" fill="#432235"/>
      <path d="M399 189L445 202 484 189 507 194 480 208 443 217Z" fill="#f2a96b"/>
    </g>
    <path d="M426 314Q477 246 501 265Q540 335 458 376L430 362" stroke="#1c1524" stroke-width="9" fill="#b65e44"/>
    <path d="M449 323L480 288 487 322 462 354 463 322Z" fill="#5d2932"/>
    <circle cx="451" cy="358" r="9" fill="#ffdf77" stroke="#261728" stroke-width="4"/>
    <path fill="#151828" d="M56 617L158 565 113 646 92 754 31 755ZM493 756L526 653 626 554 599 452 653 553 628 599 578 622 563 755ZM329 749L420 554 522 415 466 526 443 601Z"/>
    <path fill="#fff3bd" d="M535 437L515 507 428 586ZM53 609L159 540 158 557Z"/>
    <path d="M226 565Q260 731 434 560" fill="none" stroke="#ffcf45" stroke-width="8"/>
    <path d="M299 628L327 653 309 687 281 658Z" fill="#ffc332" stroke="#1c1725" stroke-width="5"/>
    <path d="M478 726L525 670 564 680 618 644 674 700 653 737 541 752Z" fill="#211a2c"/>
    <path d="M542 729L567 688 583 688 558 729ZM566 729L591 688 618 688 593 729Z" fill="#fff3bd"/>
  </svg>`
}
function fighter(rival,boss){
  const color=rival?(boss?'#c478ff':'#f55347'):'#ffbf27'
  return `<svg class="sk-fighter ${rival?'sk-right':'sk-left'}" viewBox="0 0 440 460" aria-hidden="true">
    <ellipse cx="202" cy="442" rx="180" ry="14" fill="#080916bb"/>
    <g class="sk-body">
      <g fill="#263147" stroke="#12101d" stroke-width="9" stroke-linejoin="round">
        <path d="M138 225L244 228 314 288 328 410 275 410 257 323 183 297 134 358 74 422 25 408 88 306Z"/>
        <path d="M26 398L93 407 131 433 123 446 11 442ZM274 401L332 397 351 417 387 428 381 443 267 443Z" fill="#d5e6e8"/>
        <path d="M139 233L157 148 129 112 168 74 248 85 276 152 239 242 177 263Z" fill="${color}"/>
        <path d="M169 93L182 29 214 13 266 27 273 64 285 78 271 89 262 118 231 120 202 109Z" fill="#a75842"/>
        <path d="M165 89L156 49 174 13 227 3 270 20 271 41 212 42 211 76 188 60 186 94Z" fill="#23192c"/>
        <path d="M245 153L285 175 302 128 291 108 328 84 348 103 341 140 323 207 287 225 242 200Z" fill="#9c513f"/>
      </g>
      <path d="M135 372L105 397 115 362 152 316 207 296 168 290ZM268 304L298 316 312 396 299 403Z" fill="#536885"/>
      <path d="M230 54L270 56 256 65 241 65Z" fill="#211326"/>
      <path d="M242 69L264 69 247 76Z" fill="#ffefc6"/>
      <path d="M218 89L236 103 272 96 260 119 229 119Z" fill="#301926"/>
      <path d="M138 214L226 226 236 199 243 236 169 256 142 238ZM166 120L179 91 207 125 200 146Z" fill="#24162a"/>
      <path d="M293 141L341 157M58 405L49 431M281 430L331 422" stroke="${color}" stroke-width="13"/>
      ${rival?`<path d="M158 43L270 28 275 49 162 62Z" fill="${color}"/>`:''}
      <g class="sk-arm">
        <path d="M160 125L177 183 224 168 272 148 282 120 263 99 225 112 220 130 195 141 188 125Z" fill="#af6043" stroke="#171426" stroke-width="9" stroke-linejoin="round"/>
        <path d="M184 148L227 131 237 150 188 174Z" fill="#f7e9cc"/>
        <path d="M141 102L174 95 195 128 197 165 152 177 122 146Z" fill="${color}" stroke="#141126" stroke-width="8"/>
        <path d="M152 114L181 143 140 132Z" fill="#fff4cd"/>
      </g>
      <g class="sk-punch" stroke="#151122" stroke-width="9" stroke-linejoin="round">
        <path d="M153 113L331 78 370 47 414 56 428 87 410 112 370 110 166 161Z" fill="#af6043"/>
        <path d="M135 113L237 90 251 144 143 167Z" fill="${color}"/>
        <path d="M311 81L356 66 373 114 325 127Z" fill="#ffefd7"/>
      </g>
    </g>
  </svg>`
}

// Pure showdown boss pattern helper so each of the 4 bosses has a distinct signature move (testable in Node).
// Returns { expected, trap, armourCharge, oilWindow, cue, prompt, ms, dmg } where expected is 0 (Strike), 1 (Block), 2 (Feint), or -2 (Hold back / Bribe trap).
export function bossStep(foeName, { turn = 0, opening = false, doublePending = false, armourBlocks = 0, hits = 5, foe = 5 } = {}, random = Math.random) {
  const baseMs = answerTime(hits, foe)
  if (opening) {
    if (foeName === 'Steel' && (turn % 2 === 1 || random() < 0.45)) {
      return { expected: 0, oilWindow: true, trap: false, armourCharge: false, cue: 'Steel slips in the cutting oil — FLASH WINDOW!', prompt: 'DOUBLE STRIKE  /  J', ms: Math.max(780, Math.round(baseMs * 0.85)), dmg: 2 }
    }
    return { expected: 0, oilWindow: false, trap: false, armourCharge: false, cue: null, prompt: 'Strike  /  J', ms: baseMs, dmg: 1 }
  }
  if (foeName === 'Fuse' && doublePending) {
    return { expected: 1, oilWindow: false, trap: false, armourCharge: false, cue: 'Fuse snaps a fast SECOND swing!', prompt: 'Block fast  /  K', ms: Math.max(820, Math.round(baseMs * 0.82)), dmg: 1 }
  }
  if (foeName === 'Chrome' && turn >= 1 && (turn % 3 === 1 || random() < 0.28)) {
    return { expected: -2, oilWindow: false, trap: true, armourCharge: false, cue: 'Chrome flashes a cash envelope — BRIBE FEINT! Hold back!', prompt: 'HOLD BACK (do not click)', ms: Math.max(950, Math.round(baseMs * 0.95)), dmg: 1 }
  }
  if (foeName === 'Koos' && (armourBlocks === 1 || (turn >= 1 && (turn % 2 === 1 || random() < 0.45)))) {
    const second = armourBlocks === 1
    return { expected: 1, oilWindow: false, trap: false, armourCharge: true, cue: second ? 'Second heavy impact — BLOCK AGAIN to stagger Koos!' : 'Koos revs his armoured charge — brace for a DOUBLE BLOCK!', prompt: second ? 'Stagger block  /  K' : 'Block charge  /  K', ms: baseMs, dmg: 1 }
  }
  const expected = turn === 0 ? 1 : turn === 1 ? 2 : random() < 0.5 ? 1 : 2
  return { expected, oilWindow: false, trap: false, armourCharge: false, cue: null, prompt: ['Strike', 'Block', 'Feint'][expected] + '  /  ' + 'JKL'[expected], ms: baseMs, dmg: 1 }
}

// Post-story Fight Club rematch payouts for the 4 bosses.
export const REMATCH_PAY = { Fuse: 10000, Chrome: 20000, Koos: 30000, Steel: 40000 }

// voice: (id) => seconds | undefined, plays a cut-scene line's clip (soundstage.js scene); voice(null) stops it.
// world: () => ({ renderer, scene, anchor }) | null, the game's view round the car, for 'world' cut scenes.
// Both are optional: without voice the scenes are text, and without world a 'world' scene plays as text.
export function campaign({race,exit,roam,voice=null,world=null}){
  const root=document.createElement('section')
  root.id='sk-story'
  root.hidden=true
  root.setAttribute('aria-label','Story mode')
  document.querySelector('main').append(root)
  const find=id=>root.querySelector('#sk-'+id)
  // screen, scenePos and sceneLen are read by the scripted checks through window.kassieStory.
  let progress=0,selected=0,frame=0,action=null,saveError=false,flags={},whatIf=null,onKey=null,screen='hidden',scenePos=0,sceneLen=0
  let sprintRun=null,fightRun=null
  const activeFlags=()=>whatIf??flags
  // Story progress and choices are saved per local profile (accounts.js): the active
  // profile's namespaced storage. Switching profile reloads the page, so this is stable.
  let store
  try{store=activeStorage()}catch{store=localStorage}
  try{
    const saved=store.getItem(storageKey)
    const n=Number(saved)
    if(saved!==null&&Number.isInteger(n)&&n>=0&&n<=stages.length)progress=n
    else{
      const old=Number(store.getItem(legacyKey))
      if(Number.isInteger(old)&&old>0&&old<legacy.length){
        progress=legacy[old]
        // Those chapters were won before the wallet existed. Pay their prizes once.
        for(const id of legacyIds.slice(0,old)){
          const s=stages.find(stage=>stage.id===id)
          wallet.award('story:'+id,s.prize||0,'Story · '+s.title)
        }
        store.setItem(storageKey,String(progress))
      }
    }
  }catch{saveError=true}
  try{
    const saved=JSON.parse(store.getItem(choiceKey)??'{}')
    for(const [key,c] of Object.entries(choices))if(c.options.some(o=>o.value===saved?.[key]))flags[key]=saved[key]
  }catch{}
  let tones={}
  try{
    const saved=JSON.parse(store.getItem(toneKey)??'{}')
    for(const id of Object.keys(replies))if(saved?.[id]==='heart'||saved?.[id]==='fire')tones[id]=saved[id]
  }catch{}
  function answered(id,tone){
    tones={...tones,[id]:tone}
    try{store.setItem(toneKey,JSON.stringify(tones))}catch{saveError=true}
  }
  function remember(key,value){
    flags={...flags,[key]:value}
    try{store.setItem(choiceKey,JSON.stringify(flags))}catch{saveError=true}
  }
  // Scene text follows the voice rating chosen in the pause menu (soundstage.js); strong unless set lower.
  const rating=()=>{try{return localStorage.getItem('kassie-voice-rating')||'strong'}catch{return 'strong'}}
  const index=s=>stages.findIndex(stage=>stage.id===s.id)
  // The talk during a story sprint (missionbeats.js sprints): game.js calls this each frame of the race.
  let ride=null
  function quit(){ride?.view.dispose();ride=null}
  function during(chapter,s){
    try{
      if(!ride||ride.id!==chapter.id||s.time<ride.time-1){
        quit()
        sprintRun={id:chapter.id,hits:0,wasHit:false,minLead:Infinity,halfLead:null}
        const beats=sprints[chapter.id]
        if(!beats)return
        const colours=Object.fromEntries(Object.entries(cast).map(([k,c])=>[k,c.colour]))
        ride={id:chapter.id,time:s.time,talk:createDirector(beats,{ok:allowed,delay:2.5}),view:createView(document.body,{colours})}
      }
      if(sprintRun&&sprintRun.id===chapter.id){
        if(s.hit&&!sprintRun.wasHit)sprintRun.hits++
        sprintRun.wasHit=!!s.hit
        if(s.progress>=0.5){
          if(sprintRun.halfLead===null)sprintRun.halfLead=s.lead??0
          sprintRun.minLead=Math.min(sprintRun.minLead,s.lead??0)
        }
      }
      const dt=Math.min(.25,Math.max(0,s.time-ride.time))
      ride.time=s.time
      const line=ride.talk.frame(dt,{...s,step:0,leg:0,left:Infinity,damage:0,heat:0,seen:false,near:Infinity})
      if(line!==undefined)ride.view.say(line)
      ride.view.hush(ride.talk.held||s.over)
    }catch{}
  }
  function hide(){
    quit()
    cancelAnimationFrame(frame)
    action=null
    onKey=null
    screen='hidden'
    root.onclick=null
    root.hidden=true
    root.replaceChildren()
  }
  function top(){
    return `<div class="sk-top">
      <button id="sk-back" aria-label="Leave story">‹ &nbsp; Garage</button>
      <div><span>Story mode</span> &nbsp; / &nbsp; ROAD TO RICHES</div>
      <div><small>${saveError||!wallet.stored?'Session only':'Winnings'}</small><b id="sk-purse">${money(wallet.earned)}</b></div>
    </div>`
  }
  function display(body){
    hide()
    root.hidden=false
    root.innerHTML=skyline+body+top()
    find('back').onclick=()=>{hide();exit()}
  }
  function open(){
    selected=progress
    menu()
  }
  // What the player chose, for the epilogue card.
  function summary(){
    const cur=activeFlags(),bits=[]
    if(cur.trust)bits.push(cur.trust==='kss'?'Trusted the KSS':'Trusted the street')
    if(cur.koos)bits.push(cur.koos==='spared'?'Spared Koos':'Left Koos')
    const way=nature(tones)
    if(way)bits.push(way==='heart'?'Spoke from the heart':'Spoke with fire')
    if(whatIf)bits.push('What If preview')
    return bits.join(' • ')||'All chapters unlocked'
  }
  function menu(){
    const cur=activeFlags()
    const complete=selected===stages.length
    const s=complete?null:resolve(stages[selected],cur)
    const end=complete?ending(cur):null
    const act=complete?acts.at(-1):acts.find(a=>a.n===s.act)
    const until=acts.find(a=>a.n===act.n+1)?.from??stages.length
    const next=complete?'Return to garage':s.foe?'Start fight':s.roam?'Start drive':s.police?'Start police heat':'Start sprint'
    const stamp=complete?'Epilogue':'Act '+roman(s.act)+' &nbsp; / &nbsp; '+num(selected)+' &nbsp; / &nbsp; '+tag(s)
    const prize=complete?summary():wallet.paid('story:'+s.id)?'Replay • Reward collected':s.prize?money(s.prize)+' + '+s.reward:s.reward
    const bonusDef=complete?null:s.foe?showdownBonus(s.foe):s.track!==undefined?sprintBonus(s.id):null
    const bonusDone=!complete&&wallet.paid('bonus:'+s.id)
    const sig=!complete&&s.foe?bossSignature(s.foe):null
    const prob=probationOffer({progress,...blueside.summary()})
    const beatenFoes=stages.filter((st,i)=>st.foe&&i<progress)
    const whatIfBar=progress===stages.length?`<div class="sk-whatif"><small>What If branch replay (safe — never wipes save):</small>
      <button id="sk-wi-koos">Koos: ${cur.koos==='left'?'Left':'Spared'}</button>
      <button id="sk-wi-trust">Trust: ${cur.trust==='street'?'Street':'KSS'}</button>
      ${whatIf?'<button id="sk-wi-reset">Reset to my save</button>':''}</div>`:''
    const rematchBar=beatenFoes.length?`<div class="sk-rematch"><small>Fight Club Rematch:</small>
      ${beatenFoes.map(st=>`<button data-rematch="${st.id}">${escape(st.foe)} (${money(REMATCH_PAY[st.foe]??15000)})</button>`).join('')}</div>`:''
    display(`
      <div class="sk-shadow"></div>
      ${portrait(progress)}
      <div class="sk-card">
        <label><em></em>${stamp} &nbsp; • &nbsp; ${escape(complete?end.place:s.place)}</label>
        <h2>${escape(complete?end.title:s.title)}${bonusDone?' ★':''}</h2>
        <p>${escape(complete?[end.text,NATURE[nature(tones)]].filter(Boolean).join(' '):s.story)}</p>
        <div class="sk-quote">${escape(complete?end.quote:s.quote)}<small>— ${escape(complete?end.speaker:s.speaker==='gogo'?'A gogo in Dube':s.speaker)}</small></div>
        <div class="sk-goal"><label>${complete?'Story complete':'Objective'}</label>
        <b>${complete?'Maseko Motor Works':escape(goal(s))}</b><small>${escape(prize)}</small></div>
        ${sig?`<p class="sk-earned">Boss signature: ${escape(sig.name)} — ${escape(sig.desc)}</p>`:''}
        ${bonusDef?`<p class="sk-earned">${bonusDone?'★ Gold Star earned: ':'☆ Side goal (+'+money(bonusDef.pay)+'): '}${escape(bonusDef.label)}</p>`:''}
        <p class="sk-earned">${escape(complete?'What it left you works in free roam: Papers (F10), under Story.':s.reward+' in free roam: '+earned(s.id))}</p>
        <button class="sk-primary" id="sk-play">${next} &nbsp; ›</button>
        ${prob?'<button id="sk-probation">Captain Mokoena’s KSS Probation Offer &nbsp; ›</button>':''}
        ${whatIfBar}
        ${rematchBar}
      </div>
      <div class="sk-sequence">
        <div class="sk-acts">${acts.map(a=>`<button data-act="${a.n}" ${a.from>progress?'disabled':''} aria-current="${a===act}">
          <label>Act ${roman(a.n)}</label><span>${escape(a.title)}</span></button>`).join('')}</div>
        ${stages.slice(act.from,until).map((stage,k)=>{const i=act.from+k,star=wallet.paid('bonus:'+stage.id);return `<button data-stage="${i}" ${i>progress?'disabled':''} aria-current="${selected===i}">
        <label>${num(i)} &nbsp; / &nbsp; ${tag(resolve(stage,cur))}</label><span>${escape(stage.short)}</span>${star?'<b>★</b>':i<progress?'<b>✓</b>':''}
        </button>`}).join('')}
      </div>
      ${progress===stages.length&&!complete?'<button id="sk-ending">Epilogue ›</button>':''}
    `)
    screen='menu'
    for(const el of root.querySelectorAll('[data-stage]'))el.onclick=()=>{selected=Number(el.dataset.stage);menu()}
    // An act opens on the chapter the player has reached in it, or on its first.
    for(const el of root.querySelectorAll('[data-act]'))el.onclick=()=>{
      const a=acts.find(x=>x.n===Number(el.dataset.act)),to=acts.find(x=>x.n===a.n+1)?.from??stages.length
      selected=progress>=a.from&&progress<to?progress:a.from
      menu()
    }
    if(find('wi-koos'))find('wi-koos').onclick=()=>{const c=activeFlags();whatIf={...c,koos:c.koos==='left'?'spared':'left'};menu()}
    if(find('wi-trust'))find('wi-trust').onclick=()=>{const c=activeFlags();whatIf={...c,trust:c.trust==='street'?'kss':'street'};menu()}
    if(find('wi-reset'))find('wi-reset').onclick=()=>{whatIf=null;menu()}
    for(const el of root.querySelectorAll('[data-rematch]'))el.onclick=()=>{
      const st=stages.find(x=>x.id===el.dataset.rematch)
      if(st)fight(resolve(st,cur),{rematch:true})
    }
    if(find('probation'))find('probation').onclick=()=>{runProbation(prob).catch(()=>menu())}
    if(find('ending'))find('ending').onclick=open
    find('play').onclick=complete?()=>{hide();exit()}:()=>play()
  }
  // A scene: one line at a time over the skyline. Space, Enter or a click moves on; Esc skips the rest.
  // A line is [speaker, text, options] from saga.js, or { act } for the card that opens an act.
  function scene(lines,done,s){
    if(!lines.length)return done()
    let i=0
    const r=rating()
    display(`<div class="sk-shadow sk-dark"></div>${portrait(progress)}
      <div class="sk-actcard" id="sk-actcard" hidden><label></label><h2></h2><p></p></div>
      <div class="sk-scene" id="sk-scene" role="dialog" aria-label="Scene">
        <label class="sk-where">Act ${roman(s.act)} &nbsp; / &nbsp; ${num(index(s))} &nbsp; • &nbsp; ${escape(s.title)}</label>
        <div class="sk-who"><strong id="sk-who"></strong><small id="sk-role"></small></div>
        <p id="sk-line" aria-live="polite"></p>
        <div class="mb-replies sk-replies" id="sk-replies" hidden></div>
        <div class="sk-scene-foot"><span id="sk-count"></span><button id="sk-skip">Skip &nbsp; Esc</button>
          <button class="sk-primary" id="sk-next">Next &nbsp; ›</button></div>
      </div>`)
    const face=root.querySelector('.sk-face'),box=find('scene'),card=find('actcard'),text=find('line'),picks=find('replies')
    // Sbu's own line, picked by the player: what he says and the answer to it go into the scene here.
    function reply(k){
      const o=lines[i]?.reply?.options[k]
      if(!o||over)return
      answered(lines[i].id,o.tone)
      lines=[...lines.slice(0,i),['Sbu',o.say],...o.back,...lines.slice(i+1)]
      show()
    }
    function show(){
      screen='scene'
      scenePos=i
      sceneLen=lines.length
      // A button clicked a moment ago keeps the focus, and Space would press it as well as advance.
      if(root.contains(document.activeElement))document.activeElement.blur()
      const line=lines[i]
      picks.hidden=!line.reply
      text.hidden=!!line.reply
      find('next').hidden=!!line.reply
      if(line.reply){
        card.hidden=true
        box.hidden=false
        box.classList.remove('sk-narration')
        box.style.setProperty('--who',cast.Sbu.colour)
        find('who').textContent='Sbu'
        find('role').textContent='What do you say?'
        text.textContent=''
        if(voice)try{voice(null)}catch{}
        picks.innerHTML=line.reply.options.map((o,k)=>`<button data-reply="${k}"><span>${k+1}</span><div>${escape(o.say)}</div></button>`).join('')
        for(const b of picks.querySelectorAll('[data-reply]'))b.onclick=()=>reply(Number(b.dataset.reply))
        face.classList.remove('sk-dim')
      }else if(line.act){
        card.hidden=false
        box.hidden=true
        card.querySelector('label').textContent='Act '+roman(line.act.n)
        card.querySelector('h2').textContent=line.act.title
        card.querySelector('p').textContent=line.act.tagline
        face.classList.add('sk-dim')
      }else{
        const who=line[0],c=cast[who]
        card.hidden=true
        box.hidden=false
        box.classList.toggle('sk-narration',!who)
        box.style.setProperty('--who',c?.colour??'#8fa3b5')
        find('who').textContent=who?(who==='gogo'?'Gogo':who):''
        find('role').textContent=c?.tag??''
        text.textContent=spoken(line,r)
        if(voice)try{voice(line[2]?.id??null)}catch{}
        text.classList.remove('sk-in')
        void text.offsetWidth
        text.classList.add('sk-in')
        face.classList.toggle('sk-dim',who!=='Sbu')
      }
      find('count').textContent=(i+1)+' / '+lines.length
      find('next').innerHTML=(i===lines.length-1?'Continue':'Next')+' &nbsp; ›'
    }
    let over=false
    function end(){
      if(over)return
      over=true
      onKey=null
      root.onclick=null
      if(voice)try{voice(null)}catch{}
      done()
    }
    function next(){
      if(over||lines[i]?.reply)return
      if(++i>=lines.length)end()
      else show()
    }
    find('next').onclick=next
    find('skip').onclick=end
    root.onclick=e=>{if(!e.target.closest('button'))next()}
    onKey=e=>{
      if(lines[i]?.reply){
        const k=['Digit1','Digit2','Numpad1','Numpad2'].indexOf(e.code)
        if(k>=0){if(!e.repeat)reply(k%2);return true}
        // Enter or Space on a reply reached with Tab presses that button.
        if(root.contains(document.activeElement)&&document.activeElement.dataset?.reply)return false
      }
      const move=['Space','Enter','ArrowRight'].includes(e.code)
      if(!move&&e.code!=='Escape')return false
      // A held key does not race through the scene.
      if(!e.repeat)move?next():end()
      return true
    }
    show()
  }
  // A choice from saga.js: asked once, kept with the save, then its own lines play.
  function choose(key,then){
    const c=choices[key]
    const s=resolve(stages.find(x=>x.id===c.chapter)??stages[selected],flags)
    display(`<div class="sk-shadow sk-dark"></div>${portrait(progress)}
      <div class="sk-choice"><label><em></em>Your choice &nbsp; • &nbsp; ${escape(s.title)}</label>
        <h2>${escape(c.prompt)}</h2>
        ${c.options.map((o,k)=>`<button data-choice="${k}"><span>${k+1}</span><div>${escape(o.label)}<small>${escape(o.hint)}</small></div></button>`).join('')}
        <p class="sk-note">It changes chapters later in the story and the ending, and it is kept with your save.</p>
      </div>`)
    screen='choice'
    let made=false
    const pick=k=>{
      const o=c.options[k]
      if(!o||made)return
      made=true
      remember(key,o.value)
      scene((o.after??[]).filter(l=>shown(l,flags)),then,s)
    }
    for(const b of root.querySelectorAll('[data-choice]'))b.onclick=()=>pick(Number(b.dataset.choice))
    onKey=e=>{
      const k=['Digit1','Digit2','Numpad1','Numpad2'].indexOf(e.code)%2
      if(k<0)return false
      if(!e.repeat)pick(k)
      return true
    }
  }
  window.addEventListener('keydown',e=>{
    if(!onKey||root.hidden)return
    // Taken before game.js sees it, so Esc skips a scene instead of leaving the story.
    if(onKey(e)){e.preventDefault();e.stopPropagation()}
  },true)
  // again: carry on from the last stop made in a drive (missionbeats.js checkpoint), past the intro.
  function play(again=false){
    const base=stages[selected],cur=activeFlags()
    // A save from before the choices existed is asked here, before the first chapter that depends on one.
    const missing=!whatIf&&needs(base).find(k=>!flags[k])
    if(missing)return choose(missing,()=>play(again))
    const s=resolve(base,cur)
    const begin=()=>{
      sprintRun=null;fightRun=null
      setState({flags:cur,tone:nature(tones),rating:rating()})
      resume(again)
      if(s.foe)fight(s)
      else if(s.roam){hide();roam(s.roam,s.vehicle??null)}
      // The chapter itself is handed over as well, so the driver can name it in a voice line. It is the
      // chapter object from stages, unresolved: game.js compares it with the last one for the epilogue.
      // The KSS raids the first race (saga.js court): a bust there goes to court.
      else{hide();race(s.track,s.police??(base.id===court.from?court.raid:0),s.pace,base)}
    }
    if(again)return begin()
    const opening=acts.find(a=>a.from===selected)
    const said=[...(s.intro??[])]
    if(replies[s.id])said.splice(replies[s.id].at,0,{id:s.id,reply:replies[s.id]})
    const lines=said.filter(l=>l.reply||shown(l,cur))
    scene(opening?[{act:opening},...lines]:lines,begin,s)
  }
  // ---- the court (saga.js court): a bust at the first race goes before the magistrate ----------------
  // One cut scene: in 3D with cutscene.js where it can (WebGL, the sets, and for a 'world' scene the
  // game's view), else the same lines over the skyline.
  async function cutscene(sc,s){
    const colours=Object.fromEntries(Object.entries(cast).map(([k,c])=>[k,c.colour]))
    const onLine=voice?step=>{try{return voice(step?.id??null)}catch{return undefined}}:null
    try{
      const host=sc.set==='world'?world?.():null
      if(sc.set==='world'&&!host?.scene)throw Error('no world view')
      const {playCutscene}=await import('./cutscene.js')
      hide()
      screen='cutscene'
      const run=playCutscene({...sc,...(host??{}),root:document.body,colours,onLine})
      await run.done
      return
    }catch{}
    if(voice)try{voice(null)}catch{}
    await new Promise(done=>scene(sc.lines,done,{...s,title:sc.title?.title??s.title}))
  }
  // The deal, asked like a story choice: 1 or 2. Resolves with the option's value.
  function deal(s,dealDef=court.deal){
    return new Promise(answer=>{
      const c=dealDef
      display(`<div class="sk-shadow sk-dark"></div>${portrait(progress)}
        <div class="sk-choice"><label><em></em>The deal &nbsp; • &nbsp; ${escape(s.title)}</label>
          <h2>${escape(c.prompt)}</h2>
          ${c.options.map((o,k)=>`<button data-choice="${k}"><span>${k+1}</span><div>${escape(o.label)}<small>${escape(o.hint)}</small></div></button>`).join('')}
          <p class="sk-note">Taken, it opens the blue side: KSS jobs instead of a sentence. It is kept with your save.</p>
        </div>`)
      screen='choice'
      let made=false
      const pick=k=>{
        const o=c.options[k]
        if(!o||made)return
        made=true
        answer(o.value)
      }
      for(const b of root.querySelectorAll('[data-choice]'))b.onclick=()=>pick(Number(b.dataset.choice))
      onKey=e=>{
        const k=['Digit1','Digit2','Numpad1','Numpad2'].indexOf(e.code)%2
        if(k<0)return false
        if(!e.repeat)pick(k)
        return true
      }
    })
  }
  async function runProbation(prob){
    const s=stages.find(x=>x.id==='homecoming')??stages[0]
    const play1=async id=>{const sc=sceneOf(id,{rating:rating(),captain:true});if(sc)await cutscene(sc,s)}
    await play1(prob.scene)
    const o=probationOutcome(await deal(s,prob.deal))
    if(o){
      await play1(o.scene)
      if(o.join)blueside.join('probation')
      display(`<div class="sk-shadow"></div>${portrait(progress)}
        <div class="sk-card">
        <label><em></em>KSS Central &nbsp; • &nbsp; Captain Mokoena</label>
        <h2>${o.join?'Probation signed':'Independent'}</h2>
        <p>${escape(o.result)}</p>
        <button class="sk-primary" id="sk-chapters">Back to Story &nbsp; ›</button></div>`)
      screen='result'
      find('chapters').onclick=menu
    }
  }
  // Mokoena is a captain from Act II, or once the blue side has made Kestrel.
  const captain=()=>progress>=(acts.find(a=>a.n===2)?.from??Infinity)||(blueside.summary().rank??0)>=3
  async function trial(base,s,kase){
    const play1=async id=>{const sc=sceneOf(id,{rating:rating(),captain:captain()});if(sc)await cutscene(sc,s)}
    for(const id of kase.scenes)await play1(id)
    let result=court.result[kase.verdict]??''
    let verdict=kase.verdict
    if(kase.deal){
      const o=dealOutcome(await deal(s))
      if(o){
        await play1(o.scene)
        if(o.join)blueside.join('court')
        else{
          blueside.refuse()
          verdict='refused'
          if(o.fine)wallet.fine(o.fine,'Court fine')
        }
        result=o.result
      }
    }else if(kase.fine)wallet.fine(kase.fine,'Court fine')
    blueside.hearing(verdict)
    display(`<div class="sk-shadow"></div>${portrait(progress)}
      <div class="sk-card">
      <label><em></em>Magistrate's court &nbsp; • &nbsp; ${escape(s.title)}</label>
      <h2>${kase.verdict==='deal'?'The deal':'The verdict'}</h2>
      <p>${escape(result)}</p>
      <div class="sk-goal"><label>Checkpoint</label><b>No chapter progress lost</b></div>
      <button class="sk-primary" id="sk-next">Retry &nbsp; ›</button>
      <button id="sk-chapters">Chapters</button></div>`)
    screen='result'
    find('next').onclick=()=>play()
    find('chapters').onclick=menu
  }
  // bust (game.js): { busted, stars, top, world } when the chapter was lost to a bust.
  function finish(won,seconds,bust=null){
    const base=stages[selected]
    if(!base)return open()
    const s=resolve(base,flags)
    quit()
    const run=s.roam?collect(s.roam):null
    if(!won&&bust?.busted){
      let kase=null
      try{kase=courtCase({chapter:base.id,...bust,record:blueside.summary()})}catch{}
      if(kase){trial(base,s,kase).catch(()=>open());return}
    }
    const replay=wallet.paid('story:'+s.id)
    if(won){
      if(selected===progress){
        progress++
        try{store.setItem(storageKey,String(progress))}catch{saveError=true}
      }
      wallet.award('story:'+s.id,s.prize||0,'Story · '+s.title)
      // The first win of a chapter is talked about on the street (reputation.js). A replay is not.
      if(!replay)try{createReputation(store).note('chapter',{id:s.id})}catch{}
    }
    // The side goal of a drive, sprint or showdown, paid once with a Gold Star stamp.
    const sb=won&&s.track!==undefined?sprintBonus(s.id):null
    const fb=won&&s.foe?showdownBonus(s.foe):null
    const side=won?(run?.bonus??(sb?{label:sb.label,pay:sb.pay,kept:!!sb.keep(sprintRun??{hits:0,halfLead:0,minLead:0})}:fb?{label:fb.label,pay:fb.pay,kept:!!fb.keep(fightRun??{})}:null)):null
    const first=!!side?.kept&&wallet.award('bonus:'+s.id,side.pay,'Side goal · '+s.title)
    const fail=won?null:s.foe?foes[s.foe]?.fail:s.roam?run?.line:sprints[s.id]?.fail[bust?.busted?'bust':'time']
    const from=won||!s.roam?null:checkpoint(s.roam)
    const time=Number.isFinite(seconds)?' • '+Number(seconds).toFixed(2)+' s':''
    const caption=s.foe?'Showdown • '+s.foe:s.roam?'Free roam • '+s.short+time:tracks[s.track].name+time
    const opened=acts.find(a=>a.from===selected+1)
    const gain=won?(replay?'Already collected':(s.prize?money(s.prize)+'  +  ':'')+s.reward)+(opened?'  •  Act '+roman(opened.n)+' unlocked':''):'No progress lost'
    const hint=s.foe?'Block an attack, feint against a guard and strike when your rival is open. Three quick answers in a row make the next strike count double.'
      :chase(s)?'Break the line of sight: side streets, tunnels and bridges. The stars only fall while nobody can see you. Press R to recover to the road.'
      :s.roam?'Follow the gold route on the map. Side streets break a unit’s line of sight. Press R to recover to the road.'
      :s.police?'Steer around the KSS units and keep moving. Stopping beside one gets you pulled over.'
      :'Brake before tight corners and hold Shift on the straights. You can also change your build in the garage.'
    const card=()=>{
      display(`<div class="sk-shadow"></div>${portrait(progress)}
        <div class="sk-card">
        <label><em></em>${escape(caption)}</label>
        <h2>${won?'Chapter won':'Try again'}</h2>
        <p>${escape(won?s.result:hint)}</p>
        ${fail?`<div class="sk-quote">“${escape(spoken(fail,rating()))}”<small>— ${escape(fail[0]==='gogo'?'Gogo':fail[0]??'')}</small></div>`:''}
        ${side?`<div class="sk-quote">${side.kept?'★ ':'✕ '}${escape(side.label)}<small>${side.kept?(first?'Side goal kept  +'+money(side.pay):'Side goal kept • Already collected'):'Side goal missed. Replay the chapter to try for it again.'}</small></div>`:''}
        <div class="sk-goal"><label>${won?'Unlocked':'Checkpoint'}</label><b>${escape(from?from.name:gain)}</b></div>
        ${won?'<p class="sk-earned">'+escape(['In free roam: '+earned(s.id),base.choice&&flags[base.choice]?leftBy(base.choice,flags[base.choice]):''].filter(Boolean).join(' '))+'</p>':''}
        <button class="sk-primary" id="sk-next">${won?progress===stages.length?'Epilogue':'Next chapter':from?'Carry on':'Retry'} &nbsp; ›</button>
        ${from?'<button id="sk-restart">From the start</button>':''}
        <button id="sk-chapters">Chapters</button></div>`)
      screen='result'
      find('next').onclick=won?open:()=>play(!!from)
      if(find('restart'))find('restart').onclick=()=>play()
      find('chapters').onclick=menu
    }
    if(!won)return card()
    // A won chapter plays its outro, then asks its choice if it has one not yet made, then shows the card.
    const cur=activeFlags()
    const after=()=>!whatIf&&base.choice&&!flags[base.choice]?choose(base.choice,card):card()
    scene((s.outro??[]).filter(l=>shown(l,cur)),after,s)
  }
  const moves=['Strike','Block','Feint']
  window.addEventListener('keydown',e=>{
    if(!action||e.repeat)return
    const index=['KeyJ','KeyK','KeyL'].indexOf(e.code)
    if(index<0)return
    e.preventDefault()
    action(index)
  })
  // A showdown. Each of the 4 bosses brings a signature mechanic (bossStep). Supports post-story Fight Club Rematch.
  function fight(s,{rematch=false}={}){
    const boss=s.hits>3,them=foes[s.foe]??{},sig=bossSignature(s.foe)
    const pick=list=>list?.length?list[Math.floor(Math.random()*list.length)]:null
    const health=(name,id)=>`<div class="sk-health"><strong>${name}</strong><div><div id="sk-${id}"></div></div></div>`
    display(`<div class="sk-duel">
      <div class="sk-stats">${health('Sbu','hp')}<strong>VS</strong>${health(s.foe+(rematch?' (Rematch)':''),'foe')}</div>
      <div id="sk-arena">${fighter(false)}${fighter(true,boss)}</div>
      <div class="sk-command"><small id="sk-hint"></small><strong id="sk-move" aria-live="polite"></strong>
        <div><div id="sk-time"></div></div>
        <p class="mb-fight-line" id="sk-said" aria-live="polite"></p><span class="mb-combo" id="sk-combo"></span></div>
      <div class="sk-buttons">${moves.map((move,i)=>`<button data-move="${i}"><span>${'JKL'[i]}</span>
        <div>${move}<small>${['When open','Against attack','Against guard'][i]}</small></div></button>`).join('')}</div>
    </div>`)
    const buttons=Array.from(root.querySelectorAll('[data-move]'))
    screen='fight'
    const arena=find('arena'),hint=find('hint'),move=find('move'),timer=find('time'),said=find('said'),chain=find('combo')
    let hp=5,foe=s.hits,expected=-1,duration=1900,remain=duration,last=performance.now(),turn=0,opening=false
    let combo=0,floored=false,rising=false,halved=false,lowered=false,talked=0
    let hitsTaken=0,baited=false,staggers=0,doublePending=false,armourBlocks=0,stepInfo=null
    function endRematch(won){
      const pay=won?(REMATCH_PAY[s.foe]??15000):0
      if(pay)wallet.earn(pay,'Fight Club Rematch · '+s.foe)
      display(`<div class="sk-shadow"></div>${portrait(progress)}
        <div class="sk-card">
        <label><em></em>Fight Club Rematch &nbsp; • &nbsp; ${escape(s.foe)}</label>
        <h2>${won?'Rematch won':'Knocked out'}</h2>
        <p>${escape(won?'You read '+s.foe+'’s '+ (sig?.name??'moves') +' clean. '+money(pay)+' from the ring.':'Shake it off and step back into the ring whenever you want.')}</p>
        <button class="sk-primary" id="sk-again">Fight again &nbsp; ›</button>
        <button id="sk-chapters">Chapters</button></div>`)
      screen='result'
      find('again').onclick=()=>fight(s,{rematch:true})
      find('chapters').onclick=menu
    }
    function say(line){
      if(!line)return
      talked=turn
      said.innerHTML='<b>'+escape(line[0])+'</b> &nbsp;'+escape(spoken(line,rating()))
    }
    function setCue(line,prompt,ms){
      hint.textContent=line
      move.textContent=prompt
      duration=remain=ms
      buttons.forEach((btn,i)=>btn.classList.toggle('sk-cue',i===expected))
    }
    const bars=()=>{
      find('hp').style.width=hp*20+'%'
      find('foe').style.width=foe*100/s.hits+'%'
      chain.textContent=combo>=COMBO?'★ NEXT STRIKE COUNTS DOUBLE':'●'.repeat(combo)
    }
    setCue(sig?sig.name+': '+sig.desc:'Match the gold prompt','Get ready',1900)
    say(them.start)
    function advance(){
      if(foe===0){fightRun={hitsTaken,baited,floored,staggers};return rematch?endRematch(true):finish(true)}
      if(hp===0){
        if(floored){fightRun={hitsTaken,baited,floored,staggers};return rematch?endRematch(false):finish(false)}
        // On the floor, once: get up in time and the fight goes on.
        floored=rising=true
        expected=1
        doublePending=false;armourBlocks=0;stepInfo=null
        arena.className='hit'
        setCue('Sbu is down','Get up  /  K',2200)
        say(them.down)
        return
      }
      stepInfo=bossStep(s.foe,{turn,opening,doublePending,armourBlocks,hits:s.hits,foe})
      expected=stepInfo.expected
      if(!opening&&!doublePending&&armourBlocks===0)turn++
      arena.className=expected===-2?'guard':['open','attack','guard'][expected]
      if(turn-talked>3)said.textContent=''
      const cueText=stepInfo.cue??pick([them.open,them.attack,them.guard][expected])??s.foe+[' is open',' attacks',' guards'][expected]
      setCue(cueText,stepInfo.prompt,stepInfo.ms)
    }
    action=index=>{
      if(expected===-1)return
      const quick=remain/duration>=1-QUICK
      if(rising){
        const success=index===expected
        rising=false
        expected=-1
        opening=false
        if(success)hp=2
        arena.className=success?'block':'hit'
        bars()
        setCue('',success?'Back up':'Stay down',success?700:900)
        return
      }
      // Chrome's bribe-feint trap: doing nothing until timeout wins the exchange; clicking gets punished!
      if(expected===-2){
        if(index===-1){
          opening=true
          combo=Math.min(COMBO,combo+1)
          arena.className='feint'
          expected=-1
          setCue('Ignored the envelope — Chrome is wide open!','Clean read',520)
        }else{
          baited=true;hitsTaken++;hp--;combo=0;opening=false
          arena.className='hit'
          say(them.hit)
          bars()
          expected=-1
          setCue('You fell for Chrome’s bribe feint!','Baited',620)
        }
        return
      }
      const success=index===expected
      let outcome
      if(success){
        if(s.foe==='Fuse'&&index===1&&!doublePending&&turn>=1){
          doublePending=true
          opening=false
          combo=quick?Math.min(COMBO,combo+1):Math.min(combo,COMBO-1)
          arena.className='block'
          bars();expected=-1
          setCue('First swing blocked — watch the second!','Quick block',360)
          return
        }
        if(doublePending){doublePending=false;opening=true}
        else if(stepInfo?.armourCharge&&index===1){
          armourBlocks++
          if(armourBlocks<2){
            opening=false
            combo=quick?Math.min(COMBO,combo+1):Math.min(combo,COMBO-1)
            arena.className='block'
            bars();expected=-1
            setCue('Armour shook — one more block to stagger!','Brace again',420)
            return
          }
          armourBlocks=0;staggers++;opening=true
        }else{
          opening=index!==0
        }
        const big=index===0&&(combo>=COMBO||stepInfo?.oilWindow)
        if(index===0){
          foe=Math.max(0,foe-(big?2:1))
          if(combo>=COMBO)combo=0
          if(foe===1&&!lowered){lowered=true;say(them.low)}
          else if(foe>1&&foe<=s.hits/2&&!halved){halved=true;say(them.half)}
        }
        if(!big)combo=quick?Math.min(COMBO,combo+1):Math.min(combo,COMBO-1)
        arena.className=['strike','block','feint'][index]
        outcome=big?(stepInfo?.oilWindow?'Oil-slip double hit!':'Double hit'):(quick?['Clean hit','Blocked','Guard broken']:['Hit','Just blocked','Guard broken'])[index]
      }else{
        hitsTaken++;hp--;combo=0;doublePending=false;armourBlocks=0;opening=false
        arena.className='hit'
        outcome=index===-1?'Too slow':'Wrong move'
        if(hp===3||hp===1)say(them.hit)
      }
      bars()
      expected=-1
      setCue(!foe?'Round over':'',outcome,foe===0||hp===0?900:540)
    }
    buttons.forEach((btn,i)=>btn.onclick=()=>action(i))
    function tick(now){
      if(!document.hidden)remain-=Math.max(0,Math.min(now-last,80))
      last=now
      if(remain<=0)expected===-1?advance():action(-1)
      if(!action)return
      timer.style.transform='scaleX('+remain/duration+')'
      frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
  }
  // Read-only state for the scripted browser checks (tests/play.py).
  window.kassieStory=()=>({progress,selected,total:stages.length,id:stages[selected]?.id??null,act:stages[selected]?.act??null,flags:{...activeFlags()},whatIf:whatIf?{...whatIf}:null,screen,reply:!!find('replies')&&!find('replies').hidden,line:scenePos,lines:sceneLen})
  return { open, finish, hide, during, get progress(){return progress}, setWhatIf(v){whatIf=v?{...v}:null}, get whatIf(){return whatIf} }
}
