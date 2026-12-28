import { OWN_COLOUR,paints, lights } from './model.js'

const colours = ['#070c13', '#fbae19', '#ef362b', '#0269b0', '#009858']
const join = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
const plate = (x, y) => `<g transform="translate(${x} ${y}) skewY(6)">
 <rect width="107" height="25" rx="3" fill="#111526"/>
 <rect x="3" y="3" width="101" height="19" rx="1" fill="#eef5ff"/>
 <text x="54" y="18" fill="#13366b" text-anchor="middle" font-family="Barlow,sans-serif" font-size="17" font-weight="600" letter-spacing="1.4">KX 24 FT GP</text></g>`

function taxi(b, p, wheel) {
  const patrol=b.vehicle===5
  const ribbons = colours
    .map(
      (v, i) =>
        `<path d="M333 215L457 201C547 191 567 274 671 250L899 184" transform="translate(0 ${(i - 2) * 6})" fill="none" stroke="${v}" stroke-width="6.5"/>`,
    )
    .join('')
  const sideGraphics = [
    '',
    ribbons + '<path d="M552 215l-26-27 79 47 70-6-56 16z" fill="#fff" opacity=".87"/>',
    '<path d="M541 297L639 202L670 198L598 282ZM614 278L680 195L702 192L650 269Z" fill="#141e2d"/><text font-family="Barlow" font-weight="800" font-style="italic" transform="translate(697 257) skewY(-11)" font-size="71" fill="#151927">07</text>',
    '<path fill="#121a2e" d="M342 207L915 154V167L342 225ZM343 231L914 171V177L342 242Z"/>',
  ][b.graphics] ?? ''
  return `
  <defs>
   <path id="bus" d="M41 294L42 190L65 79Q69 51 101 48L308 46L715 22Q757 18 778 47L861 132L903 151L928 184L935 248L885 263C890 143 776 154 772 283L538 339C555 179 380 213 393 365L328 382L55 343Z"/>
   <clipPath id="side"><path d="M338 199L906 149L916 192L887 201C870 159 795 158 773 243L681 267L543 300Q528 186 398 249L337 244Z"/></clipPath>
   <linearGradient id="body" x1="0" x2=".29" y2="1">
    <stop stop-color="#fff" stop-opacity=".9"/><stop offset=".07" stop-color="#fff" stop-opacity=".08"/>
    <stop offset=".45" stop-color="#b4ddee" stop-opacity=".25"/><stop offset=".67" stop-color="#355478" stop-opacity=".13"/>
    <stop offset=".85" stop-color="#12233a" stop-opacity=".58"/><stop offset=".93" stop-color="#355478" stop-opacity=".18"/>
    <stop offset=".97" stop-color="#558fb2" stop-opacity=".5"/><stop offset="1" stop-color="#162233" stop-opacity=".95"/>
   </linearGradient>
   <linearGradient id="windows" x1=".14" y1="0" x2=".2" y2="1">
    <stop stop-color="#506377"/><stop offset=".11" stop-color="#354459"/><stop offset=".36" stop-color="#222c3d"/>
    <stop offset=".66" stop-color="#0a1728"/><stop offset="1" stop-color="#020916"/>
   </linearGradient>
   <path id="back" d="M83 99L291 104Q305 104 306 119L314 192Q314 204 304 204L64 188L73 113Q74 99 83 99Z"/>
  </defs>
  ${wheel(466, 315, 0.768, 0.93)}${wheel(832, 243, 0.594, 0.75)}
  <use href="#bus" fill="${p}"/><use href="#bus" fill="url(#body)"/>
  <path d="M71 64L320 60L343 197L330 381L54 342L42 304L43 185Z" fill="#07142c" opacity=".24"/>
  <path d="M78 58Q83 49 112 49L306 47 719 23 751 28 321 61Z" fill="white" opacity=".55"/>
  <path d="M327 65L314 53L732 29L757 41Z" fill="#152133" opacity=".25"/>
  <path d="M50 319L72 90 299 98 321 190 314 351 54 323Z" fill="none" stroke="#263244" opacity=".6" stroke-width="2"/>
  <use href="#back" fill="url(#windows)" stroke="#10111c" stroke-width="6"/>
  <path d="M77 106L266 107L185 127L72 130Z" fill="#b5d5e9" opacity=".18"/>
  ${join(5, (i) => `<path d="M70 ${139 + i * 9} l239 11" stroke="#b1d3f0" opacity=".17"/>`)}
  <g transform="translate(115 116) skewY(2)">
    <rect width="140" height="35" rx="3" fill="#06090f" stroke="#5e6771" stroke-width="2"/>
    <text font-family="Barlow" font-size="29" font-weight="600" fill="#ffcc35" x="70" y="27" text-anchor="middle" letter-spacing="3">${patrol?'★ KSS ★':'SOWETO'}</text>
  </g>
  <path d="M166 194L234 181L285 184 285 179 176 174 173 179 212 180 165 188Z" fill="#050915" stroke="#394657" stroke-width="1"/>
  <path d="M59 204L318 220 318 229 57 212Z" fill="#ffc414"/>
  <path d="M88 226L286 241 284 248 88 233Z" fill="#f6fcff" opacity=".61"/>
  <path d="M112 243L264 256 256 306 115 291Z" fill="#243345" opacity=".48"/>
  <path d="M106 242L271 255 262 264 113 251Z" fill="url(#rim)" stroke="#0f1a27"/>
  ${plate(134, 257)}
  <path d="M165 230l7-8 29 2-6 8z" fill="#151e2c" stroke="#f6f8ff"/>
  <g transform="matrix(1 .09 0 1 43 222)">
   ${[0, 245]
     .map(
       (x) => `<g transform="translate(${x} 0)">
    <rect width="39" height="78" rx="6" fill="#200b1b"/>
    <rect width="31" x="4" height="42" y="4" fill="#ff1427" filter="url(#bloom)"/>
    <rect width="31" x="4" height="32" y="4" rx="3" fill="#ff1427" stroke="#ffbeb6" stroke-width="2"/>
    <path d="M6 13H33M6 25H33" stroke="#aa071a" stroke-width="4"/>
    <path d="M4 42H35V53H4Z" fill="#ffe9d8"/><path d="M4 59H35V73H4Z" fill="#dc122b"/>
   </g>`,
     )
     .join('')}
  </g>
  <path d="M40 301L329 331 339 375 327 382 41 344Z" fill="url(#shade)"/>
  <path d="M46 300L331 331 331 340 45 307Z" fill="#1a2335"/>
  <path d="M41 329L329 365 336 381 52 346Z" fill="#081023"/>
  <path d="M69 327L113 331 113 339 69 334ZM254 348L300 353 300 360 254 355Z" fill="#ff2c33"/>
  <ellipse cx="284" cy="367" rx="19" ry="9" stroke="url(#rim)" stroke-width="4" fill="#0a101e"/>
  <path d="M326 64L752 38Q767 40 775 52L855 135 870 148 348 198Z" fill="#070d17"/>
  <path d="M339 72L740 49L751 145 353 184Z" fill="url(#windows)"/>
  <path d="M350 73L730 52 701 64 364 111Z" fill="#9ec2e5" opacity=".21"/>
  <path d="M370 147L513 64 589 60 438 131ZM599 148L716 52 734 53 737 65Z" fill="#9ec2e5" opacity=".08"/>
  <path d="M347 119L743 86M352 171L748 133" stroke="#45546b" stroke-width="2"/>
  <path d="M463 61L474 179M590 57L597 168M666 51L674 164" stroke="#060d17" stroke-width="11"/>
  <path d="M408 73L416 184M531 68L539 173" stroke="#060e17" stroke-width="5"/>
  <path d="M747 48L760 48 837 130 757 142Z" fill="url(#windows)"/>
  <path d="M766 50L840 129 818 131 754 64Z" fill="#a5d4f7" opacity=".22"/>
  <path d="M746 45L752 152 741 152 732 46Z" fill="${p}"/>
  <path d="M335 61L752 35 764 40 337 66ZM345 191L870 144 853 151 344 198Z" fill="#fff" opacity=".8"/>
  <path d="M343 211L898 152" stroke="#ffca15" stroke-width="8"/>
  <g clip-path="url(#side)">${sideGraphics}</g>
  <path d="M397 314Q402 234 473 232Q540 225 542 306L535 291Q520 225 469 242Q421 241 397 314ZM769 268C781 146 905 153 888 256L879 250C874 164 796 174 769 268Z" fill="${p}"/>
  <path d="M397 285Q418 218 485 232M791 211Q822 174 861 190" fill="none" stroke="#fff" stroke-opacity=".62" stroke-width="3"/>
  <path d="M334 205L331 352 389 339M584 58L596 276 734 247 736 172 729 44M746 44L754 171 748 245 772 237 792 200 834 168 834 153" stroke="#1a2436" stroke-width="1.8" fill="none" opacity=".9"/>
  <path d="M591 56L597 161 608 161 601 55Z" fill="${p}"/>
  <path d="M525 185L726 167 721 172 525 191ZM689 181L717 178 717 187 689 190ZM758 174L781 172 781 179 758 181Z" fill="#0d1320"/>
  <path d="M538 309L771 253 767 283 536 345Z" fill="${p}"/>
  <path d="M537 331L765 275 773 284 536 347ZM337 353L391 343 395 366 333 383Z" fill="#111626"/>
  <path d="M541 326L760 272M540 319L761 266" stroke="white" stroke-width="2" opacity=".6"/>
  <path d="M812 142L823 108 846 104 856 135 846 145Z" fill="#0b101d"/>
  <path d="M823 110L845 105 849 119 818 124Z" fill="${p}"/>
  <path d="M878 159L914 165 925 184 893 185Z" fill="#2d4454"/><path d="M887 164L911 168 919 178 895 178Z" fill="#e0ffff"/>
  <path d="M886 249L936 236 940 248 884 265ZM911 205L929 198 933 218 912 223Z" fill="#0a1220"/>
  <path d="M298 48L321 61 327 94 306 96Z" fill="white" opacity=".45"/>
  ${(b.wing === 2 || b.wing === 4) ? '<path d="M45 63L84 45L297 47 353 62 328 89 50 78Z" fill="#101928"/><path d="M46 64L319 73 352 63 320 79Z" fill="#7f93a7"/><path d="M312 68L355 59 343 87 316 96Z" fill="#0b111d"/>' : b.wing ? '<path d="M57 69L324 72 313 88 61 83Z" fill="#101928"/>' : ''}
  <path d="M133 91L240 93" stroke="#ea2825" stroke-width="5"/>
  ${patrol?`<path fill="#102654" d="M58 203L314 218V230L57 214ZM342 204L778 160L757 187L342 231Z"/>
   <path d="M341 222L766 176M58 208L317 224" stroke="#ffce29" stroke-width="5"/>
   ${kssBadge(568,219,'PATROL',.98)}
   ${roofBar(362,20,-3)}
  `:`<g transform="translate(425 25) skewY(-4)"><path d="M-8 23L2-5H104L119 22Z" fill="#111a27"/><path d="M-4 19L4-2H102L111 19Z" fill="#ffc939"/>
  <text x="55" y="16" font-family="Barlow" font-size="20" font-weight="600" fill="#070917" letter-spacing="3" text-anchor="middle">JOZI</text></g>`}
  `
}

