import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createGuestSessions} from '../src/pro/server/guest.ts'
import {prepareWhatIf} from '../src/pro/server/what-if.ts'
import {createGame,roll,advance,canChoose} from '../src/game/engine.ts'
import {serializeLog} from '../src/game/log.ts'
import {eventsForGame} from '../src/data/events.ts'
import {MasterSessionManager} from '../src/game/master-session.ts'

test('guest quota identity persists in signed HttpOnly cookie, rejects tampering without Auth users',()=>{
 const session=createGuestSessions(Buffer.alloc(32,42)),first=session(undefined)
 assert.match(first.cookie!,/Secure; HttpOnly; SameSite=Lax/)
 assert.equal(session(first.cookie!.split(';')[0]).id,first.id)
 assert.throws(()=>session(first.cookie!.split(';')[0]+'x'))
 assert.throws(()=>createGuestSessions(Buffer.alloc(2)))
})
test('PR24 canonical What-if preview is deterministic, dedupable and cannot mutate save',()=>{
 let game=createGame('main-whatif-fixture',0)
 game=roll(advance(game))
 const option=eventsForGame(game).find(e=>e.id===game.eventId)?.options.find(o=>canChoose(game,o.id))
 assert.ok(option)
 const log=serializeLog(game),input={requestId:randomUUID(),log,optionId:option.id}
 const first=prepareWhatIf(input),again=prepareWhatIf(input)
 assert.deepEqual(first,again)
 assert.equal(serializeLog(game),log)
 assert.throws(()=>prepareWhatIf({...input,optionId:'forged-choice'}))
})
test('saved or Cloud Pro JSON cannot unlock chapters; verified account entitlement still requires progression',()=>{
 const manager=new MasterSessionManager()
 const license={token:'synthetic.token',orderCode:'PBPROAAAAAA',expiresAt:Date.now()+2592000000}
 manager.replaceSnapshot({...manager.getSnapshot(),tier:'pro',proLicense:license})
 manager.requireServerEntitlements()
 assert.equal(manager.getTier(),'free')
 assert.equal(manager.selectChapter('chapter-4'),false)
 manager.applyVerifiedProLicense(license)
 assert.equal(manager.getTier(),'pro')
 assert.equal(manager.selectChapter('chapter-4'),false)
 for(const id of ['chapter-1','chapter-2','chapter-3'])manager.markChapterProgress(id,'completed',1)
 assert.equal(manager.selectChapter('chapter-4'),true)
 assert.equal(manager.selectChapter('chapter-5'),false)
 manager.clearProLicense()
 assert.equal(manager.getTier(),'free')
 assert.equal(manager.selectChapter('chapter-4'),false)
})
