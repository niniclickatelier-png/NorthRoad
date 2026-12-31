// Metres along the road, lens position relative to the vehicle. Keep these
// witness marks fixed across art passes and the real-time comparison.
import {bonnet,opening} from '../src/director.js'
export const angles = [
  { s:305, name:'valley' },
  { s:1815, name:'ascent' },
  { s:7555, name:'lake' },
  { s:10180, name:'cliffs' },
  { s:13900, name:'snow' },
  { s:1715, name:'front', shot:{back:-5.8,side:-2.38,aim:0,height:1.24,tilt:-.061,fov:24} },
  { s:1715, name:'rear', shot:{back:5.92,side:1.9,aim:0,height:1.25,tilt:.057,fov:24} },
  { s:1715, name:'side', shot:{back:3.32,side:4.98,aim:0,height:1.32,tilt:.12,fov:26} }
]

export const trip=[
  {s:0,name:'opening',shot:opening},
  {s:305,name:'road',speed:.3,shot:bonnet},
  {s:5586,name:'terrace',shot:{back:11,height:2.373,tilt:-.021,fov:38}},
  {s:1715,name:'tussock',speed:.3,shot:{height:1.48,back:8,side:-4.5,aim:-4.77,tilt:-.093,fov:39}},
  {s:305,name:'cockpit',shot:{cockpit:true}},
  {s:1060,name:'wing',shot:{back:-4.768,height:1.257,side:4.027,aim:-.272,tilt:-.0917,fov:26.2,tracking:true}},
  {s:6616,name:'sweep',shot:{back:4.895,height:1.404,side:3.489,aim:-.262,tilt:.12266,fov:26.4,tracking:true}},
  {s:1511,name:'scree',speed:3,shot:{back:10,side:8.1,height:2.15,aim:-.86,tilt:-.169,fov:42}},
  {s:1715,name:'buckles',speed:.5,shot:{height:1.586,side:-.31,back:2.02,aim:.06,tilt:.023,fov:17}},
  {s:1715,name:'gauges',speed:20,shot:{cockpit:true,side:-.242,back:-.113,height:.937,tilt:-.612,fov:39}},
  {s:2000,name:'icefall',speed:1.1,shot:{forward:true,back:-.674,side:-.22,height:1.153,tilt:.2814,turn:.54404,fov:18}},
  {s:1715,name:'dashboard',speed:16,shot:{cockpit:true,tilt:-.399,fov:55,height:1.064}},
  {s:1065,name:'profile',speed:0,shot:{side:-9,back:.001,height:.88,aim:0,tilt:0,fov:18}},
  {s:1715,name:'lamp',speed:.18,shot:{back:-3.46,side:-1.28,aim:.21,height:.93,tilt:-.165,fov:19}},
  {s:1715,name:'luggage',speed:.18,shot:{back:3.4,side:2.9,aim:0,height:1.71,tilt:.112,fov:18}},
  {s:1065,name:'beige',speed:2,color:1,open:true,shot:{back:-4.68,side:-3.75,height:1.21,aim:0,tilt:-.079,fov:25}},
  {s:2782,name:'river',shot:{height:6,back:12,side:6.2,tilt:.31,aim:.13,fov:42}},
  {s:6400,name:'shore',shot:{height:4.05,back:11,side:-1.4,fov:42,tilt:.128,aim:.62}},
  {s:6949,name:'cascade',shot:{side:3.2,back:12,height:1.8,tilt:-.147,aim:-.98,fov:46}},
  {s:6974,name:'mist',shot:{cockpit:true}},
  {s:9825,name:'delta',shot:{height:6.937,back:10.82,side:-5.203,aim:2.149,tilt:.5114,fov:44.79,boom:true}},
  {s:9920,name:'braids',speed:.1,shot:{forward:true,side:1.4,back:0,height:4.66,turn:-1.214,tilt:-.148,fov:33}},
  {s:12074,name:'portal'},
  {s:12185,name:'tunnel',shot:{back:-6.9,side:1.26,aim:.35,tilt:-.017,fov:30,height:1.06}},
  {s:17220,name:'forest',shot:{fov:38,side:-.42,tilt:-.026,back:9}},
  {s:23311,name:'ocean'},
  {s:26809,name:'dusk',shot:{height:2.1,back:9.97,side:2.23,aim:.616,tilt:.013,fov:34}}
]
