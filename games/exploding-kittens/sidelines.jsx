// Decorative artwork stays outside the piles and player rows. The fuse
// and the reaching paw are separate so they can move without shifting play.
import { memo } from 'react';

export const Sidelines = memo(function Sidelines() {
  return <div className="ek-sidelines" aria-hidden="true">
    <svg className="ek-fuse-cat" viewBox="0 0 270 400" fill="none" stroke="#110f21" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
      <path fill="#ff987f" stroke="none" d="m-6 48 81 52 23-42 23 110 78-32-34 72 72 8-106 60 47 41-184-11Z" opacity=".18"/>
      <g transform="rotate(-12 78 187)">
        <path fill="#393751" stroke="#121020" d="M-44 322Q-22 213 23 195L5 175 12 75 73 116Q84 111 105 114L148 72 150 144Q183 203 123 231L116 298Z"/>
        <path d="m21 96 29 23-26 8zm116-3-19 23 18 7z" stroke="none" fill="#f49093"/>
        <path fill="#fff0d8" stroke="none" d="M-10 185Q38 224 70 183L89 155 104 188Q120 205 153 192 142 218 105 232L109 304H36L50 226Q10 215-10 185"/>
        <g className="ek-peepers">
          <circle cx="55" cy="156" r="32" fill="#fff7df"/><circle cx="117" cy="157" r="28" fill="#fff7df"/>
          <circle cx="70" cy="160" r="9" fill="#110f21"/><circle cx="131" cy="159" r="8" fill="#110f21"/>
        </g>
        <path fill="#fa8483" d="m78 183 21 1-11 11Z" strokeWidth="4"/>
        <path d="m20 176-23-9m25 22-27 3m156-12 19-6m-21 17 21 3" strokeWidth="4"/>
        <ellipse cx="87" cy="211" rx="8" ry="10" fill="#110f21"/>
        <path d="m43 112 14-6m46 1 12 6" strokeWidth="5"/>
      </g>
      <path d="M-16 200Q37 198 46 263L105 312Q82 376-16 341Z" fill="#393751"/>
      <g transform="rotate(23 128 292)">
        <path d="M129 235Q110 212 144 192T145 150" stroke="#151427" strokeWidth="13"/>
        <path d="M129 235Q110 212 144 192T145 150" stroke="#ffd078" strokeWidth="6" strokeDasharray="4 4"/>
        <path d="M107 248V225H150V248" fill="#9c2630"/>
        <circle cx="128" cy="301" r="63" fill="#d7333a"/>
        <path d="M70 298Q104 383 187 296Q191 359 128 361 75 358 70 298" fill="#931c34" stroke="none"/>
        <path d="M87 281Q95 265 110 261" stroke="#ffbe8f" strokeWidth="11"/>
        <path d="M128 280V307m0 17v1" stroke="#fff3cd" strokeWidth="11"/>
      </g>
      <g fill="#fff0d8">
        <path d="M20 286Q34 255 69 264 95 270 86 286 99 302 80 311 77 326 51 317 22 311 20 286Z"/>
        <path d="M87 285Q78 280 69 281m12 29-17-7" strokeWidth="4"/>
        <path d="M192 261Q208 282 182 310 166 320 156 309 141 312 142 297 131 282 157 264 176 252 192 261Z"/>
        <path d="m143 296 15-10m-1 22 13-10" strokeWidth="4"/>
      </g>
      <g className="ek-sparkle" transform="translate(199 169)">
        <path d="m0-40 9 25 24-8-14 21 24 15-30-2 2 31-16-23-27 17 11-31-29-7 32-8-6-25 17 16Z" fill="#ffc54d" stroke="#ff872e" strokeWidth="4"/>
        <path d="M0-16 5-4 20 0 4 5-2 19-6 4-19-2-5-4Z" fill="#fffadd" stroke="none"/>
      </g>
      <path d="m180 92-1-23m21 30 15-25m-2 45 25-10m-14 114 17 15" stroke="#ffce6b" strokeWidth="5"/>
    </svg>
    <svg className="ek-paw-cat" viewBox="0 0 270 400" fill="none" stroke="#160f20" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
      <path fill="#ffc549" stroke="none" d="m278 98-123 67-63-39 8 74-64-3 54 50-53 71 102-31-6 50 145-49Z" opacity=".14"/>
      <path fill="#ec793e" d="M315 351Q207 371 160 304L184 178 308 160Z"/>
      <g transform="rotate(15 194 181)">
        <path fill="#ffa150" d="M107 133 105 64 152 99Q177 89 205 92L255 47 258 128 281 169 266 168 279 187 256 190Q245 249 146 232 105 225 92 184L78 179 91 167 77 158 95 155Z"/>
        <path stroke="none" fill="#cb512d" d="m144 107 17-6 7 33zm30-8 19-1-10 45zm29 1 17-7-23 39zm61 55-32 9 32 9zm-2 31-31 1 24 14Z"/>
        <path stroke="none" fill="#ffcdc0" d="m117 87 20 19-21 9zm126-14-24 27 26 6Z"/>
        <path fill="#fff0ce" stroke="none" d="M99 182Q112 158 145 168 180 156 227 202L213 226Q120 246 99 182Z"/>
        <g className="ek-peepers">
          <path d="M100 133 143 150Q119 183 100 133Zm65 16 55-28Q217 174 165 149Z" fill="#fff6dc"/>
          <path d="M113 141q5 23 12 3m52 2q4 18 10-4" fill="#160f20"/>
        </g>
        <path d="m140 165 18 1-10 10Z" fill="#ee7670" strokeWidth="4"/>
        <path d="M148 176Q133 200 119 180m29-4q10 22 27 3m38-1 29-8m-28 20 31 3m-30 9 20 9" strokeWidth="4"/>
      </g>
      <path d="M293 300Q226 316 167 282L157 322Q180 377 298 362Z" fill="#ff9d4f"/>
      <g className="ek-swipe">
        <path d="M266 244Q197 260 108 222L83 281Q151 332 238 310" fill="#ff9d4f"/>
        <path d="m173 245-1 31 18-28m13 3 3 32 16-32" fill="#cb512d" stroke="none"/>
        <path fill="#fff2d9" d="M126 233Q97 205 77 214 61 215 60 232 41 236 46 255 33 273 57 286 78 301 111 288Q138 266 126 233Z"/>
        <path d="M61 233Q70 230 80 237m-33 18 24 4" strokeWidth="4"/>
      </g>
      <g stroke="#ffd376" strokeWidth="5">
        <path d="m43 211-18-13m39 0-7-22m-24 58-24-3M94 61 83 41m30 14-1-24"/>
        <path fill="#ffd376" stroke="none" d="m49 100 7 21 20 6-20 6-7 21-6-21-21-6 21-6Z"/>
      </g>
    </svg>
  </div>;
});
