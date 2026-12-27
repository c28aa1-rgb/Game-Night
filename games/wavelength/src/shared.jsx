import React, { useEffect, useRef, useState } from 'react';

export { React, useEffect, useRef, useState };

export const POSITIONS = 61;
export const MIDPOINT = 30;
const SPECTRUM_SPAN = POSITIONS - 1;
// This is the one mechanical truth of the board: every moving piece pivots
// around the bottom-centre axle. Keeping all geometry derived from it avoids
// the "floating needle" effect at the ends of the spectrum.
const PIVOT = { x: 500, y: 570 };
const RADIUS = 390;

export function pointFor(index, radius = RADIUS) {
  const angle = (180 + (180 * index) / (POSITIONS - 1)) * Math.PI / 180;
  return { x: PIVOT.x + radius * Math.cos(angle), y: PIVOT.y + radius * Math.sin(angle) };
}

function arcPath(start, end, radius = RADIUS) {
  const a = pointFor(Math.max(0, start), radius);
  const b = pointFor(Math.min(POSITIONS - 1, end), radius);
  return `M ${a.x} ${a.y} A ${radius} ${radius} 0 ${end - start > 30 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

function sectorPath(start, end, outerRadius = RADIUS, innerRadius = 146) {
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(POSITIONS - 1, end);
  const outerStart = pointFor(safeStart, outerRadius);
  const outerEnd = pointFor(safeEnd, outerRadius);
  const innerEnd = pointFor(safeEnd, innerRadius);
  const innerStart = pointFor(safeStart, innerRadius);
  const largeArc = safeEnd - safeStart > 30 ? 1 : 0;
  return `M ${outerStart.x} ${outerStart.y} A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y} L ${innerEnd.x} ${innerEnd.y} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y} Z`;
}

function wrappedIndex(index) {
  if (index === SPECTRUM_SPAN) return SPECTRUM_SPAN;
  return ((index % SPECTRUM_SPAN) + SPECTRUM_SPAN) % SPECTRUM_SPAN;
}

function wrappedSegments(start, end) {
  if (start < 0 && end <= 0) return [[start + SPECTRUM_SPAN, end + SPECTRUM_SPAN]];
  if (start < 0) return [[start + SPECTRUM_SPAN, SPECTRUM_SPAN], [0, end]];
  if (start >= SPECTRUM_SPAN) return [[start - SPECTRUM_SPAN, end - SPECTRUM_SPAN]];
  if (end > SPECTRUM_SPAN) return [[start, SPECTRUM_SPAN], [0, end - SPECTRUM_SPAN]];
  return [[start, end]];
}

export function Mascot({ team }) {
  return <img className="mascot" alt="" draggable={false} src={team === 0 ? '/wavelength/sun.svg' : '/wavelength/sprout.svg'} />;
}

export function Ends({ prompt }) {
  return <div className="ends"><strong>{prompt.low}</strong><strong>{prompt.high}</strong></div>;
}

const bands = [
  [-7.5,-4.5,2,'#48d8ca'],[-4.5,-1.5,3,'#ffcf49'],[-1.5,1.5,4,'#ff7448'],
  [1.5,4.5,3,'#ffcf49'],[4.5,7.5,2,'#48d8ca']
];

function Target({ target }) {
  // Half-notch boundaries match pointsFor, including split zones at 0 and 60.
  return <g className="wheel__target">{bands.map(([a,b,score,color]) =>
    <g key={a}>{wrappedSegments(target+a,target+b).map(([from,to]) =>
      <path key={from} d={sectorPath(from,to,360,104)} fill={color} stroke="#241d3c" strokeWidth="3"/>)}</g>)}</g>;
}

function Scores({ target }) {
  return bands.map(([a,b,value]) => {
    const index = wrappedIndex(target+(a+b)/2);
    const p = pointFor(index,308);
    return <text key={a} className="wheel__score-number" x={p.x} y={Math.min(p.y,551)}>{value}</text>;
  });
}

const Face = React.memo(function Face() {
  return <>
    <defs>
      <radialGradient id="disc" cx=".5" cy="1" r=".64">
        <stop stopColor="#20162f"/><stop offset=".62" stopColor="#493562"/><stop offset="1" stopColor="#251e40"/>
      </radialGradient>
      <linearGradient id="rim"><stop stopColor="#ffedbb"/><stop offset=".5" stopColor="#fff9eb"/><stop offset="1" stopColor="#ffdc99"/></linearGradient>
      <clipPath id="opening"><path d={sectorPath(0,60,364,0)}/></clipPath>
    </defs>
    <path d="M27 573a473 473 0 0 1 946 0v19q0 16-17 16H44q-17 0-17-16Z" fill="#715073" stroke="#231b39" strokeWidth="9"/>
    <path d="M27 570a473 473 0 0 1 946 0v10q0 11-11 11H38q-11 0-11-11Z" fill="url(#rim)" stroke="#231b39" strokeWidth="9"/>
    <path d={sectorPath(0,60,449,0)} fill="#251d3c" stroke="#231b39" strokeWidth="8"/>
    {['#33aba9','#4dd0ba','#9dddd0','#ffcf43','#ffa243','#ff7440','#f1514f'].map((ink,i) =>
      <path key={i} d={sectorPath(i*60/7,(i+1)*60/7,444,400)} fill={ink}/>)}
    <path d={sectorPath(0,60,365,0)} fill="url(#disc)"/>
    {Array.from({length:POSITIONS},(_,i)=>{
      const a=pointFor(i, i%5 === 0 ? 432 : 395), b=pointFor(i,i%5===0 ? 365 : 381);
      return <path key={i} d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke={i%5===0 ? '#fff6dc' : '#d6cde8'} strokeWidth={i%5===0 ? 6:2.8} strokeLinecap="round"/>;
    })}
    {Array.from({length:13},(_,i)=><path key={i} d={arcPath(0,60,110+i*20)} stroke="#f7d8ff" strokeOpacity=".085" strokeWidth="2" fill="none"/>)}
    <path d={arcPath(0,60,345)} stroke="#a48aba" strokeWidth="3" strokeDasharray="3 13" fill="none"/>
    <path d="M53 571H947" stroke="#231b39" strokeWidth="7"/>
    {[55,945].map(x=><g key={x}><circle cx={x} cy="553" r="9" stroke="#231b39" strokeWidth="3" fill="#cea16a"/><path d={`M${x-6} 557l12-8`} stroke="#251c39" strokeWidth="3"/></g>)}
  </>;
});

export function SpectrumArc({ markerIndex = MIDPOINT, targetIndex = null, privateView = false, demo = false }) {
  const shown = Number.isInteger(targetIndex);
  const angle = -90 + 180*markerIndex/SPECTRUM_SPAN;
  return <svg className="spectrum" viewBox="0 86 1000 571" role="img"
    aria-label={shown ? `Target at position ${targetIndex + 1} of ${POSITIONS}` : `Dial at position ${markerIndex + 1} of ${POSITIONS}`}>
    <Face/>
    {shown && <g clipPath="url(#opening)">
      <g className={privateView ? '' : 'sweep'}><Target target={targetIndex}/></g>
    </g>}
    <g className={'needle'+(demo ? ' demo' : '')} style={{transform:`rotate(${angle}deg)`}}>
      {privateView ? <path d="M486 155L500 134L514 155L500 205Z" fill="#fff8dc" stroke="#211a39" strokeWidth="5"/> :
      <><path d="M485 572L493 155L500 134L507 155L515 572Z" fill="#fff8dc" stroke="#211a39" strokeWidth="5" strokeLinejoin="round"/>
      <path d="M494 552L500 183L506 552Z" fill="#ff6140"/></>}
      <circle cx="500" cy="161" r="10" stroke="#211a39" strokeWidth="4" fill="#ff6a43"/>
    </g>
    {shown && <g className={privateView ? '' : 'dial-numbers'}><Scores target={targetIndex}/></g>}
    <g stroke="#231b39" strokeWidth="7">
      <circle cx="500" cy="570" r="78" fill="#ffdd96"/>
      <circle cx="500" cy="570" r="63" fill="#241c3d"/>
      <circle cx="500" cy="570" r="53" stroke="#fff3ce" strokeWidth="6" strokeDasharray="3 8"/>
      <circle cx="500" cy="570" r="41" fill="#ff7041"/>
      <path d="M472 564Q480 536 512 545" stroke="#ffb45a" strokeWidth="8" strokeLinecap="round" fill="none"/>
    </g>
  </svg>;
}

export function useRoomSocket(onState) {
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);
  const callbackRef = useRef(onState);
  callbackRef.current = onState;

  useEffect(() => {
    const socket = window.io('/wavelength');
    const dispose = window.RoomControls?.bind(socket, code => `arcade.wavelength.${code}`);
    socketRef.current = socket;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('state', (state) => callbackRef.current?.({ state }));
    socket.on('private_state', (privateState) => callbackRef.current?.({ privateState }));
    return () => { dispose?.(); socket.disconnect(); };
  }, []);

  function emit(name, payload = {}) {
    return new Promise((resolve) => socketRef.current?.emit(name, payload, (result = {}) => resolve(result)));
  }
  return { connected, emit, socketRef };
}

export function readRoomFromUrl() { return new URLSearchParams(window.location.search).get('room')?.toUpperCase() || ''; }
export function teamName(team) { return `Team ${Number(team) + 1}`; }
export function scoreWords(points) { return points === 4 ? 'Bullseye!' : points === 3 ? 'So close!' : points === 2 ? 'On the board!' : 'Missed it!'; }
