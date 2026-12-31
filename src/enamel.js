import * as T from 'three/webgpu'

// Both the horn button and the bonnet use a painted miniature. Draw at
// double size so the brass reveals between the enamel survive mip filtering.
export function enamel(){
  const c=document.createElement('canvas')
  c.width=512;c.height=672
  const g=c.getContext('2d')
  g.scale(2,2)
  const outline=new Path2D('M6 26 Q126 -18 250 26 L244 161 Q241 276 128 331 Q15 275 12 161Z')
  const gold=g.createLinearGradient(0,0,170,318)
  for(const [p,colour] of [[0,'#be8841'],[.256,'#f6ca7c'],[.463,'#ad783d'],[.78,'#eeb864'],[1,'#956531']])gold.addColorStop(p,colour)
  const relief=(p,w=3)=>{
    g.strokeStyle='#533517';g.lineWidth=w+2.5;g.stroke(p)
    g.save()
    g.translate(-1,-1.5)
    g.lineWidth=w;g.strokeStyle='#ffe3a0';g.stroke(p)
    g.restore()
  }
  g.fillStyle=gold;g.fill(outline)
  g.save()
  g.clip(outline)
  let seed=18331
  const rand=()=>((seed=Math.imul(seed,1103515245)+12345|0)>>>0)/4294967296
  for(let i=0;i<17537;i++){
    g.fillStyle=i%2?'#60390b62':'#fff8ca86'
    g.fillRect(rand()*256,rand()*336,1.8,1.8)
  }
  for(let i=0;i<8;i++){
    g.fillStyle=i%2?'#d43c0c':'#141214'
    const x=i<4?130:1,y=45+35.5*i
    g.fillRect(x,y,125,32.3)
    g.fillStyle='#f3ddac77';g.fillRect(x,y,125,2.)
  }
  g.lineCap='round';g.lineJoin='round'
  for(const [x,y,count] of [[23,82,3],[131,217,3]])for(let i=0;i<count;i++){
    const q=new Path2D()
    const dx=x+i*3.8,dy=y+35*i,width=98-12*i
    q.moveTo(dx,dy);q.quadraticCurveTo(dx+width*.46,dy-25,dx+width,dy-15)
    for(let j=0;j<4;j++){
      const sx=dx+width*(.02+.226*j),sy=dy-16*(1-(1-j*.29)**2)
      q.moveTo(sx,sy);q.quadraticCurveTo(sx,sy-9,sx+6,sy-13)
    }
    relief(q,3.9)
  }
  const seal=new Path2D('M75 130 Q128 123 179 130 L178 178 Q176 212 127 232 Q80 214 77 178Z')
  g.fillStyle=gold;g.fill(seal);relief(seal)
  g.fillStyle='#251a15'
  g.textAlign='center';g.font='bold 13px Arial';g.fillText('STUTTGART',127,145,90)
  g.fill(new Path2D('M96 156 L107 151 L109 146 L115 149 Q127 146 131 159 Q138 178 149 174 Q156 172 160 166 Q157 152 170 151 Q163 154 167 163 Q171 177 155 180 L159 190 L150 190 L142 198 L136 200 L142 190 L148 187 L141 182 L131 190 L141 205 L130 216 L124 218 L134 205 L114 184 L107 179 L98 188 L88 176 L88 171 L98 180 L103 172 L109 171 L101 164 L93 167 L89 163 L99 158 L112 162 Q116 154 107 157 L100 160 Z'))
  g.font='bold 32px Arial';g.letterSpacing='2px'
  g.fillStyle='#563514';g.fillText('PORSCHE',130,39,215)
  g.fillStyle='#fee5aa';g.fillText('PORSCHE',129,36,215)
  g.restore()
  relief(outline,4.1)
  const map=new T.CanvasTexture(c)
  map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return new T.MeshStandardMaterial({map,roughness:.287,metalness:.383,alphaTest:.4,side:T.DoubleSide})
}
