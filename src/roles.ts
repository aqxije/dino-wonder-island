export type Role='explorer'|'observer'|'navigator'|'engineer'|'whisperer'|'naturalist'
export type Player='child'|'parent'

export interface RoleInfo {
  id:Role
  name:string
  symbol:string
  hint:string
}

export type CoopGuideStep=1|2|3|4

export interface CoopGuideCopy {
  step:CoopGuideStep
  title:string
  copy:string
}

export const roleList:RoleInfo[]=[
  {id:'explorer',name:'探险家',symbol:'🧭',hint:'所有基础操作，适合单人或在旁协助'},
  {id:'observer',name:'观察员',symbol:'🔍',hint:'翻面检查、发现藏起来的细节'},
  {id:'navigator',name:'领航员',symbol:'🗺️',hint:'看图纸、规划路线、固定桥端'},
  {id:'engineer',name:'工程师',symbol:'🔨',hint:'选木板、铺桥面、摆放石头'},
  {id:'whisperer',name:'恐龙语者',symbol:'🦕',hint:'指挥豆豆、理解叫声和石头落点'},
  {id:'naturalist',name:'博物学家',symbol:'🌿',hint:'辨认足迹、泥土、纹理和材料'}
]
export const ROLE_IDS=roleList.map(role=>role.id)
const roleNames=Object.fromEntries(roleList.map(role=>[role.id,role.name])) as Record<Role,string>
export const playerName=(player:Player)=>player==='child'?'孩子':'家长'
export const roleName=(role:Role)=>roleNames[role]

export function coopGuide(
  step:CoopGuideStep,
  context:{stage:string;activePlayer:Player;role:Role;leader:Player},
):CoopGuideCopy {
  const who=playerName(context.activePlayer)
  const other=playerName(context.activePlayer==='child'?'parent':'child')
  const role=roleName(context.role)
  const leader=playerName(context.leader)
  if(step===1)return {
    step,
    title:'确认谁操作',
    copy:`现在轮到${who}（${role}）。要换搭档，点“① 换人”；确定后点“② 职业”。`,
  }
  if(step===2)return {
    step,
    title:'选择职业',
    copy:`现在轮到${who}（${role}）。点“② 职业”选分工，再点“③ 分工笔记”。`,
  }
  if(step===3)return {
    step,
    title:'看分工线索',
    copy:`现在轮到${who}（${role}）。点“③ 分工笔记”，把看到的线索告诉${other}。`,
  }
  return {
    step,
    title:'小队长确认',
    copy:context.stage==='build'
      ?`现在轮到${who}（${role}）。双方都准备好后，由${leader}担任小队长。过河前点“④ 队长”交接，再由小队长确认出发。`
      :`现在轮到${who}（${role}）。双方把线索说完后，由${leader}担任小队长；到河谷后再完成队长确认。`,
  }
}

export type RoleAction='inspect'|'build'|'anchor'|'stone'|'echo'
const capabilities:Record<Role,Record<RoleAction,boolean>>={
  explorer:{inspect:true,build:true,anchor:true,stone:true,echo:true},
  observer:{inspect:true,build:false,anchor:false,stone:false,echo:false},
  navigator:{inspect:false,build:false,anchor:true,stone:false,echo:false},
  engineer:{inspect:false,build:true,anchor:false,stone:true,echo:false},
  whisperer:{inspect:false,build:false,anchor:false,stone:true,echo:true},
  naturalist:{inspect:true,build:false,anchor:false,stone:false,echo:true}
}
export const can=(role:Role,action:RoleAction)=>capabilities[role][action]

export function roleClue(role:Role,stage:string,method:string){
  const bridge=method==='bridge'
  const clues:Record<Role,string>={
    explorer:stage==='trail'
      ? '把脚印的形状、泥土和周围痕迹合在一起判断。'
      : bridge?'先看材料，再和同伴确认桥面的位置。':'先看两岸距离，再找能让豆豆落脚的位置。',
    observer:stage==='trail'
      ? '圆脚印里有亮亮的水珠，三趾印旁的树皮是干的。'
      : bridge?'有裂纹的木板背面会出现断开的花纹，翻面时要细看。':'留意哪些落脚点表面不平，那样会摇动。',
    navigator:stage==='trail'
      ? '地图要先找齐所有树叶，再去小旗；深水格不能走。'
      : bridge?'图纸说：月亮不能排第一，太阳和树叶要相邻。':'每一步只能走到相邻的一列，岸边到第一块石头也要够近。',
    engineer:stage==='trail'
      ? '倒下的树挡住了左边通道，过河要预留材料位置。'
      : bridge?'裂纹板不能承重；每次改放木板后，桥端都要重新确认。':'三块石头要在同一排，先摆两边再补中间。',
    whisperer:stage==='trail'
      ? '豆豆在水边闻到了气味，圆脚印通向溪流。'
      : bridge?'豆豆说：踩到裂纹板会摇动，要挑完好的板。':'豆豆能跨到旁边一列，点水中的加号可以请它推石头。',
    naturalist:stage==='trail'
      ? '湿泥里的脚印更清楚，干泥里的脚印边缘比较脆。'
      : bridge?'两块树叶板中，纹理断开的那块有裂纹。':'石头的平整面朝上才适合落脚，表面湿滑的石头要避开。'
  }
  return clues[role]
}
