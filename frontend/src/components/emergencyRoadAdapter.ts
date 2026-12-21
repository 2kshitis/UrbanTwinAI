import type {RoadNetwork,RoadMetrics} from './TrafficMap'
import type {Edge} from './emergencyRouting'
import {distanceKm} from './emergencyCandidates'
import { dataUrl } from '../config'
export type RoadEdge=Edge & {geometry:[number,number][];observed:boolean}
export function adaptRoads(network:RoadNetwork,metrics:Record<string,RoadMetrics>,topology:Record<string,{from:string;to:string}>):RoadEdge[]{
 return network.features.flatMap(f=>{
  const p=f.properties
  if(!p.passenger_access||f.geometry.type!=='LineString'||f.geometry.coordinates.length<2)return []
  const geometry=f.geometry.coordinates.map(c=>[c[1],c[0]] as [number,number])
  if(geometry.some(c=>!c.every(Number.isFinite)))return []
  const km=p.length_m/1000
  const measured=metrics[p.edge_id]?.speed_kmh
  const observed=typeof measured==='number'&&Number.isFinite(measured)&&measured>=0
  const speedKmh=observed?Math.max(1,measured):p.speed_limit_kmh
  const junction=topology[p.edge_id]
  if(!junction)return []
  const {from,to}=junction
  if(from===to||!Number.isFinite(km)||km<=0||!Number.isFinite(speedKmh)||speedKmh<=0)return []
  return [{id:p.edge_id,from,to,km,speedKmh,geometry,observed}]
 })
}
export function nearestNode(edges:RoadEdge[],point:[number,number],maxKm=0.5){
 let best:{id:string;distanceKm:number}|null=null
 for(const e of edges){
  for(const [id,p] of [[e.from,e.geometry[0]],[e.to,e.geometry[e.geometry.length-1]]] as [string,[number,number]][]){
   const d=distanceKm(point,p)
   if(d<=maxKm&&(!best||d<best.distanceKm))best={id,distanceKm:d}
  }
 }
 return best
}
export async function loadRoutingData(signal:AbortSignal){
 const [network,timeline,topology]=await Promise.all([dataUrl('traffic_roads.geojson'),dataUrl('traffic_timeline.json'),dataUrl('emergency/topology.json')].map(async path=>{
  const r=await fetch(path,{signal});if(!r.ok)throw Error('Routing dataset unavailable: '+path);return r.json()
 }))
 if(!Array.isArray(network.features)||!Array.isArray(timeline.frames)||!timeline.frames.length)throw Error('Invalid routing dataset')
 return {topology:topology as Record<string,{from:string;to:string}>,network:network as RoadNetwork,frames:timeline.frames as {begin:number;end:number;roads:Record<string,RoadMetrics>}[]}
}

export function nearbyNodes(edges:RoadEdge[],point:[number,number],maxKm=0.5,limit=12){
 const nodes=new Map<string,number>()
 for(const e of edges){
  for(const [id,p] of [[e.from,e.geometry[0]],[e.to,e.geometry[e.geometry.length-1]]] as [string,[number,number]][]){
   const d=distanceKm(point,p)
   if(d<=maxKm)nodes.set(id,Math.min(d,nodes.get(id)??Infinity))
  }
 }
 return [...nodes].map(([id,distanceKm])=>({id,distanceKm})).sort((a,b)=>a.distanceKm-b.distanceKm).slice(0,limit)
}
