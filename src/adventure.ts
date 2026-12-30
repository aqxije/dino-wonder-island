import { distance, type Point } from './navigation'
import { directions, mapCount, maps } from './migration'
import { can, playerName, roleName, type Player, type Role, type RoleAction } from './roles'

export type Track = '三趾印' | '圆脚印'
export type Crossing = 'bridge' | 'stones'
export type Stage = 'camp'|'trail'|'build'|'crossing'|'arrived'|'reunion'|'returned'
export type Difficulty = 'easy'|'normal'|'advanced'
export type { Role } from './roles'
export const boards = ['sun','moon','leaf','split'] as const
export type Board = typeof boards[number]
export const names = {sun:'太阳',moon:'月亮',leaf:'树叶',split:'另一块树叶'}

export interface AdventureOptions {
  coop?: boolean
  difficulty?: Difficulty
}

export interface SavedGame {
  version: 1
  stage: Stage
  coop: boolean
  difficulty: Difficulty
  role: Role
  tracks: Track[]
  method: Crossing
  planks: Board[]
  stones: number[]
  flipped: Board[]
  inspected: boolean
  anchored: boolean
  completed: Crossing[]
  helpCount: number
  badges: string[]
  playTime: number
  echoRound:number
  helpTime:number
  pauseTime:number
  mapIndex:number
  path:number[]
  childRole?:Role
  parentRole?:Role
  activePlayer?:Player
  leader?:Player
  leaderConfirmed?:boolean
  contributors?:Player[]
}

// The two banks and six possible footholds share river-local (x,z) coordinates
// with the 3D scene. A safe step can cross one gap, never skip a column.
export const start = {x:-1.8,z:0}, finish = {x:1.8,z:0}
export const sockets:Point[] = [
  {x:-.9,z:.48},{x:0,z:.68},{x:.9,z:.48},
  {x:-.9,z:-.48},{x:0,z:-.68},{x:.9,z:-.48}
]
export function steppingPath(placed:ReadonlySet<number>): Point[] | null {
  if(placed.size!==3) return null
  const stones=[...placed].map(i=>sockets[i]).sort((a,b)=>a.x-b.x)
  const path=[start,...stones,finish]
  return path.every((p,i)=>!i||distance(p,path[i-1])<=1.12) ? path : null
}

export function bridgeIssue(row:readonly Board[]):string {
  if(row.includes('split'))return '这块树叶板有裂纹！取回它，换一块完好的。'
  if(row.length!==3)return '桥面还有缺口，摆满三块木板再试。'
  if(new Set(row).size!==3)return '每块木板只能用一次。'
  if(row[0]==='moon')return '月亮不能排第一。试试让它往后站。'
  if(Math.abs(row.indexOf('sun')-row.indexOf('leaf'))!==1)return '太阳和树叶被隔开了，让它们挨在一起吧。'
  return ''
}

export class Adventure {
  readonly tracks = new Set<Track>()
  stage:Stage='camp'
  coop=false
  difficulty:Difficulty='normal'
  role:Role='explorer'
  childRole:Role='explorer'
  parentRole:Role='explorer'
  activePlayer:Player='child'
  leader:Player='child'
  leaderConfirmed=false
  readonly contributors=new Set<Player>()
  method:Crossing='bridge'
  readonly planks:Board[]=[]
  readonly stones=new Set<number>()
  readonly flipped=new Set<Board>()
  readonly completed=new Set<Crossing>()
  inspected=false
  anchored=false
  helpCount=0
  readonly badges=new Set<string>()
  playTime=0
  echoRound=0
  helpTime=0
  pauseTime=0
  mapIndex=0
  path=[0]

  constructor(options:AdventureOptions={}) {
    this.reset(options)
  }

  reset(options:AdventureOptions={}) {
    this.stage='camp'
    this.coop=options.coop??false
    this.difficulty=options.difficulty??'normal'
    this.childRole=this.coop?'explorer':'explorer'
    this.parentRole=this.coop?'navigator':'explorer'
    this.activePlayer='child'
    this.leader='child'
    this.role=this.coop?'explorer':'explorer'
    this.method='bridge'
    this.tracks.clear()
    this.planks.splice(0,this.planks.length)
    this.stones.clear()
    this.flipped.clear()
    this.completed.clear()
    this.badges.clear()
    this.inspected=false
    this.anchored=false
    this.helpCount=0
    this.playTime=0
    this.echoRound=0
    this.helpTime=0
    this.pauseTime=0
    this.mapIndex=0
    this.path=[0]
    this.leaderConfirmed=false
    this.contributors.clear()
  }

