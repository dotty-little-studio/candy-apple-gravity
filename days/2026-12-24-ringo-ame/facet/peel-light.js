import {StorageTexture,LinearFilter} from 'three/webgpu';

// Same cubic kernel as prism.js. Keep the original order and round just
// once, even where thousands of rays concentrate on the same patch.
const code=`
struct Footprint { shape:vec4f, flux:vec4f }
@group(0) @binding(0) var<storage,read> rays:array<Footprint>;
@group(0) @binding(1) var<storage,read> bins:array<u32>;
@group(0) @binding(2) var outputMap:texture_storage_2d<rgba8unorm,write>;

@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u,
        @builtin(workgroup_id) cell:vec3u,
        @builtin(num_workgroups) groups:vec3u){
  let tile=cell.y*groups.x+cell.x;
  let end=bins[tile+1u];
  var sum=vec4f(0.);
  for(var i=bins[tile];i<end;i++){
    let ray=rays[bins[i]];
    let d=vec2f(id.xy)-ray.shape.xy;
    let f=max(0.,1.-dot(d,d)*ray.shape.z);
    sum+=ray.flux*(f*f*f*ray.shape.w);
  }
  textureStore(outputMap,id.xy,sum*vec4f(.25,.25,.5,.25));
}`;

export function peelLight(renderer,size){
  const backend=renderer?.backend;
  if(!backend?.isWebGPUBackend)return null;
  const device=backend.device,tiles=size/8,first=tiles*tiles+1;
  const texture=new StorageTexture(size,size);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.generateMipmaps=false;
  renderer.initTexture(texture);
  const view=backend.get(texture).texture.createView();
  const pipeline=device.createComputePipeline({
    label:'Candy light on peel',layout:'auto',
    compute:{module:device.createShaderModule({code}),entryPoint:'main'}
  });
  let count=0,lit=false;
  let rays=new Float32Array(8192*8),boxes=new Uint8Array(8192*4),bins=new Uint32Array(65536);
  let rayBuffer,binBuffer,group;
  function grow(a,n=a.length*2){
    const larger=new a.constructor(n);
    larger.set(a);return larger;
  }
  function begin(){
    count=0;bins.fill(0,0,first);
  }
  function add(x,y,inv,weight,lo,hi,top,bottom,r,g,b,a){
    if(lo>hi||top>bottom)return;
    if(count*8===rays.length){rays=grow(rays);boxes=grow(boxes);}
    let k=count*8;
    rays[k++]=x;rays[k++]=y;rays[k++]=inv;rays[k++]=weight;
    rays[k++]=r;rays[k++]=g;rays[k++]=b;rays[k]=a;
    k=count++*4;
    const left=lo>>3,right=hi>>3,start=top>>3,end=bottom>>3;
    boxes[k++]=left;boxes[k++]=right;boxes[k++]=start;boxes[k]=end;
    for(let j=start;j<=end;j++){
      const base=j*tiles+1;
      for(let i=base+left;i<=base+right;i++)bins[i]++;
    }
  }
  function upload(previous,data,n){
    if(!previous||previous.size<data.byteLength){
      previous?.destroy();
      previous=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
      group=null;
    }
    if(n)device.queue.writeBuffer(previous,0,data,0,n);
    return previous;
  }
  function draw(){
    if(!lit&&!count)return;
    lit=count>0;
    // Use prefix sums as write cursors. After the stable scatter each
    // cursor is the start of the next tile. Empty tiles clear old light.
    let end=first;
    bins[0]=first;
    for(let i=1;i<first;i++){
      const n=bins[i];bins[i]=end;end+=n;
    }
    if(end>bins.length)bins=grow(bins,2**Math.ceil(Math.log2(end)));
    for(let i=0;i<count;i++){
      const k=i*4,left=boxes[k],right=boxes[k+1];
      for(let y=boxes[k+2];y<=boxes[k+3];y++){
        const base=y*tiles+1;
        for(let b=base+left;b<=base+right;b++)bins[bins[b]++]=i;
      }
    }
    rayBuffer=upload(rayBuffer,rays,count*8);
    binBuffer=upload(binBuffer,bins,end);
    group??=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:rayBuffer}},{binding:1,resource:{buffer:binBuffer}},{binding:2,resource:view}
    ]});
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginComputePass();
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(tiles,tiles);pass.end();
    device.queue.submit([encoder.finish()]);
  }
  // Keep the study's CPU probe synchronous without reading back the GPU.
  function red(x,y){
    let value=0;
    for(let i=0;i<count*8;i+=8){
      const dx=x-rays[i],dy=y-rays[i+1];
      const f=1-(dx*dx+dy*dy)*rays[i+2];
      if(f>0)value+=f*f*f*rays[i+3]*rays[i+4];
    }
    return Math.min(255,Math.round(value*255/4));
  }
  texture.addEventListener('dispose',()=>{rayBuffer?.destroy();binBuffer?.destroy();});
  return {texture,begin,add,draw,red};
}
