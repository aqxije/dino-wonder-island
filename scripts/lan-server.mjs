#!/usr/bin/env node
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { randomBytes, randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyAction,
  createRoom,
  isValidRoomCode,
  joinRoom,
  normalizePlayerName,
  normalizeRoomCode,
  setPlayerOnline,
  snapshotFor,
} from '../src/lan.ts'

const SCRIPT_DIR=dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT=resolve(SCRIPT_DIR,'..')
const DEFAULT_ROOT=join(PROJECT_ROOT,'dist')
const CODE_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const MAX_BODY_BYTES=16*1024
const DEFAULT_PORT=4175

class HttpError extends Error {
  constructor(status,message,extra={}){
    super(message)
    this.status=status
    this.extra=extra
  }
}

function parseArgs(argv){
  const args={}
  for(let index=0;index<argv.length;index++){
    const value=argv[index]
    if(value==='--port')args.port=Number(argv[++index])
    else if(value==='--host')args.host=argv[++index]
    else if(value==='--root')args.root=resolve(argv[++index])
  }
  if(args.port!==undefined&&(!Number.isInteger(args.port)||args.port<0||args.port>65535))
    throw new Error('端口必须是 0～65535 的整数。')
  return args
}

function roomCode(){
  let code=''
  for(let index=0;index<6;index++)code+=CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return code
}

function newToken(){return randomBytes(24).toString('base64url')}
function newPlayerId(){return 'player-'+randomBytes(8).toString('hex')}

function securityHeaders(extra={}){
  return {
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer',
    ...extra,
  }
}

function sendJson(res,status,data,extraHeaders={}){
  if(res.writableEnded)return
  const body=Buffer.from(JSON.stringify(data))
  res.writeHead(status,securityHeaders({
    'Content-Type':'application/json; charset=utf-8',
    'Content-Length':body.length,
    'Cache-Control':'no-store',
    ...extraHeaders,
  }))
  res.end(body)
}

function sendText(res,status,text,extraHeaders={}){
  if(res.writableEnded)return
  const body=Buffer.from(text)
  res.writeHead(status,securityHeaders({
    'Content-Type':'text/plain; charset=utf-8',
    'Content-Length':body.length,
    'Cache-Control':'no-store',
    ...extraHeaders,
  }))
  res.end(body)
}

function writeEvent(res,event,data){
  if(res.writableEnded||res.destroyed)return false
  try{
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    return true
  }catch{
    return false
  }
}

function hasDangerousKeys(value,depth=0){
  if(depth>16)return true
  if(!value||typeof value!=='object')return false
  for(const key of Object.keys(value)){
    if(key==='__proto__'||key==='prototype'||key==='constructor')return true
    if(hasDangerousKeys(value[key],depth+1))return true
  }
  return false
}

async function readJson(req,limit=MAX_BODY_BYTES){
  const contentType=String(req.headers['content-type']??'').split(';')[0].trim().toLowerCase()
  if(contentType!=='application/json')throw new HttpError(415,'请求必须使用 application/json。')
  const declared=Number(req.headers['content-length'])
  if(Number.isFinite(declared)&&declared>limit){
    req.resume()
    throw new HttpError(413,'请求内容过大。')
  }
  const chunks=[]
  let total=0
  for await(const chunk of req){
    total+=chunk.length
    if(total>limit)throw new HttpError(413,'请求内容过大。')
    chunks.push(chunk)
  }
  if(!total)throw new HttpError(400,'缺少 JSON 请求内容。')
  let parsed
  try{parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'))}
  catch{throw new HttpError(400,'JSON 格式无效。')}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||hasDangerousKeys(parsed))
    throw new HttpError(400,'JSON 请求内容无效。')
  return parsed
}

function assertSameOrigin(req){
  const origin=req.headers.origin
  if(origin===undefined)return
  let parsed
  try{parsed=new URL(origin)}
  catch{throw new HttpError(403,'请求来源不被允许。')}
  if(parsed.host.toLowerCase()!==String(req.headers.host??'').toLowerCase())
    throw new HttpError(403,'请求来源不被允许。')
}

function actionCode(result){
  return typeof result?.code==='string'&&result.code?result.code:'invalid'
}