  startTrail() {
    if(this.stage==='camp')this.stage='trail'
  }

  private roleBlocked(action:RoleAction,message:string) {
    return this.coop&&!can(this.role,action)?`现在是${roleName(this.role)}，请换人操作，让${message}来帮忙。`:''
  }
  private touched() {
    this.contributors.add(this.activePlayer)
  }

  setRole(role:Role) {
    if(this.coop){
      if(this.activePlayer==='child')this.childRole=role
      else this.parentRole=role
    }
    this.role=role
  }
  setPlayerRole(player:Player,role:Role) {
    if(player==='child')this.childRole=role
    else this.parentRole=role
    if(player===this.activePlayer)this.role=role
  }
  switchPlayer() {
    if(!this.coop)return
    this.activePlayer=this.activePlayer==='child'?'parent':'child'
    this.role=this.activePlayer==='child'?this.childRole:this.parentRole
  }
  toggleLeader() {
    if(!this.coop)return
    this.leader=this.leader==='child'?'parent':'child'
    this.leaderConfirmed=false
  }
  confirmLeader():string {
    if(!this.coop)return ''
    if(this.activePlayer!==this.leader)return `现在由${playerName(this.activePlayer)}操作，请换人操作或交接小队长。`
    this.leaderConfirmed=true
    this.touched()
    return ''
  }

  choose(track:Track):string {
    if(this.stage!=='trail'||this.tracks.size<2)return '先用放大镜比较两种脚印。'
    if(track==='三趾印')return '这串脚印在倒下的树前停住了。再看看另一条路。'
    if(this.mapIndex<mapCount(this.difficulty))return '地图'
    this.stage='build'
    this.method='bridge'
    this.inspected=false
    this.anchored=false
    this.leaderConfirmed=false
    return ''
  }

  walkMap(next:number){
    const map=maps[this.mapIndex]
    if(this.stage!=='trail'||this.tracks.size!==2||this.mapIndex>=mapCount(this.difficulty))return '先找到足迹吧。'
    const problem=directions(map.rows,this.path,next)
    if(problem)return problem
    this.path.push(next)
    if(map.rows.join('')[next]==='F'){
      this.mapIndex++
      this.path=[0]
      if(this.mapIndex===mapCount(this.difficulty)){
        this.badges.add('小小领航员')
        this.choose('圆脚印')
      }
    }
    return ''
  }

  setMethod(method:Crossing):string {
    if(this.stage!=='build'&&this.stage!=='arrived')return '现在还不能改用其他路线。'
    if(this.method===method)return ''
    this.stage='build'
    this.method=method
    this.inspected=false
    this.anchored=false
    this.leaderConfirmed=false
    return ''
  }

  toggleBoard(piece:Board):string {
    if(this.stage!=='build'||this.method!=='bridge')return ''
    const blocked=this.roleBlocked('build','探险家或工程师')
    if(blocked)return blocked
    const i=this.planks.indexOf(piece)
    if(i!==-1){this.planks.splice(i,1);this.anchored=false;this.leaderConfirmed=false;this.touched();return ''}
    if(this.planks.length===3)return '桥上已经摆满了。先点一块木板把它取回。'
    this.planks.push(piece)
    this.anchored=false
    this.leaderConfirmed=false
    this.touched()
    if(piece==='split'){
      this.flipped.add(piece)
      return bridgeIssue(this.planks)
    }
    return ''
  }

  toggleStone(i:number):string {
    if(this.stage!=='build'||this.method!=='stones'||!sockets[i])return ''
    const blocked=this.roleBlocked('stone','探险家、工程师或恐龙语者')
    if(blocked)return blocked
    if(this.stones.delete(i)){this.anchored=false;this.leaderConfirmed=false;this.touched();return ''}
    if(this.stones.size===3)return '石头用完了。点已放的石头，换一个位置。'
    this.stones.add(i)
    this.anchored=false
    this.leaderConfirmed=false
    this.touched()
    return ''
  }

  inspectBoards():string {
    if(this.stage!=='build'||this.method!=='bridge')return '现在没有待检查的木板。'
    const blocked=this.roleBlocked('inspect','探险家、观察员或博物学家')
    if(blocked)return blocked
    this.inspected=true
    for(const piece of boards)this.flipped.add(piece)
    this.touched()
    return ''
  }

  anchor():string {
    if(this.stage!=='build')return ''
    const blocked=this.roleBlocked('anchor','探险家或领航员')
    if(blocked)return blocked
    if(this.method==='bridge'&&!this.inspected)return '请负责观察的同伴先翻面检查木板。'
    if(this.method==='bridge'&&bridgeIssue(this.planks))return bridgeIssue(this.planks)
    if(this.method==='stones'&&!steppingPath(this.stones))return '请负责摆石的同伴把三块石头连成一条路。'
    this.anchored=true
    this.touched()
    return ''
  }

