import { lights } from './model.js'
import { garageVehicle, vehiclePaint } from './vehicles.js'
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
export function coupe(b) {
  const p = vehiclePaint(b),
    neon = lights[b.glow],
    alloy = ['#dce4eb', '#495564', '#e7b470', '#161a22', '#e4b93a', '#e8eef5', '#eceef2', '#b86842'][b.finish] ?? '#dce4eb'
  function wheel(x, y, sx, sy) {
    const count = [6, 15, 10, 5, 20, 9, 8, 10][b.rims] ?? 6
    return `<g transform="translate(${x} ${y}) skewY(-8) scale(${sx} ${sy})">
  <circle cx="-12" r="90" fill="#04060b"/><circle r="88" fill="url(#tire)"/>
  <circle r="80" fill="none" stroke="#8893a0" stroke-opacity=".2" stroke-width="3" stroke-dasharray="1 4"/>
  <circle r="67" fill="#090d14" stroke="url(#rim)" stroke-width="6"/>
  <circle r="55" fill="url(#disc)" stroke="#12151a" stroke-width="6"/>
  <circle r="44" fill="none" stroke="#13161b" stroke-width="5" stroke-dasharray="2 5"/>
  <rect x="-53" y="-24" width="18" height="47" rx="6" fill="#fa3c1a"/>
  ${repeat(count, (i) => `<g transform="rotate(${(i * 360) / count})"><path d="${['M-9 0L-11-65H11L9 0', 'M-4 0L-17-64H-7L6 0', 'M-4 0L-20-63H-13L6 0M-6 0L13-63H20L4 0', 'M-13 0L-17-66H17L13 0', 'M-2 0L-19-64H-14L2 0M-2 0L14-64H19L2 0', 'M-6 0L6-66H24L8 0', 'M-14 0L-13-36L-19-64H19L13-36L14 0', 'M-9 0L-17-65H15L9 0'][b.rims] ?? ''}" fill="url(#rim)" stroke="#131621" stroke-width="2"/></g>`)}
  <circle r="17" fill="url(#rim)"/><circle r="10" fill="#151b25"/><path d="M-6 4L-1-4H3L-2 4Z" fill="${p}"/></g>`
  }
  const decal = [
    '',
    `<path d="M505 232L764 184L645 229L695 224L505 305L565 253Z"/><path d="M536 314L731 225L604 299Z" opacity=".57"/><path d="M625 218L737 194L677 216L685 209Z" fill="#eef5ed"/>`,
    '<text x="590" y="401" transform="skewY(-11)" font-family="Barlow" font-size="110" font-style="italic" font-weight="800">07</text>',
    '<path d="M480 240L779 183L777 194L480 261ZM510 271L771 201L769 205L510 280Z"/>',
  ][b.graphics] ?? ''
  const svg = `<svg viewBox="0 0 960 425" xmlns="http://www.w3.org/2000/svg">
 <defs>
 <linearGradient id="skin" x1=".3" y1="0" x2=".55" y2="1">
 <stop stop-color="white"/><stop offset=".09" stop-color="${p}"/><stop offset=".35" stop-color="${p}"/>
 <stop offset=".49" stop-color="#fff" stop-opacity=".86"/><stop offset=".53" stop-color="${p}"/><stop offset=".85" stop-color="${p}"/><stop offset="1" stop-color="#251b31"/></linearGradient>
 <linearGradient id="shade" x2=".17" y2="1"><stop stop-color="#11142a" stop-opacity="0"/><stop offset=".36" stop-color="#180f24" stop-opacity=".05"/><stop offset=".7" stop-color="#140b21" stop-opacity=".58"/><stop offset=".91" stop-color="#180f24" stop-opacity="0"/><stop offset="1" stop-color="#100a21" stop-opacity=".8"/></linearGradient>
 <linearGradient id="glass" x2=".18" y2="1"><stop stop-color="#647994"/><stop offset=".3" stop-color="#202d40"/><stop offset="1" stop-color="#070c19"/></linearGradient>
 <linearGradient id="rim" x2=".45" y2="1"><stop stop-color="${alloy}"/><stop offset=".5" stop-color="#384054"/><stop offset=".85" stop-color="${alloy}"/><stop offset="1" stop-color="#252738"/></linearGradient>
 <radialGradient id="tire"><stop offset=".78" stop-color="#040609"/><stop offset=".9" stop-color="#1b222c"/><stop offset="1" stop-color="#08090e"/></radialGradient>
 <linearGradient id="disc"><stop stop-color="#151a24"/><stop offset=".75" stop-color="#697585"/><stop offset="1" stop-color="#282e34"/></linearGradient>
 <filter id="blur" x="-100%" width="300%" y="-200%" height="500%"><feGaussianBlur stdDeviation="13"/></filter>
 <filter id="bloom" x="-100%" width="300%" y="-200%" height="500%"><feGaussianBlur stdDeviation="5"/></filter>
 <path id="shell" d="M45 212L67 167Q72 156 106 152L188 140 333 65Q365 49 448 47L560 49Q603 49 633 64L728 125 865 137 912 159 928 200 925 249 878 270C895 111 766 145 767 293L508 365C530 142 342 195 354 371L69 331 36 273Z"/>
 <path id="lamps" d="M64 206L139 213 151 235 69 227ZM240 224L338 229 330 256 245 251Z"/>
 </defs>`
  if (b.vehicle !== 2 && b.vehicle !== 7) return svg + garageVehicle(b, wheel) + '</svg>'
  return (
    svg +
    `<path d="M23 326L367 393 935 271 713 208Z" fill="black" filter="url(#blur)"/>
 ${b.glow ? `<g fill="${neon}"><path d="M63 345L363 400 925 278 794 254 345 361Z" filter="url(#blur)"/><path d="M72 331L355 379 914 255 826 258 353 364Z" filter="url(#bloom)"/><path d="M90 333L349 374 835 272 356 380Z"/></g>` : ''}
 <path d="M69 281L331 366 906 245 863 152 418 167Z" fill="#060811"/>
 <path d="M64 286L64 326Q70 346 87 346L126 351 143 299Z" fill="url(#tire)"/>
 ${wheel(431, 295, 0.85, 1.04)}${wheel(824, 233, 0.63, 0.82)}
 <use href="#shell" fill="${p}"/><use href="#shell" fill="url(#skin)"/><use href="#shell" fill="url(#shade)"/>
 <path d="M193 142L339 68Q390 51 545 62L384 165Z" fill="url(#glass)" stroke="#080f1b" stroke-width="5"/>
 <path d="M211 135L343 71Q413 57 509 66L482 82 324 89Z" fill="#89c1d9" opacity=".25"/>
 ${repeat(7, (i) => `<path d="M${238 + i * 13} ${132 - i * 7}l${154 + i * 2} ${17 - i * 2}" stroke="#99b6c7" opacity=".2"/>`)}
 <path d="M420 165L553 68Q570 58 606 66L703 132Z" fill="url(#glass)" stroke="#101420" stroke-width="6"/>
 <path d="M451 153L562 73 605 71 632 88 522 99Z" fill="#8aaec4" opacity=".21"/>
 <path d="M552 70L512 155 535 152 566 67ZM596 64L679 135 703 133 607 67Z" fill="#0a101a"/>
 <path d="M350 61Q393 47 536 52L570 55 540 60Z M431 155L544 68Q562 54 608 62L655 96 602 66Q569 59 552 70Z" fill="#fff" opacity=".75"/>
 <path d="M625 63L727 124 711 128Z" fill="#a2b5c4"/>
 <path d="M103 155L190 141 391 167 341 189 67 170Z" fill="${p}"/>
 <path d="M65 171L339 189 382 173 359 194 342 284 40 255Z" fill="#140f1c" opacity=".48"/>
 <path d="M39 256L342 287 351 373 68 333 36 281Z" fill="${p}"/>
 <path d="M39 256L342 287 351 373 68 333 36 281Z" fill="url(#shade)"/>
 <path d="M48 197L347 219 338 270 48 238Z" fill="#100f18" stroke="#38182a" stroke-width="3"/>
 <use href="#lamps" fill="red" filter="url(#blur)"/><use href="#lamps" fill="#ff1935" stroke="#ff383f" stroke-width="5"/>
 <use href="#lamps" fill="none" stroke="#ffe4de" stroke-width="2.5"/>
 <path d="M65 216L145 224 M241 236L335 242" stroke="#64081e" stroke-width="4"/>
 <path d="M161 230L222 235" stroke="#687687" stroke-width="2"/><path d="M185 235L194 222H202L193 235Z" fill="#e1f5fa"/>
 <path d="M41 258L343 289 336 296 52 266Z" fill="#f9fbff" opacity=".36"/>
 <path d="M48 283L110 293 132 317 249 332 270 312 339 317 343 367 60 327Z" fill="#13151e"/>
 <path d="M138 279L238 291 233 324 141 312Z" fill="#0a0e15" stroke="#4b4650" stroke-width="2"/>
 <text x="151" y="287" transform="skewY(7)" fill="#eee" font-family="Barlow" font-weight="600" font-size="19" letter-spacing="1">RK 07 GP</text>
 ${[89, 294].map((x) => `<ellipse cx="${x}" cy="${x * 0.14 + 299}" rx="22" ry="13" fill="black" stroke="url(#rim)" stroke-width="5"/>`).join('')}
 <path d="M43 320L351 362 349 378 48 333Z" fill="#090b14" stroke="#313743" stroke-width="2"/>
 <path d="M339 288L358 213 417 173 725 129 866 140 899 153 657 161 482 210 396 214Z" fill="${p}" opacity=".55"/>
 <path d="M349 218L418 179 774 135 422 185ZM666 161L805 139 857 141Z" fill="white" opacity=".74"/>
 <path d="M343 287Q377 198 448 213Q517 218 517 321Q501 213 442 225Q376 222 347 315ZM761 271Q767 165 832 159Q872 157 883 218Q865 150 814 173Q774 188 761 271Z" fill="${p}"/>
 <path d="M355 268Q407 178 482 225M783 189Q824 136 861 170" stroke="white" stroke-width="3" fill="none" opacity=".65"/>
 <g fill="#0c1320">${decal}</g>
 <path d="M540 158L525 183 537 306 691 262 713 148 701 135" fill="none" stroke="#1a1723" stroke-opacity=".75" stroke-width="2"/>
 <path d="M543 186L576 181 573 187 543 193Z M667 146L676 122 709 112 728 118 722 130 693 137 688 148Z" fill="#131724"/>
 <path d="M673 124L685 114 712 109 728 116Z" fill="${p}"/>
 <path d="M493 362L521 327 691 278 761 238 751 282Z" fill="${p}"/>
 <path d="M495 354L762 273 768 290 495 368Z M701 264L759 223 744 263Z" fill="#0b101b"/>
 <path d="M500 353L757 277" stroke="#b1d6f4" stroke-opacity=".7" stroke-width="3"/>
 <path d="M865 150L912 160 925 182 885 177Z" fill="#152237"/><path d="M874 155L911 164 919 173 888 168Z" fill="#dbffff"/>
 <path d="M875 259L929 236 933 248 871 274ZM903 201L926 194 924 220 900 235Z" fill="#111523"/>
 ${
   b.wing === 2 || b.wing === 4
     ? `<path d="M97 163L85 112 111 114 131 167ZM281 182L263 131 292 131 315 183Z" fill="#0e121c" stroke="#414554" stroke-width="3"/>
 <path d="M28 102L103 91 403 117 328 140 42 116Z" fill="#202833" stroke="#0c101b" stroke-width="3"/>
 <path d="M28 102L328 129 403 117 329 136Z" fill="#778b98"/>
 <path d="M319 120L408 105 391 141 332 157Z" fill="#10121d" stroke="#394559" stroke-width="2"/>
 <path d="M345 139L396 119 389 130Z" fill="${p}"/>`
     : b.wing
       ? '<path d="M53 152L364 174 345 195 59 170Z" fill="#101421"/>'
       : ''
 }
 ${b.vehicle===7?`<path d="M212 134L337 72 513 66 386 155ZM442 155L555 74 606 69 688 130Z" fill="#020817" opacity=".58"/>
 <path d="M246 133L292 137M352 141L388 144" stroke="#1582ff" stroke-width="9" filter="url(#bloom)"/>
 <path d="M246 133L292 137M352 141L388 144" stroke="#6ae1ff" stroke-width="3"/>
 <path d="M60 241L332 268 313 273 82 252Z" fill="#0d1426"/>
 <path d="M530 308L695 265 687 276 530 323Z" fill="#121928"/>
 ${repeat(4,i=>`<path d="M${744+i*10} 157l28-7-17 7Z" fill="#131a2c"/>`)}
 <path d="M46 317L353 354 350 370 48 333Z" fill="#12162a" opacity=".8"/>`:''}
 </svg>`
  )
}
