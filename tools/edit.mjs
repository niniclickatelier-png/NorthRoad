// First road station in metres, then number of frames. Each section
// follows Scenic Cruise, including its changes of height and focus.
export const edit=process.env.EDIT?JSON.parse(process.env.EDIT):[
  [274,144],[1047,96],[1508,102],[2737,138],
  [6277,144],[6489,108],[6910,117],[7469,111],[8866,114],[9771,133],
  [12173,126],[13600,128],[17185,111],[17692,120],
  [24400,134],[26450,98],[26775,162]
]