  tryCross():string {
    if(this.stage!=='build')return '现在还不能过河。'
    if(this.coop){
      if(this.method==='bridge'&&!this.inspected)return '请负责观察的同伴先翻面检查木板。'
      if(!this.anchored)return this.method==='bridge'?'请负责领航的同伴看图纸，固定桥端。':'请负责领航的同伴看石头之间的距离，再确认路线。'
      if(this.contributors.size<2)return '同伴有自己的任务。请换人操作，一起检查和摆放。'
      if(!this.leaderConfirmed)return '请小队长确认出发。'
    }
    if(this.method==='bridge'){
      const issue=bridgeIssue(this.planks)
      if(issue)return issue
    }else{
      if(this.stones.size<3)return '还缺少落脚点，让豆豆再推石头吧。'
      if(!steppingPath(this.stones))return '有一步跨得太远。把石头再靠近一点，让两岸连起来。'
    }
    this.stage='crossing'
    return ''
  }

  arrive(){
    if(this.stage!=='crossing')return
    this.completed.add(this.method)
    this.badges.add(this.method==='bridge'?'小小工程师':'最佳搭档')
    if(this.completed.size===2)this.badges.add('奇思妙想')
    if(this.coop){this.badges.add('合作小队');if(this.leader==='child')this.badges.add('小小队长')}
    this.stage='arrived'
  }

  reunite():string {
    if(this.stage!=='arrived')return '先到对岸找家人。'
    this.stage='reunion'
    this.badges.add('火眼金睛')
    this.badges.add('小小探险家')
    return ''
  }

  returnCamp():string {
    if(this.stage!=='reunion')return '先找到豆豆的家人。'
    this.stage='returned'
    return ''
  }

  snapshot():SavedGame {
    return {
      version:1,
      stage:this.stage,
      coop:this.coop,
      difficulty:this.difficulty,
      role:this.role,
      tracks:[...this.tracks],
      method:this.method,
      planks:[...this.planks],
      stones:[...this.stones],
      flipped:[...this.flipped],
      inspected:this.inspected,
      anchored:this.anchored,
      completed:[...this.completed],
      helpCount:this.helpCount,
      badges:[...this.badges],
      playTime:this.playTime,
      echoRound:this.echoRound,
      helpTime:this.helpTime,
      pauseTime:this.pauseTime,
      mapIndex:this.mapIndex,
      path:[...this.path],
      childRole:this.childRole,
      parentRole:this.parentRole,
      activePlayer:this.activePlayer,
      leader:this.leader,
      leaderConfirmed:this.leaderConfirmed,
      contributors:[...this.contributors],
    }
  }

  restore(data:SavedGame) {
    this.reset({coop:data.coop,difficulty:data.difficulty})
    this.stage=data.stage
    this.childRole=data.childRole??(data.role==='navigator'?'navigator':'explorer')
    this.parentRole=data.parentRole??'navigator'
    this.activePlayer=data.activePlayer??'child'
    this.leader=data.leader??'child'
    this.role=data.role??(this.activePlayer==='child'?this.childRole:this.parentRole)
    this.contributors.clear()
    for(const player of data.contributors??[])if(player==='child'||player==='parent')this.contributors.add(player)
    this.leaderConfirmed=!!data.leaderConfirmed
    this.method=data.method
    this.tracks.clear();for(const value of data.tracks)if(value==='三趾印'||value==='圆脚印')this.tracks.add(value)
    this.planks.splice(0,this.planks.length,...data.planks.filter(value=>boards.includes(value)))
    this.stones.clear();for(const value of data.stones)if(sockets[value])this.stones.add(value)
    this.flipped.clear();for(const value of data.flipped)if(boards.includes(value))this.flipped.add(value)
    this.completed.clear();for(const value of data.completed)if(value==='bridge'||value==='stones')this.completed.add(value)
    this.badges.clear();for(const value of data.badges)this.badges.add(value)
    this.inspected=!!data.inspected
    this.anchored=!!data.anchored
    this.helpCount=Math.max(0,Number(data.helpCount)||0)
    this.playTime=Math.max(0,Number(data.playTime)||0)
    this.echoRound=data.echoRound??0
    this.helpTime=data.helpTime??0
    this.pauseTime=data.pauseTime??0
    this.mapIndex=data.mapIndex??0
    this.path=data.path?.slice()??[0]
  }
}
