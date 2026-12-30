import type { Difficulty } from './adventure'

export const maps=[
  {title:'林间小道',rows:['S..#','.#*.','..#.','#..F']},
  {title:'水洼绕行',rows:['S...*','..#..','*...#','.#.#.','...F.']},
  {title:'蕨叶山坡',rows:['S.#..F','..#.#.','*...#.','.#.*#.','..#..*']},
  {title:'溪边岔路',rows:['S..#.*','.#....','.*.##.','##..*.','*..#.#','.....F']}
]
export const mapCount=(difficulty:Difficulty)=>({easy:2,normal:3,advanced:4})[difficulty]
export function directions(rows:string[],trail:number[],next:number){
  const width=rows[0].length
  const previous=trail.at(-1)??0
  const step=Math.abs(next%width-previous%width)+Math.abs(Math.floor(next/width)-Math.floor(previous/width))
  const tiles=rows.join('')
  if(step!==1||!tiles[next])return '从脚印出发，一次走相邻的一格。'
  if(tiles[next]==='#')return '这里是深水，换个方向吧。'
  if(trail.includes(next))return '别绕回旧脚印，可以撤回一步。'
  if(tiles[next]==='F'&&trail.filter(tile=>tiles[tile]==='*').length!==tiles.split('*').length-1)
    return '还有叶子没找到，回头看看吧。'
  return ''
}
