import type {IncomingMessage,ServerResponse} from 'node:http'
/** Legacy SePay/Casso/Upstash flow is retired. No order, lookup or license mint. */
export function retiredProApi(_req:IncomingMessage,res:ServerResponse){
 res.statusCode=410;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store')
 res.end(JSON.stringify({error:{code:'LEGACY_BILLING_RETIRED',message:'Use authenticated EXE Premium 30-day billing.'}}))
}