export function garageVehicle(b, wheel) {
  const p = paints[b.paint],
    neon = lights[b.glow]
  return `
  <path d="M22 335L340 408 939 265 694 230Z" fill="black" filter="url(#blur)"/>
  ${b.glow ? `<g fill="${neon}"><path d="M39 353L342 414 939 271 877 245 332 367Z" filter="url(#blur)"/><path d="M60 340L335 393 926 259 839 247 328 375Z" filter="url(#bloom)"/><path d="M90 346L332 384 915 256 335 389Z"/></g>` : ''}
  <path d="M72 318L330 375 920 251 849 149 390 220Z" fill="#060812"/>
  <path d="M69 295L69 339Q71 364 92 364L132 368 156 303Z" fill="url(#tire)"/>
  ${[0,5].includes(b.vehicle) ? taxi(b, p, wheel) : [3,8].includes(b.vehicle)?bakkie(b,p,wheel):hatch(b, p, wheel)}`
}
export function rearVehicle(g, b, x, y, scale, lean, fire, brake) {
  g.save()
  g.translate(x, y)
  g.scale(scale, scale)
  const box = (c, ...args) => {
    g.fillStyle = c
    g.fillRect(...args)
  }
  function halo(x, y, w, h, c) {
    g.save()
    g.translate(x, y)
    g.scale(w, h)
    const l = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    l.addColorStop(0, c)
    l.addColorStop(1, c + '00')
    box(l, -1, -1, 2, 2)
    g.restore()
  }
  const paint = vehiclePaint(b),
    taxi = b.vehicle === 0 || b.vehicle === 5,
    marked = [5,6,8].includes(b.vehicle),
    stealth=b.vehicle===7,
    truck=b.vehicle===3||b.vehicle===8,
    rally=b.vehicle===4
  function polygon(c,...pts){
    g.beginPath()
    g.moveTo(pts[0],pts[1])
    for(let j=2;j<pts.length;j+=2)g.lineTo(pts[j],pts[j+1])
    g.closePath()
    g.fillStyle=c
    g.fill()
  }
  halo(0, -6, 169, 31, '#040511')
  if (b.glow) {
    halo(0, 7, 187, 46, lights[b.glow])
    box(lights[b.glow], -102, -10, 204, 4)
  }
  g.transform(1, lean * 0.024, -lean * 0.09, 1, 0, 0)
  const top = taxi ? -197 : truck?-179:stealth?-136:rally?-158:-153
  for (const s of [-1, 1]) {
    box('#0a0914', s * 92 - 18, -49, 36, 50)
    for (let i = 0; i < 4; i++) box('#222433', s * 92 - 14 + i * 8, -28, 3, 28)
    box('#091323', s * 119 - 19, top + 51, 38, 12)
    box(paint, s * 128 - 10, top + 47, 19, 10)
  }
  g.beginPath()
  g.moveTo(-115, -25)
  g.lineTo(-118, -96)
  if(truck)g.lineTo(-97,-110)
  if(stealth)g.lineTo(-98,-107)
  g.lineTo(taxi ? -103 : stealth?-69:-89, top + 9)
  g.quadraticCurveTo(taxi ? -100 : stealth?-66:-86, top, taxi ? -92 : stealth?-61:-77, top)
  g.lineTo(taxi ? 92 : stealth?61:77, top)
  g.quadraticCurveTo(taxi ? 100 : stealth?66:86, top, taxi ? 103 : stealth?69:89, top + 9)
  if(truck)g.lineTo(97,-110)
  if(stealth)g.lineTo(98,-107)
  g.lineTo(118, -96)
  g.lineTo(115, -25)
  g.closePath()
  g.fillStyle = paint
  g.fill()
  const shade = g.createLinearGradient(0, top, 0, -22)
  shade.addColorStop(0, '#ffffff77')
  shade.addColorStop(0.45, '#070f2405')
  shade.addColorStop(0.75, '#161b355e')
  shade.addColorStop(1, '#202347cc')
  g.fillStyle = shade
  g.fill()
  function title(text, x, y, size, color) {
    g.font = '600 ' + size + 'px Barlow, sans-serif'
    g.fillStyle = color
    g.textAlign = 'center'
    g.fillText(text, x, y)
  }
  const tint = g.createLinearGradient(0, top + 12, 0, -90)
  tint.addColorStop(0, '#445271')
  tint.addColorStop(0.41, '#202139')
  tint.addColorStop(1, '#060c1c')
  g.beginPath()
  g.moveTo(taxi ? -96 : stealth?-69:-85, top + 15)
  g.lineTo(taxi ? 96 : stealth?69:85, top + 15)
  g.lineTo(stealth?92:103, -95)
  g.lineTo(stealth?-92:-103, -95)
  g.closePath()
  g.fillStyle = tint
  g.fill()
  g.lineWidth = 4
  g.strokeStyle = '#101322'
  g.stroke()
  for (let i = 0; i < (stealth?2:5); i++) box('#c7eeff29', -93, -102 - 7 * i, 186, 1)
  if (taxi&&!marked) {
    box('#0e1529', -35, top - 13, 70, 15)
    box('#ffca25', -32, top - 12, 64, 12)
    title('JOZI', 0, top - 1, 13, '#161321')
    box('#050716', -57, -168, 114, 33)
    title('SOWETO', 0, -142, 29, '#ffce38')
    box('#ffc417', -113, -87, 226, 7)
    if (b.graphics === 1) colours.forEach((c, i) => box(c, -116, -87 + i * 2.5, 9, 2.5))
  } else if(truck){
    polygon('#0a101c',-110,-99,-80,-128,80,-128,110,-99)
    for(let j=-6;j<=6;j++) polygon('#344257', j*13,-124,j*17-1,-99,j*17+1,-99)
    box('#0d1525',-88,-163,176,8)
    for(const s of [-1,1]){
     box('#192232',s*84-5,-161,10,52)
     box('#758088',s*84,-161,2,52)
     box('#10192a',s*117-10,-60,20,51)
    }
    box('#0a1321',-118,-103,236,10)
    box('#9badbf',-117,-102,234,2)
    box('#122039',-36,-88,72,11)
    if(!marked)title('4 × 4',0,-132,21,'#e5ebf7')
  } else if(!taxi){
    box('#171829' , -116, -90, 232, 32)
    if(!stealth&&!marked&&!rally)title('GT', -69, -97, 16, '#e5f7ff')
  }
  if (b.graphics === 2) title('07', 70, -103, 27, 'white')
  if (b.graphics === 3) for (const s of [-1, 1]) box('#0c1020', s * 16 - 8, -88, 16, 49)
  if(!truck&&!stealth){
    box('#0d0f1c', -38, -104, 112, 4)
    box('#0d0f1c', -3, -104, 7, 12)
  }
  if(rally){
    polygon('#162235',-38,top,-29,top-14,29,top-14,38,top)
    box('#0a0e19',-26,top-11,52,7)
    polygon('#a4b3c5',-73,-140,77,-99,71,-99,-81,-140)
    polygon('#a4b3c5',73,-140,-77,-99,-71,-99,81,-140)
    box('#f4f6ff',-28,-142,56,38)
    title(b.graphics===2?'07':'41',0,-110,36,'#101a29')
    for(const s of [-1,1]){
      g.save();g.scale(s,1)
      polygon(paint,103,-103,127,-93,133,-54,128,-21,103,-21)
      box('#151b26',105,-42,24,40)
      box('#ff5018',107,-8,22,6)
      g.restore()
    }
  }
  if (b.wing) {
    const wing = (b.wing === 2 || b.wing === 4)
    const wy = (truck?-100:stealth?-89:top) + (wing ? -4 : 4)
    if (wing) for (const s of [-1, 1]) box('#0d0e17', s * 66 - 4, wy, 8, 19)
    const w = wing ? rally?131:119 : taxi||truck ? 104 : 94
    box('#080d1b', -w, wy, w * 2, 8)
    box('#8994aa', -w, wy, w * 2, 1.8)
    if (wing) for (const s of [-1, 1]) box('#080d1b', s * w - 3, wy - 3, 6, 15)
  }
  box(brake ? '#ffc8a4' : '#f83a27', -35, top + 12, 70, 3)
  if(marked || stealth){
    const barY=stealth?-107:top-14
    if(marked){
      box('#0d182f',-68,barY-1,136,16)
      box('#253956',-13,barY,26,11)
      box('#0c264b',-76,-86,152,11)
      for(let i=0;i<10;i++)box(i%2?'#ffc52e':'#79cfff',-73+i*15,-85,12,7)
      const logoY=truck?-149:taxi?-143:-124
      box('#0f2344',-64,logoY-18,128,34)
      title(truck?'KSS  08':taxi?'KSS PATROL':'KSS METRO',0,logoY+8,23,'#ffde4c')
    }
    const phase=Math.sin(performance.now()*.005)
    for(const s of [-1,1]){
      g.save()
      g.globalAlpha=.72+.28*phase*s
      const x=s*(stealth?53:39),width=stealth?25:50
      halo(x,barY,stealth?30:63,stealth?15:40,'#1179ff')
      box('#278eff',x-width/2,barY,width,stealth?5:12)
      box('#bcefff',x-width/2+2,barY+1,width-4,stealth?2:4)
      g.restore()
    }
  }
  box('#252338', -46, -67, 92, 33)
  box('#e6f4ff', -40, -61, 80, 21)
  title('KX 24 FT GP', 0, -45, 17, '#1a315c')
  box('#101522', -117, -35, 234, 6)
  box(paint, -116, -29, 232, 11)
  box('#101622', -111, -18, 222, 7)
  for (const s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    const x0 = taxi||truck ? 85 : 49,
      y0 = taxi||truck ? -75 : stealth?-83:-86,
      w = taxi||truck ? 26 : 65,
      h = taxi||truck ? 37 : stealth?13:24
    box('#210b1b', x0 - 3, y0 - 3, w + 6, h + 6)
    halo(x0 + w * 0.5, y0 + h * 0.5, brake ? 69 : 46, brake ? 54 : 30, '#ff1025')
    box(brake ? '#ffe4bf' : '#ff0d30', x0, y0, w, h)
    box('#ffa788', x0 + 2, y0 + 2, w - 4, 4)
    box('#8e0522', x0 + 2, y0 + 11, w - 4, 3)
    if (taxi||truck) box('#ffe2c8', x0 + 2, y0 + 20, w - 4, 5)
    box((['#adbecf', '#424e65', '#e7ac65', '#161a22', '#e4b93a', '#e8eef5', '#eceef2', '#b86842'][b.finish] ?? '#adbecf'), 66, -25, 24, 13)
    box('#080608', 69, -22, 18, 7)
    if (fire) {
      halo(78, 0, 42, 67, '#35daff')
      for (let i = 0; i < 2; i++) {
        g.beginPath()
        g.moveTo(66 + i * 4, -20)
        g.lineTo(90 - i * 4, -20)
        g.lineTo(80, 42 + Math.random() * 17 - i * 23)
        g.fillStyle = i ? '#ebffff' : '#33beff'
        g.fill()
      }
    }
    g.restore()
  }
  g.restore()
}

