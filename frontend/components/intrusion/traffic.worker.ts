import {projectTraffic,type ProjectionRequest} from "./trafficProjection";
import type {Events,Score} from "../classification/explorers/EventExplorerMath";
type Input={type:"data";data:Events;scores:Score}|{type:"project";id:number;query:ProjectionRequest};
const ctx=self as unknown as {onmessage:((event:MessageEvent<Input>)=>void)|null;postMessage:(message:unknown,transfer?:Transferable[])=>void};
let events:Events|null=null,scores:Score|null=null;
ctx.onmessage=e=>{const msg=e.data;if(msg.type==="data"){events=msg.data;scores=msg.scores;return;}try{if(!events||scores===null)throw Error("No event data");const result=projectTraffic(events,scores,msg.query);ctx.postMessage({id:msg.id,result},[result.cloud.ids.buffer,result.cloud.positions.buffer,result.cloud.colors.buffer,result.radar.buffer,result.rare.buffer]);}catch(error){ctx.postMessage({id:msg.id,error:String(error)})}};
