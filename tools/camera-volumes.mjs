// Sample the same route used by the game to size offline visibility cells.
// An unsampled camera outside a volume simply disables that volume's mask.
import {LENGTH,route} from '../src/route.js'

const count=Number(process.argv[2])
const step=LENGTH/count
const boxes=[]
for(let row=0;row<count;row++){
  const from=step*row,to=step*(row+1)
  let west=Infinity,east=-Infinity,high=-Infinity
  for(let lap=0;lap<12;lap++)for(let d=from;d<=to;d+=2){
    const {x,h}=route(lap*LENGTH+d)
    west=Math.min(west,x)
    east=Math.max(east,x)
    high=Math.max(high,h)
  }
  boxes.push([Math.floor(west)-24,Math.ceil(east)+24,Math.ceil(high)+16,from,to])
}
console.log(JSON.stringify(boxes))
