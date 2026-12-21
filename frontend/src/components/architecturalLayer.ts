import { AmbientLight, HemisphereLight, BoxGeometry, CylinderGeometry, BufferGeometry, Line, LineDashedMaterial, MeshBasicMaterial, SphereGeometry, Camera, CanvasTexture, DirectionalLight, Matrix4, Mesh, MeshLambertMaterial, RepeatWrapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MercatorCoordinate } from 'maplibre-gl'
import type { CustomLayerInterface } from 'maplibre-gl'
import { createArchitecturalGeometry } from './architecturalGeometry'
import { CITY_LNGLAT } from '../config'

export function createArchitecturalLayer(features: GeoJSON.Feature[], lighting: 'day' | 'warm' | 'soft' | 'solar' = 'day', solar = {elevation: 45, azimuth: 135}, sunPath: {elevation: number; azimuth: number}[] = [], center: [number, number] = CITY_LNGLAT, groundOffsets?: ReadonlyMap<string, number>): CustomLayerInterface {
  const origin = MercatorCoordinate.fromLngLat(CITY_LNGLAT)
  const scale = origin.meterInMercatorCoordinateUnits()
  const transform = new Matrix4().makeTranslation(origin.x, origin.y, origin.z).scale(
    // East, north, up to Mercator east, south, up.
    new Vector3(scale, -scale, scale)
  )
  const scene = new Scene()
  const camera = new Camera()
  const roofs = [0xb6a48b, 0xb8b8ad, 0x929c9e, 0xa18b78, 0xd8c9af, 0x9ca5a8, 0x9e8b78, 0xb6a693, 0x788991].map(color => new MeshLambertMaterial({color}))
  const rooftopMaterial = new MeshLambertMaterial({color:0x747d78})
  const rooftopParts: BufferGeometry[] = []
  const textures: CanvasTexture[] = []
  const walls = [
    {wall:'#e6dfd1',glass:'#647b83',columns:2},
    {wall:'#d5d9d6',glass:'#536b75',columns:3},
    {wall:'#bac5ca',glass:'#455e6b',columns:4},
    {wall:'#c9ad90',glass:'#52656b',columns:2},
    {wall:'#e8d8bf',glass:'#607984',columns:3},
    {wall:'#c8d3d7',glass:'#536b76',columns:5},
    {wall:'#a6816d',glass:'#485b5c',columns:2},
    {wall:'#b9ad96',glass:'#4e6870',columns:3},
    {wall:'#9ba7a8',glass:'#455862',columns:6},
  ].map(style => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (!ctx) return new MeshLambertMaterial({color:style.wall})
    ctx.fillStyle = style.wall
    ctx.fillRect(0,0,256,256)
    const residential = style.columns === 2
    const masonry = style.columns === 3
    // Subtle deterministic plaster grain, shared by all buildings in this family.
    for (let i=0;i<900;i++) {
      ctx.fillStyle = i%2 ? 'rgba(70,55,40,0.045)' : 'rgba(255,255,255,0.09)'
      ctx.fillRect((i*73)%256,(i*137+Math.floor(i/256)*19)%256,2,2)
    }
    const bay = 256/style.columns
    for (let x=0;x<256;x+=bay) {
      if (residential) {
        if (style.wall === '#a6816d') {
          ctx.fillStyle = '#a77d63'
          for (let y=12;y<256;y+=24) ctx.fillRect(x,y,bay,2)
        }
        ctx.fillStyle='#a59b89'
        ctx.fillRect(x+bay*0.30,65,bay*0.40,110)
        ctx.fillStyle=style.glass
        ctx.fillRect(x+bay*0.34,71,bay*0.32,98)
        ctx.fillStyle='#e5dfd1'
        ctx.fillRect(x+bay*0.49,71,3,98)
        ctx.fillRect(x+bay*0.26,176,bay*0.48,6)
        continue
      }
      if (masonry) {
        ctx.fillStyle='#a59b89'
        ctx.fillRect(x+bay*0.15,42,bay*0.7,164)
        ctx.fillStyle=style.glass
        ctx.fillRect(x+bay*0.26,54,bay*0.48,136)
        ctx.fillStyle='#e5dfd1'
        ctx.fillRect(x+bay*0.49,54,3,136)
        ctx.fillRect(x+bay*0.12,200,bay*0.76,7)
        if (style.wall === '#e8d8bf') {
          ctx.fillStyle='#777b76'
          ctx.fillRect(x+bay*0.12,155,bay*0.76,4)
          for (let rail=x+bay*0.15;rail<x+bay*0.85;rail+=9) ctx.fillRect(rail,159,2,40)
        }
        continue
      }
      ctx.fillStyle='#777f82'
      ctx.fillRect(x+3,14,bay-6,220)
      ctx.fillStyle='#a6adae'
      ctx.fillRect(x+5,16,bay-10,210)
      const glass=ctx.createLinearGradient(x,16,x+bay,226)
      glass.addColorStop(0,'#aebfc4')
      glass.addColorStop(0.45,style.glass)
      glass.addColorStop(1,'#354a51')
      ctx.fillStyle=glass
      ctx.fillRect(x+9,20,bay-18,202)
      ctx.fillStyle='#d5d9d7'
      ctx.fillRect(x+bay/2,20,2,202)
      ctx.fillRect(x+5,226,bay-10,4)
      ctx.fillStyle='#f0ede5'
      ctx.fillRect(x+3,12,bay-6,3)
      ctx.fillStyle='#56636a'
      ctx.fillRect(x+9,218,bay-18,5)
      // Illustrative balcony railing on the warmer mid-rise facade.
      if (style.wall === '#e8d8bf') {
        ctx.fillStyle='#a4aaa8'
        ctx.fillRect(x+4,166,bay-8,4)
        for (let rail=x+8;rail<x+bay-6;rail+=10) ctx.fillRect(rail,170,2,45)
        ctx.fillStyle='#d0c4b1'
        ctx.fillRect(x+2,215,bay-4,12)
      }
    }
    // Baked illustrative floor-edge occlusion: no extra meshes or shadow passes.
    const floorShade = ctx.createLinearGradient(0,0,0,24)
    floorShade.addColorStop(0,'rgba(35,40,38,0.17)')
    floorShade.addColorStop(1,'rgba(35,40,38,0)')
    ctx.fillStyle = floorShade
    ctx.fillRect(0,0,256,24)
    ctx.fillStyle = 'rgba(255,250,235,0.16)'
    ctx.fillRect(0,252,256,4)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(1/8,1/3.2)
    texture.anisotropy = 4
    textures.push(texture)
    return new MeshLambertMaterial({map:texture})
  })
  const meshes: Mesh[] = []
  let renderer: WebGLRenderer | undefined
  const elevation = (lighting === 'solar' ? Math.max(0, solar.elevation) : 45) * Math.PI / 180
  const azimuth = (lighting === 'solar' ? solar.azimuth : 135) * Math.PI / 180
  const night = lighting === 'solar' && solar.elevation <= 0
  // Z is up in the local architectural coordinate system.
  const skyFill = new HemisphereLight(night ? 0xa5b8db : 0xe4efff, night ? 0x343a48 : 0xb9a58d, night ? 0.65 : lighting === 'soft' ? 1.15 : 0.7)
  skyFill.position.set(0, 0, 1)
  scene.add(skyFill)
  scene.add(new AmbientLight(0xffffff, night ? 0.15 : 0.25))
  const lowSun = lighting === 'solar' && solar.elevation < 15
  const sun = new DirectionalLight(lighting === 'warm' || lowSun ? 0xffd0a0 : 0xfff2dd, night ? 0 : lighting === 'soft' ? 0.5 : 1.8 * Math.sin(elevation))
  sun.position.set(Math.sin(azimuth)*Math.cos(elevation), Math.cos(azimuth)*Math.cos(elevation), Math.sin(elevation)).multiplyScalar(250)
  scene.add(sun)
  // Diagrammatic local sky dome, not a physical distance to the sun.
  const skyCenter = MercatorCoordinate.fromLngLat(center)
  const anchor = new Vector3((skyCenter.x-origin.x)/scale, (origin.y-skyCenter.y)/scale, 0)
  const skyPoint = (p: {elevation: number; azimuth: number}) => {
    const e = Math.max(0,p.elevation)*Math.PI/180
    const a = p.azimuth*Math.PI/180
    return new Vector3(Math.sin(a)*Math.cos(e),Math.cos(a)*Math.cos(e),Math.sin(e)).multiplyScalar(220).add(anchor)
  }
  const skyGeometry = new BufferGeometry().setFromPoints(sunPath.filter(p => p.elevation >= 0).map(skyPoint))
  const skyMaterial = new LineDashedMaterial({color:0xe5ad45,dashSize:5,gapSize:4,depthTest:true})
  const arc = new Line(skyGeometry,skyMaterial)
  arc.computeLineDistances()
  const markerGeometry = new SphereGeometry(7,16,12)
  const markerMaterial = new MeshBasicMaterial({color:0xffce58})
  const marker = new Mesh(markerGeometry,markerMaterial)
  if (lighting === 'solar') {
    if (sunPath.filter(p => p.elevation >= 0).length > 1) scene.add(arc)
    if (solar.elevation > 0) {
      marker.position.copy(skyPoint(solar))
      scene.add(marker)
    }
  }
  return {
    id: 'architectural-three-preview',
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      renderer = new WebGLRenderer({canvas: map.getCanvas(), context: gl as WebGL2RenderingContext})
      renderer.autoClear = false
      const batches: BufferGeometry[][] = walls.map(() => [])
      let count = 0
      for (const f of features.slice(0, 1800)) {
        const height = Number(f.properties?.height)
        const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []
        for (const polygon of polygons) {
          if (count >= 1800) break
          const geometry = createArchitecturalGeometry(polygon, origin, height)
          if (!geometry) continue
          // Optional local vertical offset in rendered metres, shared by roof equipment.
          const ground = groundOffsets?.get(String(f.properties?.building_id)) ?? 0
          if (Number.isFinite(ground) && ground !== 0) {
            geometry.translate(0, 0, ground)
            geometry.computeBoundingBox()
          }
          const key = String(f.properties?.building_id ?? polygon[0]?.[0]?.join(',') ?? '')
          let hash = 0
          for (let i=0;i<key.length;i++) hash = (Math.imul(hash,31)+key.charCodeAt(i)) >>> 0
          // Height-based visual archetypes, not verified building occupancy.
          const family = height < 15 ? 0 : height < 35 ? 1 : 2
          const variants = [[0,3,6,4,7],[1,4,7,2],[2,5,8]][family]
          batches[variants[hash % variants.length]].push(geometry)
          // Only add illustrative equipment to rectangular, hole-free roofs.
          // Test all corners against the actual footprint to avoid overhangs.
          const bounds = geometry.boundingBox
          if (height >= 6 && hash % 3 !== 0 && polygon.length === 1 && polygon[0].length === 5 && bounds) {
            const ring = polygon[0].slice(0,-1).map(p => {
              const m = MercatorCoordinate.fromLngLat([p[0],p[1]])
              return [(m.x-origin.x)/scale,(origin.y-m.y)/scale]
            })
            const inside = (x:number,y:number) => {
              let hit = false
              for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
                const [xi,yi]=ring[i], [xj,yj]=ring[j]
                if ((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) hit=!hit
              }
              return hit
            }
            // Illustrative rooftop equipment; no claim of surveyed installations.
            const kind = Math.floor(hash / 3) % 4
            const serviceRoom = kind === 0 && height >= 12
            const waterTank = kind === 1 || (kind === 0 && !serviceRoom)
            const solarPanel = kind === 2
            const w=Math.min(serviceRoom ? 6 : 3,(bounds.max.x-bounds.min.x)*0.30)
            const d=Math.min(serviceRoom ? 4 : 2.5,(bounds.max.y-bounds.min.y)*0.30)
            const x=(bounds.min.x+bounds.max.x)/2
            const y=(bounds.min.y+bounds.max.y)/2
            if (w>=1.5 && d>=1.5 && [-1,1].every(i=>[-1,1].every(j=>inside(x+i*w/2,y+j*d/2)))) {
              const h=Math.min(serviceRoom ? 2.6 : waterTank ? 1.5 : solarPanel ? 0.18 : 0.85,height*0.18)
              const radius = Math.min(w,d)*0.42
              const shape = waterTank ? new CylinderGeometry(radius,radius,h,12).rotateX(Math.PI/2) : new BoxGeometry(w,d,h)
              const part = shape.toNonIndexed()
              shape.dispose()
              if (solarPanel) part.rotateX(Math.PI/12)
              part.computeBoundingBox()
              part.translate(x,y,bounds.max.z-(part.boundingBox?.min.z ?? -h/2))
              rooftopParts.push(part)
            }
          }
          count++
        }
      }
      for (let offset=0;offset<rooftopParts.length;offset+=64) {
        const chunk=rooftopParts.slice(offset,offset+64)
        const merged=mergeGeometries(chunk,false)
        if (merged) {
          const mesh=new Mesh(merged,rooftopMaterial)
          meshes.push(mesh)
          scene.add(mesh)
        }
        chunk.forEach(part=>part.dispose())
      }
      rooftopParts.length=0
      // Keep nearby buildings together so merged bounding spheres remain local.
      // Sorting does not change the selected buildings or their material families.
      const spatialKey = (geometry: BufferGeometry) => {
        geometry.computeBoundingBox()
        const bounds = geometry.boundingBox!
        return [Math.floor((bounds.min.x + bounds.max.x) / 512),
          Math.floor((bounds.min.y + bounds.max.y) / 512)]
      }
      for (const batch of batches) {
        const keys = new Map(batch.map(geometry => [geometry, spatialKey(geometry)]))
        batch.sort((a, b) => {
          const ka = keys.get(a)!
          const kb = keys.get(b)!
          return ka[0] - kb[0] || ka[1] - kb[1]
        })
      }
      // Merge in bounded chunks, separating cap and wall groups to avoid
      // retaining one draw call per original extrusion group.
      for (let family = 0; family < batches.length; family++) {
        const batch = batches[family]
        for (let offset = 0; offset < batch.length; offset += 64) {
          const chunk = batch.slice(offset, offset + 64)
          const merged = mergeGeometries(chunk, false)
          if (!merged) {
            for (const geometry of chunk) {
              const mesh = new Mesh(geometry, [roofs[family], walls[family]])
              meshes.push(mesh)
              scene.add(mesh)
            }
            continue
          }
          // Reorder merged non-indexed triangles by material using an index buffer.
          const caps: number[] = []
          const sides: number[] = []
          let base = 0
          for (const geometry of chunk) {
            for (const group of geometry.groups) {
              const target = group.materialIndex === 0 ? caps : sides
              for (let i = group.start; i < group.start + group.count; i++) target.push(base + i)
            }
            base += geometry.getAttribute('position').count
            geometry.dispose()
          }
          merged.setIndex(caps.concat(sides))
          merged.clearGroups()
          merged.addGroup(0, caps.length, 0)
          merged.addGroup(caps.length, sides.length, 1)
          merged.computeBoundingSphere()
          const mesh = new Mesh(merged, [roofs[family], walls[family]])
          meshes.push(mesh)
          scene.add(mesh)
        }
      }
    },
    render(_gl, args) {
      if (!renderer) return
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(transform)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      renderer.resetState()
      renderer.render(scene, camera)
      renderer.resetState()
    },
    onRemove() {
      for (const mesh of meshes) {
        scene.remove(mesh)
        mesh.geometry.dispose()
      }
      meshes.length = 0
      skyGeometry.dispose()
      skyMaterial.dispose()
      markerGeometry.dispose()
      markerMaterial.dispose()
      rooftopParts.forEach(part=>part.dispose())
      rooftopParts.length=0
      rooftopMaterial.dispose()
      roofs.forEach(material => material.dispose())
      walls.forEach(material => material.dispose())
      textures.forEach(texture => texture.dispose())
      renderer?.dispose()
      renderer = undefined
    },
  }
}