function hatch(b, p, wheel) {
  const livery = [
    '',
    '<path d="M530 286L738 229 668 261 726 250 602 305 624 282 530 320Z" fill="#0a1021"/><path d="M552 293L705 245 607 286Z" fill="#effaff"/>',
    '<text x="577" y="440" transform="skewY(-12)" fill="#10192d" font-family="Barlow" font-size="114" font-weight="800" font-style="italic">07</text>',
    '<path d="M496 242L790 198 775 216 512 263ZM516 269L780 220 777 225 520 274Z" fill="#0b1325"/>',
  ][b.graphics] ?? ''
  return `
  <defs>
    <path id="hot" d="M45 293L54 179 115 75Q121 61 153 57L496 40Q556 37 601 58L731 129 863 132 903 150 918 194 926 249 872 265C883 112 751 152 753 297L522 349C529 149 340 190 358 377L39 337Z"/>
    <linearGradient id="hatchGlass" x2="0" y2="1">
     <stop stop-color="#68859e"/><stop offset=".22" stop-color="#354258"/><stop offset=".45" stop-color="#1f2c3e"/>
     <stop offset="1" stop-color="#080f1c"/>
    </linearGradient>
  </defs>
  ${wheel(440, 306, 0.875, 1.024)}${wheel(816, 239, 0.664, 0.833)}
  <use href="#hot" fill="${p}"/><use href="#hot" fill="url(#shade)"/>
  <path d="M124 65L489 40Q546 37 589 55L394 74Z" fill="#fff" opacity=".55"/>
  <path d="M118 85L376 86 346 359 48 318 55 176Z" fill="#160e24" opacity=".32"/>
  <path d="M104 111Q115 86 135 86L358 89Q371 89 367 103L342 198 61 178Z" fill="url(#hatchGlass)" stroke="#0c1420" stroke-width="8"/>
  <path d="M112 102L346 95 94 136Z" fill="white" opacity=".2"/>
  ${join(6, (i) => `<path d="M${97 - i * 5} ${125 + i * 9}l${258 + i * 2} ${8 + i * 2}" stroke="#9ab4d4" opacity=".2"/>`)}
  <path d="M173 184L257 168 308 174 309 169 181 161 179 165 234 168 174 178Z" fill="#080e18" stroke="#53677b"/>
  <path d="M392 82L551 62Q581 57 603 72L709 137 707 150 371 188Z" fill="#101724"/>
  <path d="M405 91L534 74 537 156 384 175ZM553 76L583 73 673 137 555 153Z" fill="url(#hatchGlass)"/>
  <path d="M404 95L530 77 396 120ZM563 77L584 75 663 132 630 126Z" fill="#b0d9f7" opacity=".32"/>
  <path d="M440 85L428 170M600 83L605 147" stroke="#131825" stroke-width="6"/>
  <path d="M595 56L727 128 711 129Z" fill="url(#hatchGlass)"/>
  <path d="M718 135L864 136 885 145 752 150ZM381 188L705 152 373 197Z" fill="#fff" opacity=".75"/>
  <path d="M55 181L341 203 369 189 349 226 47 203Z" fill="${p}"/>
  <path d="M56 185L341 204 359 197 338 210 54 189Z" fill="#fff" opacity=".6"/>
  <path d="M48 213L354 238 343 302 46 273Z" fill="#171a23" stroke="#1e2939" stroke-width="4"/>
  <g transform="matrix(1 .088 0 1 58 222)">
  ${[0, 204]
    .map(
      (x) => `<g transform="translate(${x} 0)">
    <rect width="80" height="44" rx="4" fill="#f61422" filter="url(#bloom)"/>
    <rect width="80" height="44" rx="4" fill="#fe1e34" stroke="#ffc1af" stroke-width="2"/>
    <path d="M0 12H80V17H0ZM0 28H80V32H0Z" fill="#840517"/>
    <path d="M6 18H49V27H6Z" fill="#fbe0cc"/>
    </g>`,
    )
    .join('')}
    <text x="116" y="13" font-family="Barlow" font-size="17" fill="#e8eded" font-weight="600" letter-spacing="2">${b.vehicle===6?'KSS GP':b.vehicle===4?'RALLY':'SPAZA GT'}</text>
  </g>
  ${plate(146, 251)}
  <path d="M42 292L352 325 353 371 38 338Z" fill="#131c2a"/>
  <path d="M40 300L344 335 345 341 40 306Z" fill="#e81b31"/>
  <path d="M42 322L350 360 359 378 46 341Z" fill="#080c15"/>
  ${[246, 294].map((x) => `<ellipse cx="${x}" cy="${x * 0.12 + 316}" rx="18" ry="12" stroke="url(#rim)" stroke-width="4" fill="#080b14"/>`).join('')}
  <path d="M352 314Q372 194 456 205Q527 211 529 310Q506 220 454 220Q381 209 352 314ZM748 271Q756 164 828 162Q870 162 881 223Q860 157 807 180Q767 192 748 271Z" fill="${p}"/>
  <path d="M364 272Q392 201 454 206M765 209Q797 150 849 168" fill="none" stroke="#fff" stroke-opacity=".68" stroke-width="3"/>
  <path d="M463 207L727 164 858 152 729 172Z" fill="#fff" opacity=".6"/>
  <path d="M471 214L762 169 752 184 493 226Z" fill="#151c29"/>
  <path d="M494 218L757 175" stroke="#e81b31" stroke-width="3"/>
  ${livery}
  <path d="M422 180L522 229 538 315 693 273 716 147M539 70L554 167 561 306" fill="none" stroke="#10192c" stroke-opacity=".77" stroke-width="2"/>
  <path d="M456 188L495 183 494 190 457 197ZM566 174L600 170 598 177 565 182Z" fill="#0b111e"/>
  <path d="M523 333L755 274 755 297 522 354Z" fill="#0a1321"/>
  <path d="M531 325L750 269" stroke="#fff" stroke-width="3" opacity=".6"/>
  <path d="M671 153L657 125 677 111 707 112 721 131Z" fill="#0d1121"/>
  <path d="M660 122L678 112 708 113 717 125Z" fill="${p}"/>
  <path d="M867 152L909 158 918 183 884 181Z" fill="#222738"/><path d="M876 157L907 161 911 173 886 173Z" fill="#d2ffff"/>
  <path d="M881 212L924 200 931 251 875 268Z" fill="#0d1523"/><path d="M884 218L925 208 926 213 884 224Z" fill="#e72037"/>
  ${(b.wing === 2 || b.wing === 4) ? '<path d="M121 81L135 38H155L146 85ZM300 94L324 44 347 56 332 99Z" fill="#070d18"/><path d="M64 30L144 20 400 34 367 66 73 47Z" fill="#152133"/><path d="M66 32L366 45 399 34 367 51Z" fill="#859aab"/><path d="M350 39L405 25 393 62 356 73Z" fill="#080e1c"/>' : b.wing ? '<path d="M82 61L391 66 368 93 92 80Z" fill="#101927"/><path d="M84 61L388 66 369 73Z" fill="#a1afc2"/>' : ''}
  <path d="M172 84L286 85" stroke="#f41325" stroke-width="5"/>
  ${b.vehicle===6?`<path d="M354 212L784 149 765 169 344 238ZM57 184L350 206 344 227 54 206Z" fill="#173376"/>
   ${join(12,i=>`<path d="M${363+i*33} ${220-i*5} l15 -2 -2 8 -15 2Z" fill="#ffcb31"/>`)}
   ${kssBadge(560,238,'METRO',.85)}
   ${roofBar(292,27,-3)}
   <g transform="translate(139 112) skewY(3)">
   <rect fill="#0f2351" width="174" height="44"/><text font-size="35" x="87" y="33" text-anchor="middle" fill="#ffda32" font-family="Barlow" font-style="italic" font-weight="800">METRO</text></g>` : ''}
   ${b.vehicle===4?rallyKit(b,p):''}
  `
}