function actionStatus(code){
  if(code==='conflict')return 409
  if(code==='forbidden'||code==='stale_player')return 403
  return 400
}

const MIME_TYPES=new Map(Object.entries({
  '.css':'text/css; charset=utf-8',
  '.gif':'image/gif',
  '.html':'text/html; charset=utf-8',
  '.ico':'image/x-icon',
  '.jpeg':'image/jpeg',
  '.jpg':'image/jpeg',
  '.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8',
  '.mp3':'audio/mpeg',
  '.png':'image/png',
  '.svg':'image/svg+xml',
  '.txt':'text/plain; charset=utf-8',
  '.wav':'audio/wav',
  '.webmanifest':'application/manifest+json; charset=utf-8',
  '.woff2':'font/woff2',
}))

function contentType(path){return MIME_TYPES.get(extname(path).toLowerCase())??'application/octet-stream'}

function cacheControl(pathname){
  if(pathname==='/'||pathname==='/index.html'||pathname==='/sw.js'||pathname==='/manifest.webmanifest')
    return 'no-cache'
  if(pathname.startsWith('/assets/'))return 'public, max-age=31536000, immutable'
  return 'public, max-age=3600'
}

function parseRange(header,size){
  if(typeof header!=='string')return null
  const match=/^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if(!match)throw new HttpError(416,'请求的字节范围无效。',{'Content-Range':`bytes */${size}`})
  const [,rawStart,rawEnd]=match
  if(!rawStart&&!rawEnd)throw new HttpError(416,'请求的字节范围无效。',{'Content-Range':`bytes */${size}`})
  let start,end
  if(!rawStart){
    const suffix=Number(rawEnd)
    if(!Number.isSafeInteger(suffix)||suffix<=0)
      throw new HttpError(416,'请求的字节范围无效。',{'Content-Range':`bytes */${size}`})
    start=Math.max(0,size-suffix)
    end=size-1
  }else{
    start=Number(rawStart)
    end=rawEnd?Number(rawEnd):size-1
  }
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)
    throw new HttpError(416,'请求的字节范围无效。',{'Content-Range':`bytes */${size}`})
  end=Math.min(end,size-1)
  return {start,end}
}

function lanUrls(port){
  const urls=[]
  for(const entries of Object.values(networkInterfaces())){
    for(const entry of entries??[]){
      if(entry.family==='IPv4'&&!entry.internal)urls.push(`http://${entry.address}:${port}/`)
    }
  }
  return [...new Set(urls)]
}
function privateIpv4(address){
  const octets=address.split('.').map(Number)
  return octets[0]===10||(octets[0]===172&&octets[1]>=16&&octets[1]<=31)||(octets[0]===192&&octets[1]===168)
}
function inviteUrls(port,host){
  if(host!=='0.0.0.0'&&host!=='::')return []
  return lanUrls(port).sort((left,right)=>Number(privateIpv4(new URL(right).hostname))-Number(privateIpv4(new URL(left).hostname)))
}

