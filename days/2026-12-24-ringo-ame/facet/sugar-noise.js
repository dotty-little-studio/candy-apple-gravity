// MaterialX scalar lattice noise, evaluated four corners at a time on
// WebGPU. Preserve three r187's gradient choices, fade and interpolation.
// The two z planes share one shader loop, even in the combined coating /
// lifted glass material where the compiler otherwise expands every corner.
import {Fn,vec3,uniform,wgslFn,mx_noise_float} from 'three/tsl';

const planes=uniform(2,'int');
const lattice=wgslFn(`
fn sugarLattice(p:vec3f, dimensions:i32, slices:i32)->f32 {
  let cell=vec3i(floor(p));
  let f=p-vec3f(cell);
  let t=f*f*f*(f*(f*6.-15.)+10.);
  let x=vec4f(f.x)-vec4f(0.,1.,0.,1.);
  let y=vec4f(f.y)-vec4f(0.,0.,1.,1.);
  let seed=3735928559u+4u*u32(dimensions)+13u;
  var out=0.;
  for(var j=0;j<slices;j++){
    var a=vec4u(seed+u32(cell.x))+vec4u(0u,1u,0u,1u);
    var b=vec4u(seed+u32(cell.y))+vec4u(0u,0u,1u,1u);
    var c=vec4u(seed+u32(cell.z+j));
    c=(c^b)-((b<<vec4u(14u))|(b>>vec4u(18u)));
    a=(a^c)-((c<<vec4u(11u))|(c>>vec4u(21u)));
    b=(b^a)-((a<<vec4u(25u))|(a>>vec4u(7u)));
    c=(c^b)-((b<<vec4u(16u))|(b>>vec4u(16u)));
    a=(a^c)-((c<<vec4u(4u))|(c>>vec4u(28u)));
    b=(b^a)-((a<<vec4u(14u))|(a>>vec4u(18u)));
    c=(c^b)-((b<<vec4u(24u))|(b>>vec4u(8u)));
    let h=c&vec4u(15u);
    var u=select(y,x,h<vec4u(8u));
    var v=select(select(vec4f(f.z-f32(j)),x,(h&vec4u(13u))==vec4u(12u)),y,h<vec4u(4u));
    if(dimensions==2){
      u=select(y,x,(h&vec4u(4u))==vec4u(0u));
      v=2.*select(x,y,(h&vec4u(4u))==vec4u(0u));
    }
    let g=select(u,-u,(h&vec4u(1u))!=vec4u(0u))+select(v,-v,(h&vec4u(2u))!=vec4u(0u));
    let line=g.xz*(1.-t.x)+g.yw*t.x;
    let plane=(1.-t.y)*line.x+t.y*line.y;
    out+=select(1.-t.z,t.z,j==1)*plane;
  }
  return select(.982,.6616,dimensions==2)*out;
}`);

export const noise=Fn(([p],builder)=>{
  if(!builder.renderer.backend.isWebGPUBackend)return mx_noise_float(p);
  const type=builder.getVectorType(p.getNodeType(builder));
  if(type==='vec3')return lattice(p,3,planes);
  if(type==='vec2')return lattice(vec3(p,0),2,1);
  return mx_noise_float(p);
});
