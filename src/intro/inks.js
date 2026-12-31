// The sprite board and the live 1984 receiver use the same colour ROM.
export const inks={
  sky:'#4480f4',air:'#74bcfc',ice:'#a4e4fc',paper:'#fcfcfc',
  near:'#1c2860',ridge:'#28449c',peak:'#4058c8',moraine:'#486abc',
  shade:'#203878',deep:'#102c4c',pine:'#008858',sprig:'#80d010',
  grass:'#80b420',field:'#54a020',lake:'#009cfc',tar:'#666890',
  ochre:'#ec9428',stone:'#f8b840',night:'#13162d',navy:'#272750',
  steel:'#53638c',chrome:'#b4cce1',ivory:'#fff3cf',white:'#fffdf8',
  case:'#b24829',red:'#f72a39',orange:'#ff932e',gold:'#ffc34b'
}

export function rasterHeight(aspect){
  return 144*Math.max(1,Math.sqrt(1.28/aspect))
}