export function createLanServer({
  root=DEFAULT_ROOT,
  port=0,
  host='127.0.0.1',
  roomTtlMs=30*60*1000,
  offlineGraceMs=600,
  initialOfflineMs=1500,
  pollOfflineMs=5000,
  heartbeatMs=10_000,
  maxRooms=100,
  logger=null,
}={}){
  if(!Number.isInteger(port)||port<0||port>65535)throw new Error('端口无效。')
  if(!Number.isFinite(roomTtlMs)||roomTtlMs<=0)throw new Error('房间保留时间无效。')
  if(!Number.isFinite(offlineGraceMs)||offlineGraceMs<0)throw new Error('离线宽限时间无效。')
  if(!Number.isFinite(initialOfflineMs)||initialOfflineMs<=0)throw new Error('初始离线时间无效。')
  if(!Number.isFinite(pollOfflineMs)||pollOfflineMs<=0)throw new Error('轮询离线时间无效。')
  if(!Number.isFinite(heartbeatMs)||heartbeatMs<=0)throw new Error('心跳间隔无效。')
  if(!Number.isInteger(maxRooms)||maxRooms<1)throw new Error('房间上限无效。')

  const staticRoot=resolve(root)
  const rooms=new Map()
  const tokensByRoom=new Map()
  const joinsByRoom=new Map()
  const connectionsByToken=new Map()
  const offlineTimers=new Map()
  let listening=false
  let closing=false
  let boundAddress=null
  let realStaticRoot=staticRoot

  function getRoom(code){
    const room=rooms.get(code)
    return room??null
  }

  function removeRoom(code){
    const tokens=tokensByRoom.get(code)
    if(tokens){
      for(const token of tokens.keys()){
        const timer=offlineTimers.get(token)
        if(timer)clearTimeout(timer)
        offlineTimers.delete(token)
        const responses=connectionsByToken.get(token)
        if(responses){
          for(const response of responses){
            if(!response.writableEnded)response.end()
          }
        }
        connectionsByToken.delete(token)
      }
    }
    tokensByRoom.delete(code)
    joinsByRoom.delete(code)
    rooms.delete(code)
  }

  function pruneExpiredRooms(now=Date.now()){
    for(const [code,room] of [...rooms]){
      if(now-room.updatedAt>=roomTtlMs)removeRoom(code)
    }
  }

  function playerForToken(code,token){
    return tokensByRoom.get(code)?.get(token)??null
  }

  function snapshotForToken(code,token){
    const room=getRoom(code)
    const playerId=playerForToken(code,token)
    if(!room||!playerId)return null
    return snapshotFor(room,playerId)
  }

  function notePollingPresence(code,token){
    if((connectionsByToken.get(token)?.size??0)>0)return
    const room=getRoom(code)
    const playerId=playerForToken(code,token)
    if(!room||!playerId)return
    const next=setPlayerOnline(room,playerId,true,Date.now())
    if(next!==room&&next.revision!==room.revision){
      rooms.set(code,next)
      broadcast(code)
    }
    const timer=offlineTimers.get(token)
    if(timer)clearTimeout(timer)
    scheduleOffline(code,token,pollOfflineMs)
  }

  function broadcast(code){
    const tokens=tokensByRoom.get(code)
    if(!tokens)return
    for(const token of tokens.keys()){
      const responses=connectionsByToken.get(token)
      if(!responses?.size)continue
      const snapshot=snapshotForToken(code,token)
      if(!snapshot)continue
      for(const response of [...responses]){
        if(!writeEvent(response,'snapshot',snapshot))responses.delete(response)
      }
      if(!responses.size){
        connectionsByToken.delete(token)
        scheduleOffline(code,token)
      }
    }
  }

  function scheduleOffline(code,token,delay=offlineGraceMs){
    if(closing)return
    const existing=offlineTimers.get(token)
    if(existing)clearTimeout(existing)
    const timer=setTimeout(()=>{
      offlineTimers.delete(token)
      if(closing||(connectionsByToken.get(token)?.size??0)>0)return
      const room=getRoom(code)
      const playerId=playerForToken(code,token)
      if(!room||!playerId)return
      const next=setPlayerOnline(room,playerId,false,Date.now())
      if(next!==room&&next.revision!==room.revision){
        rooms.set(code,next)
        broadcast(code)
      }
    },delay)
    timer.unref?.()
    offlineTimers.set(token,timer)
  }

  function newUniqueCode(){
    for(let attempt=0;attempt<50;attempt++){
      const code=roomCode()
      if(!rooms.has(code))return code
    }
    throw new HttpError(503,'暂时无法生成房间码，请稍后重试。')
  }

  function sseHeaders(extra={}){
    return securityHeaders({
      'Content-Type':'text/event-stream; charset=utf-8',
      'Cache-Control':'no-cache, no-transform',
      Connection:'keep-alive',
      'X-Accel-Buffering':'no',
      ...extra,
    })
  }

  async function openEvents(req,res,code,token){
    const playerId=playerForToken(code,token)
    const current=getRoom(code)
    if(!current||!playerId)throw new HttpError(403,'房间令牌无效。')
    const timer=offlineTimers.get(token)
    if(timer)clearTimeout(timer)
    offlineTimers.delete(token)
    req.socket.setTimeout(0)
    req.socket.setKeepAlive?.(true)
    res.writeHead(200,sseHeaders())
    res.flushHeaders?.()
    let set=connectionsByToken.get(token)
    if(!set){set=new Set();connectionsByToken.set(token,set)}
    set.add(res)
    let detached=false
    const detach=()=>{
      if(detached)return
      detached=true
      const active=connectionsByToken.get(token)
      active?.delete(res)
      if(active&&active.size===0){
        connectionsByToken.delete(token)
        scheduleOffline(code,token)
      }
    }
    req.on('close',detach)
    res.on('close',detach)
    res.on('error',detach)

    const next=setPlayerOnline(current,playerId,true,Date.now())
    if(next!==current&&next.revision!==current.revision){
      rooms.set(code,next)
      broadcast(code)
    }else{
      const snapshot=snapshotFor(current,playerId)
      if(snapshot)writeEvent(res,'snapshot',snapshot)
    }
  }

  async function serveStatic(req,res,url){
    if(req.method!=='GET'&&req.method!=='HEAD'){
      sendText(res,405,'此地址只支持 GET 或 HEAD。',{'Allow':'GET, HEAD'})
      return
    }
    let decoded
    try{decoded=decodeURIComponent(url.pathname)}
    catch{throw new HttpError(400,'路径格式无效。')}
    if(decoded.includes('\0')||decoded.includes('\\'))throw new HttpError(400,'路径格式无效。')
    const pathname=decoded==='/'?'/index.html':decoded
    const relative=pathname.replace(/^\/+/,'')
    const candidate=resolve(realStaticRoot,relative)
    if(candidate!==realStaticRoot&&!candidate.startsWith(realStaticRoot+sep))
      throw new HttpError(403,'不能访问项目目录之外的文件。')
    let info
    try{info=await stat(candidate)}
    catch(error){
      if(error?.code==='ENOENT'||error?.code==='ENOTDIR'){
        sendText(res,404,'文件不存在。')
        return
      }
      throw error
    }
    if(!info.isFile())throw new HttpError(404,'文件不存在。')
    let actual
    try{actual=await realpath(candidate)}
    catch{throw new HttpError(404,'文件不存在。')}
    if(actual!==realStaticRoot&&!actual.startsWith(realStaticRoot+sep))
      throw new HttpError(403,'不能访问项目目录之外的文件。')

    const headers=securityHeaders({
      'Content-Type':contentType(actual),
      'Cache-Control':cacheControl(pathname),
      'Accept-Ranges':'bytes',
    })
    const range=parseRange(req.headers.range,info.size)
    if(range){
      const length=range.end-range.start+1
      res.writeHead(206,{
        ...headers,
        'Content-Range':`bytes ${range.start}-${range.end}/${info.size}`,
        'Content-Length':length,
      })
      if(req.method==='HEAD')res.end()
      else createReadStream(actual,{start:range.start,end:range.end}).pipe(res)
      return
    }
    res.writeHead(200,{...headers,'Content-Length':info.size})
    if(req.method==='HEAD')res.end()
    else createReadStream(actual).pipe(res)
  }

  async function handleApi(req,res,url){
    const parts=url.pathname.split('/').filter(Boolean)
    if(parts[0]!=='api'||parts[1]!=='lan'||parts[2]!=='rooms')
      throw new HttpError(404,'接口不存在。')

    if(parts.length===3){
      if(req.method!=='POST')throw new HttpError(405,'此接口只支持 POST。')
      assertSameOrigin(req)
      const body=await readJson(req)
      pruneExpiredRooms()
      if(rooms.size>=maxRooms)throw new HttpError(429,'当前房间已满，请稍后再试。')
      const name=normalizePlayerName(body.name)
      const code=newUniqueCode()
      const hostId=newPlayerId()
      const token=newToken()
      const room=createRoom(code,hostId,name,Date.now())
      rooms.set(code,room)
      tokensByRoom.set(code,new Map([[token,hostId]]))
      scheduleOffline(code,token,initialOfflineMs)
      const boundPort=server.address()?.port??port
      sendJson(res,201,{code,token,playerId:hostId,lanUrls:inviteUrls(boundPort,host),snapshot:snapshotFor(room,hostId)})
      return
    }

    let code
    try{code=normalizeRoomCode(decodeURIComponent(parts[3]??''))}
    catch{throw new HttpError(400,'房间码无效。')}
    if(typeof code!=='string'||!isValidRoomCode(code))throw new HttpError(400,'房间码无效。')
    pruneExpiredRooms()
    const room=getRoom(code)
    if(!room)throw new HttpError(404,'没有找到这个房间。')

    const actionName=parts[4]
    if(parts.length===5&&actionName==='join'){
      if(req.method!=='POST')throw new HttpError(405,'此接口只支持 POST。')
      assertSameOrigin(req)
      const body=await readJson(req)
      const current=getRoom(code)
      if(!current)throw new HttpError(404,'没有找到这个房间。')
      if(body.joinKey!==undefined&&typeof body.joinKey!=='string')
        throw new HttpError(400,'加入请求编号无效。')
      const joinKey=typeof body.joinKey==='string'?body.joinKey.trim():''
      if(joinKey.length>128)throw new HttpError(400,'加入请求编号无效。')
      const boundPort=server.address()?.port??port
      const inviteBaseUrls=inviteUrls(boundPort,host)
      const replay=joinKey?joinsByRoom.get(code)?.get(joinKey):null
      if(replay&&playerForToken(code,replay.token)===replay.playerId){
        sendJson(res,200,{
          code,
          token:replay.token,
          playerId:replay.playerId,
          lanUrls:inviteBaseUrls,
          duplicate:true,
          snapshot:snapshotFor(current,replay.playerId),
        })
        return
      }
      const playerId=newPlayerId()
      const result=joinRoom(current,playerId,normalizePlayerName(body.name),Date.now())
      if(!result.ok){
        const status=result.code==='room_full'?409:400
        sendJson(res,status,{error:result.error??'无法加入房间。',code:result.code??'invalid'})
        return
      }
      const token=newToken()
      const tokenMap=tokensByRoom.get(code)
      tokenMap.set(token,playerId)
      if(joinKey){
        let joins=joinsByRoom.get(code)
        if(!joins){joins=new Map();joinsByRoom.set(code,joins)}
        joins.set(joinKey,{playerId,token})
      }
      rooms.set(code,result.room)
      scheduleOffline(code,token,initialOfflineMs)
      broadcast(code)
      sendJson(res,201,{code,token,playerId,lanUrls:inviteBaseUrls,snapshot:snapshotFor(result.room,playerId)})
      return
    }

    if(parts.length!==5)throw new HttpError(404,'接口不存在。')
    if(actionName==='events'){
      if(req.method!=='GET')throw new HttpError(405,'此接口只支持 GET。')
      const token=url.searchParams.get('token')??''
      if(!token)throw new HttpError(401,'缺少房间令牌。')
      if(playerForToken(code,token)===null)throw new HttpError(403,'房间令牌无效。')
      await openEvents(req,res,code,token)
      return
    }
    if(actionName==='snapshot'){
      if(req.method!=='GET')throw new HttpError(405,'此接口只支持 GET。')
      const token=url.searchParams.get('token')??''
      if(!token)throw new HttpError(401,'缺少房间令牌。')
      const snapshot=snapshotForToken(code,token)
      if(!snapshot)throw new HttpError(403,'房间令牌无效。')
      notePollingPresence(code,token)
      sendJson(res,200,{snapshot:snapshotForToken(code,token)??snapshot})
      return
    }
    if(actionName==='actions'){
      if(req.method!=='POST')throw new HttpError(405,'此接口只支持 POST。')
      assertSameOrigin(req)
      const token=String(req.headers['x-lan-token']??'')
      if(!token)throw new HttpError(401,'缺少房间令牌。')
      const playerId=playerForToken(code,token)
      if(playerId===null)throw new HttpError(403,'房间令牌无效。')
      const body=await readJson(req)
      if(typeof body.actionId!=='string'||!body.actionId||body.actionId.length>128||
        !Number.isInteger(body.expectedRevision)||body.expectedRevision<0||
        !body.action||typeof body.action!=='object'||Array.isArray(body.action))
        throw new HttpError(400,'动作请求格式无效。')
      const before=getRoom(code)
      const result=applyAction(before,playerId,body)
      const changed=result?.room&&result.room.revision!==before.revision
      if(changed)rooms.set(code,result.room)
      if(changed)broadcast(code)
      const latest=getRoom(code)
      const snapshot=snapshotFor(latest,playerId)
      if(result?.ok){
        sendJson(res,200,{snapshot,...(result.duplicate?{duplicate:true}:{})})
        return
      }
      const codeName=actionCode(result)
      const errorBody={
        error:result?.error??'动作没有成功。',
        code:codeName,
        ...(snapshot&&(codeName==='conflict'||codeName==='stale_player'||changed)?{snapshot}:{}),
      }
      sendJson(res,actionStatus(codeName),errorBody)
      return
    }
    throw new HttpError(404,'接口不存在。')
  }

  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url??'/',`http://${req.headers.host??'localhost'}`)
      if(url.pathname.startsWith('/api/'))await handleApi(req,res,url)
      else await serveStatic(req,res,url)
    }catch(error){
      if(error instanceof HttpError){
        sendJson(res,error.status,{error:error.message},error.extra)
      }else{
        logger?.error?.('LAN 房间服务发生内部错误。',error)
        if(!res.headersSent)sendJson(res,500,{error:'本地房间服务暂时出错。'})
        else res.end()
      }
    }
  })
  server.on('clientError',(_error,socket)=>{
    if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
  })

  const heartbeat=setInterval(()=>{
    for(const responses of connectionsByToken.values()){
      for(const response of [...responses]){
        if(response.writableEnded||response.destroyed){
          responses.delete(response)
          continue
        }
        try{response.write(': ping\n\n')}
        catch{responses.delete(response)}
      }
    }
  },heartbeatMs)
  heartbeat.unref?.()

  const cleanup=setInterval(()=>pruneExpiredRooms(),Math.max(50,Math.min(60_000,roomTtlMs/2)))
  cleanup.unref?.()

  const api={
    server,
    rooms,
    get address(){return boundAddress},
    async start(){
      if(listening)return api
      try{realStaticRoot=await realpath(staticRoot)}
      catch{throw new Error(`找不到静态资源目录：${staticRoot}`)}
      const info=await stat(realStaticRoot)
      if(!info.isDirectory())throw new Error(`静态资源路径不是目录：${staticRoot}`)
      await new Promise((resolveListen,rejectListen)=>{
        const onError=error=>{
          server.off('listening',onListening)
          rejectListen(error)
        }
        const onListening=()=>{
          server.off('error',onError)
          resolveListen()
        }
        server.once('error',onError)
        server.once('listening',onListening)
        server.listen(port,host)
      })
      const address=server.address()
      if(!address||typeof address==='string')throw new Error('无法读取本地房间服务地址。')
      const displayHost=host==='0.0.0.0'||host==='::'?'127.0.0.1':host
      boundAddress=`http://${displayHost}:${address.port}/`
      listening=true
      return api
    },
    async close(){
      if(closing)return
      closing=true
      clearInterval(heartbeat)
      clearInterval(cleanup)
      for(const timer of offlineTimers.values())clearTimeout(timer)
      offlineTimers.clear()
      for(const responses of connectionsByToken.values()){
        for(const response of responses){
          if(!response.writableEnded)response.end()
        }
      }
      connectionsByToken.clear()
      if(!listening)return
      await new Promise(resolveClose=>{
        server.close(()=>resolveClose())
        server.closeAllConnections?.()
      })
      listening=false
    },
  }
  return api
}

async function main(){
  const args=parseArgs(process.argv.slice(2))
  const port=args.port??DEFAULT_PORT
  const host=args.host??'0.0.0.0'
  const root=args.root??DEFAULT_ROOT
  const service=createLanServer({root,port,host,logger:console})
  try{
    await service.start()
  }catch(error){
    console.error(`无法启动家庭协作服务：${error.message}`)
    process.exitCode=1
    return
  }
  const address=service.server.address()
  console.log('奇迹龙岛 · 家庭协作服务已启动')
  console.log(`本机：${service.address}`)
  for(const url of lanUrls(address.port))console.log(`局域网：${url}`)
  console.log('保持这个窗口运行，同一 Wi‑Fi 下的设备可以打开上面的局域网地址。')
  const stop=async()=>{
    await service.close()
    process.exit(0)
  }
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
}

const invoked=process.argv[1]?resolve(process.argv[1]):''
if(invoked===fileURLToPath(import.meta.url))await main()
