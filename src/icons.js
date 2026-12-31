// One optical size across the instrument bar.
const paths={
  headlamp:'<path d="M12.3 5.5q10 .4 10 6.5t-10 6.5q-3.1-6.5 0-13ZM2 6h6m-7 4h6m-6 4h6m-5 4h6"/>',
  horn:'<path d="M4.2 10h5.3L17 5v14l-7.5-5H4.2a2 2 0 1 1 0-4ZM8 14v2.5a2.9 2.9 0 1 0 5.8 0M20 9q2.8 3 0 6"/>',
  help:'<circle cx="12" cy="12" r="9.4"/><path d="M9.25 9a2.8 2.8 0 0 1 5.55.55c0 2.5-2.8 2.4-2.8 4.35M12 17h.01" stroke-width="1.9"/>',
  sideways:'<path d="M2 12h20M7 7l-5 5 5 5m10-10 5 5-5 5"/>',
  up:'<path d="M12 21V3m-6 6 6-6 6 6"/>',
  down:'<path d="M12 3v18m-6-6 6 6 6-6"/>',
  play:'<path fill="currentColor" stroke="none" d="M6.5 4.2a1 1 0 011.5-.86l13 7.8a1 1 0 010 1.72l-13 7.8a1 1 0 01-1.5-.86z"/>',
  pause:'<path stroke-width="3.75" d="M8 5.5v13M16 5.5v13"/>',
  steering:'<circle cx="12" cy="12" r="9.4"/><path d="M2.8 10.5Q12 7.4 21.2 10.5M3 13c5 0 7.5 3 7.5 8M21 13c-5 0-7.5 3-7.5 8"/><circle cx="12" cy="12.5" r="1.08"/>',
  camera:'<rect x="2" y="6" width="20" height="14" rx="2.8"/><path d="M7 6l1.7-2.4h6.6L17 6"/><circle cx="12" cy="13" r="4.05"/><path d="M18.6 9h.25"/>',
  arrow:'<path d="m7 14 5-5 5 5"/>',
  check:'<path d="m4 13 5 5 11-12"/>',
  sound:'<path d="M3 9h4l5-4.25v14.5L7 15H3ZM16 8.5a5.1 5.1 0 0 1 0 7M18.6 5.4a9.25 9.25 0 0 1 0 13.2"/>',
  mute:'<path d="M2 9h4l5-4.25v14.5L6 15H2Zm14.1.4 5.2 5.2m0-5.2-5.2 5.2"/>',
  full:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
  exit:'<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
  settings:'<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  next:'<path stroke="none" fill="currentColor" d="M4.5 5.5q0-1.6 1.5-.8l10.6 6.5q1.1.8 0 1.6L6 19.3q-1.5.8-1.5-.8z"/><path d="M19 5.4v13.2" stroke-width="2.4"/>',
  radio:'<path d="M3 10v4M7.5 6v12M12 3v18m4.5-13v8m4.5-6v4" stroke-width="1.9"/>',
  key:'<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 9h.3m3.7 0h.3m3.7 0h.3m3.7 0h.3M6 12h.3m3.7 0h.3m3.7 0h.3m3.7 0h.3M8 15h8"/>',
  roof:'<path d="M2 15v-3l4-1 4.5-4h5l4 5 2.5 1v2h-2m-13 0h9M14 7v4m-8 0 13.5 1"/><circle cx="5" cy="15" r="2"/><circle cx="18" cy="15" r="2"/>',
  forward:'<path d="m9 6 6 6-6 6"/>',
  pin:'<path d="M19.5 10c0 5.4-7.5 12-7.5 12S4.5 15.4 4.5 10A7.5 7.5 0 0 1 12 2.5 7.5 7.5 0 0 1 19.5 10Z"/><circle cx="12" cy="10" r="2.5"/>'
}
export function icon(id){
  return '<svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">'+paths[id]+'</svg>'
}