function roofBar(x,y,angle,scale=1) {
  return `<g transform="translate(${x} ${y}) skewY(${angle}) scale(${scale})">
  <path d="M6 19H147L162 25V30H3Z" fill="#080e19"/>
  <path d="M0 2L22-3H146L161 4V20H0Z" fill="#203662" stroke="#081328" stroke-width="3"/>
  <path d="M2 3H159V18H2Z" fill="#1369ff"/>
  <path d="M4 4H58V16H4ZM103 4H155V16H103Z" fill="#40b2ff" filter="url(#bloom)"/>
  <path d="M3 4H54V10H3ZM103 4H156V10H103Z" fill="#dcffff"/>
  <rect x="62" width="36" height="19" fill="#242e42"/>
  ${join(4,i=>`<rect x="${65+i*8}" y="2" width="4" height="14" fill="#090e19"/>`)}</g>`
}
function kssBadge(x,y,unit,ratio=1) {
  return `<g transform="translate(${x} ${y}) skewY(-10) scale(${ratio})" font-family="Barlow, sans-serif" font-style="italic" font-weight="800">
   <path d="M-12 0H193L166 50H-27Z" fill="#132e5f"/>
   <path d="M-13 3H34L5 46H-23Z" fill="#ffd239"/>
   <text x="21" y="39" font-size="46" fill="white">KSS</text>
   <text x="102" y="31" font-size="21" fill="#78e6ff">${unit}</text>
   <path d="M-29 54H170L164 59H-34Z" fill="#ffd239"/>
  </g>`
}
function bakkie(b,p,wheel){
  const patrol = b.vehicle === 8
  const graphic=[
    '',
    '<path d="M497 232L768 170 708 211 748 202 531 302 581 249Z" fill="#101827"/><path d="M538 261L714 192 615 248Z" fill="#ebf4fa"/>',
    '<text transform="translate(576 304) skewY(-12)" font-family="Barlow" font-size="110" font-style="italic" font-weight="800" fill="#0c1826">07</text>',
    '<path d="M493 214L807 155 789 172 505 230ZM518 239L764 186 756 193 522 248Z" fill="#192338"/>'
  ][b.graphics] ?? ''
  return `
  <defs>
   <path id="truck" d="M39 172L265 142L290 54Q294 41 318 40L534 38Q577 36 611 53L739 110 880 119 924 152 932 226 900 252C910 97 736 155 750 283L525 338C540 128 323 194 347 367L46 326 32 279Z"/>
   <linearGradient id="truckPaint" x1="0" y1="0" x2=".15" y2="1">
   <stop stop-color="#fff" stop-opacity=".7"/><stop offset=".23" stop-color="#5f80a3" stop-opacity=".3"/><stop offset=".46" stop-color="#fffff8" stop-opacity=".05"/><stop offset=".52" stop-color="#fcffff" stop-opacity=".9"/><stop offset=".55" stop-color="#273a50" stop-opacity=".05"/><stop offset=".82" stop-color="#0a1c32" stop-opacity=".66"/><stop offset="1" stop-color="#76a7c3" stop-opacity=".6"/>
   </linearGradient>
  </defs>
  ${wheel(436,304,.94,1.063)}${wheel(826,234,.723,.829)}
  <path d="M366 305L379 390 401 386 398 329M758 244L772 305 794 295 784 247" fill="#0f1218"/>
  <use href="#truck" fill="${p}"/><use href="#truck" fill="url(#truckPaint)"/>
  <path d="M294 47L484 37 582 41 530 53 300 57Z" fill="#fff" opacity=".75"/>
  <path d="M291 61L502 64 499 140 274 148Z" fill="url(#glass)" stroke="#111729" stroke-width="7"/>
  <path d="M303 67L491 69 296 97Z" fill="#a9d1ed" opacity=".3"/>
  <path d="M356 65V138M428 64V138" stroke="#0b1021" stroke-width="6"/>
  <path d="M530 64Q567 44 605 61L727 117 723 126 529 150Z" fill="url(#glass)" stroke="#0e1724" stroke-width="8"/>
  <path d="M541 71Q569 54 598 66L661 94 547 89Z" fill="#a5c7e1" opacity=".29"/>
  <path d="M590 61L601 140M611 70L619 137" stroke="#0a1021" stroke-width="9"/>
  <path d="M612 51L740 110 721 109Z" fill="#24344d"/>
  <path d="M528 158L727 132 860 125 738 138Z" fill="#efffff" opacity=".79"/>
  <path d="M39 170L270 135 520 146 334 191Z" fill="#080e18" stroke="#19283a" stroke-width="8"/>
  ${join(9,i=>`<path d="M${62+i*29} ${168+i*2}l${215-5*i} -33" stroke="#243349" stroke-width="3"/>`)}
  <path d="M52 166L262 136 280 139 81 168Z" fill="#78808f"/>
  <path d="M249 142L274 66Q280 53 301 53L474 57Q499 58 502 76L512 148M500 80L384 173M264 96L182 143" fill="none" stroke="#09101e" stroke-width="17" stroke-linejoin="round"/>
  <path d="M246 136L271 61 291 50 472 54M502 83L384 175" fill="none" stroke="#c8d9e2" stroke-width="3"/>
  <path d="M316 56L422 58" stroke="#ff4145" stroke-width="7"/>
  <path d="M36 166L332 188 338 364 47 324 31 289Z" fill="${p}"/>
  <path d="M36 166L332 188 338 364 47 324 31 289Z" fill="#142336" opacity=".29"/>
  <path d="M35 165L331 185 516 143 518 155 335 201 34 178Z" fill="#0a1322"/>
  <path d="M36 167L334 189 493 151" stroke="#93a1ad" fill="none" stroke-width="2"/>
  <path d="M84 184L283 200 282 304 83 282Z" fill="url(#shade)" stroke="#242d42" stroke-width="2"/>
  <path d="M137 194L228 201 223 222 142 215Z" fill="#0e1724"/><path d="M150 203L214 207" stroke="#6d8199" stroke-width="5"/>
  <path d="M98 228L271 241 262 277 106 262Z" fill="#0b1223" opacity=".67"/>
  <text transform="translate(119 254) skewY(5)" fill="white" font-family="Barlow" font-weight="800" font-style="italic" font-size="26" letter-spacing="5">${patrol?'KSS  08':'4 × 4'}</text>
  ${[39,285].map((x,i)=>`<g transform="translate(${x} ${185+i*22}) skewY(6)">
    <rect width="44" height="94" rx="8" fill="#1b1321"/>
    <rect x="6" y="6" width="32" height="79" rx="4" fill="#e41a29"/>
    <path d="M11 33V15H32V32M10 56V78H32V56" fill="none" stroke="#ffba9f" stroke-width="5"/>
    <rect x="6" y="40" width="32" height="11" fill="#fff5e8"/>
   </g>`).join('')}
  <path d="M28 279L340 315 349 364 34 325Z" fill="#111a27"/>
  <path d="M37 286L98 293 113 326 43 316ZM263 313L334 322 333 352 250 341Z" fill="#506170"/>
  ${plate(132,303)}
  <path d="M349 354L334 280 362 216 405 190 472 189 519 225 537 308 521 339Q519 207 444 212Q358 215 349 354ZM749 275Q742 159 824 145Q900 133 910 213L896 240Q873 143 819 166Q767 175 749 275Z" fill="#111a27" stroke="#445469" stroke-width="3"/>
  <path d="M340 269L369 217 412 197 469 196 506 225M756 213L783 169 822 151 868 152" fill="none" stroke="#5c687a" stroke-width="4"/>
  ${join(6,i=>`<circle cx="${432-85*Math.cos(i*.57)}" cy="${290-88*Math.sin(i*.57)}" r="3" fill="#aab8c7"/>`)}
  <path d="M523 310L755 253 757 285 524 342Z" fill="#111927"/>
  <path d="M531 325L753 270" stroke="#8e9fac" stroke-width="6"/>
  <path d="M494 196L749 155 717 257 539 298Z" fill="${p}" opacity=".4"/>
  ${graphic}
  ${patrol?kssBadge(551,219,'PATROL',.94):''}
  <path d="M524 75V214L540 293 708 252 722 136M602 141L609 275" fill="none" stroke="#152137" stroke-width="2"/>
  <path d="M541 166L577 159 578 168 542 175ZM616 155L650 149 650 156 615 163Z" fill="#0a1422"/>
  <path d="M680 129L674 103 708 94 727 112 710 130Z" fill="#0e1626"/><path d="M675 103L701 95 722 104 684 111Z" fill="${p}"/>
  <path d="M862 129L911 143 926 168 892 164Z" fill="#122739"/>
  <path d="M878 136L906 147 917 158 892 155Z" fill="#dcffff"/>
  <path d="M895 213L934 199 937 236 892 256Z" fill="#0b1220"/>
  ${b.wing?'<path d="M36 161L332 181 337 192 28 172Z" fill="#151f29"/>':''}
  ${(b.wing===2||b.wing===4)?'<path d="M57 168L71 129 85 130 77 170ZM276 184L286 143 303 144 295 185Z" fill="#101624"/><path d="M23 113L74 109 374 132 326 151 31 133Z" fill="#121d2d"/><path d="M27 115L342 141 357 136" stroke="#7f8999" stroke-width="3" fill="none"/>':''}
  ${patrol ? roofBar(368,19,2,.82) : ''}
  `
}

// The black of a ministerial car (bluelights.js BUILDS, `official`).
export const OFFICIAL='#111419'
export function vehiclePaint(b){
 if(b.official)return OFFICIAL
 if(OWN_COLOUR[b.coat])return OWN_COLOUR[b.coat]
 const p=paints[b.paint]
 if(b.vehicle!==7)return p
 return '#'+p.slice(1).match(/../g).map(v=>(15+Math.floor(parseInt(v,16)*.18)).toString(16).padStart(2,'0')).join('')
}

function rallyKit(b,p){
 const num=b.graphics===2?'07':'41'
 return `<path d="M178 95L309 189M338 95L207 183" fill="none" stroke="#abbac4" stroke-opacity=".6" stroke-width="6"/>
 <path d="M405 46L424 24 503 22 537 42Z" fill="${p}" stroke="#293246" stroke-width="4"/>
 <path d="M413 39L428 28 499 26 522 36Z" fill="#101824"/>
 <path d="M553 49L609 10" stroke="#192335" stroke-width="4"/>
 <path d="M383 110L419 107 407 164 370 172Z" fill="#101729"/>
 ${join(5,i=>`<path d="M${390-i*2} ${116+i*10}l22-3" stroke="#748799" stroke-width="3"/>`)}
 <path d="M337 364L341 252 374 212 417 188 489 190 532 226 549 306 508 348C529 175 346 170 362 361ZM744 301L743 225 765 168 812 149 855 150 889 180 895 250 875 261C886 138 757 134 756 297Z" fill="${p}" stroke="#141722" stroke-width="3"/>
 <path d="M345 312Q387 156 508 224L483 205 415 201 371 225ZM754 235Q784 146 863 173L846 160 801 162 774 181Z" fill="#f8fbff" opacity=".62"/>
 <path d="M33 306L325 342 363 324 356 383 328 388 37 345Z" fill="#101828"/>
 <path d="M38 323L332 359 359 342" stroke="#ff5718" stroke-width="5" fill="none"/>
 ${join(7,i=>`<path d="M${93+i*27} ${335+i*3}l7 0 6 25 -13 -3Z" fill="#040912"/>`)}
 <path d="M500 350L755 276 753 303 503 369Z" fill="#0a1020"/>
 <path d="M512 357L746 295" stroke="#ff652c" stroke-width="5"/>
 <g transform="translate(573 209) skewY(-12)">
 <rect width="94" height="94" rx="5" fill="#f2f6f9" stroke="#101225" stroke-width="4"/>
 <rect width="94" height="23" fill="#071324"/>
 <text x="47" y="18" text-anchor="middle" fill="#fff" font-family="Barlow" font-weight="600" font-size="17">HIGHVELD</text>
 <text x="47" y="84" text-anchor="middle" fill="#0e1c32" font-family="Barlow" font-size="75" font-style="italic" font-weight="800">${num}</text></g>
 <circle cx="65" cy="316" r="13" fill="none" stroke="#ffda28" stroke-width="6"/>
 <path d="M689 266L714 210 738 203 729 254Z" fill="#131e2c"/>
 <path d="M686 276L707 204 715 200 694 274Z" fill="#f6f9fc"/>`
}
