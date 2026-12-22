// The black hole (COT-389): Kurt's shader, verbatim from khaos-page-demo.html.
export const SKY_SHADER = `
precision highp float;
uniform vec2 u_mid;uniform float u_unit;uniform float u_time,u_dist,u_incl,u_azim,u_glow;
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float h31(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453123);}
float vn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=h21(i),b=h21(i+vec2(1.,0.)),c=h21(i+vec2(0.,1.)),d=h21(i+vec2(1.,1.));return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.55;for(int i=0;i<4;i++){v+=a*vn2(p);p*=2.13;a*=.5;}return v;}
vec3 stars(vec3 d){vec3 c=floor(d*230.);float h=h31(c);float s=smoothstep(.9967,1.,h);float tw=.55+.45*h31(c+3.1);return vec3(s*tw)*vec3(.82,.86,1.)*1.4;}
// The inner disk turns faster than the outer one, so one pattern would wind up
// into noise after a few minutes. Two patterns take turns, 40 s each.
float gas(vec2 h,float r,float t){float a=(t-20.)*2.2*pow(r,-1.5);float c=cos(a),s=sin(a);return fbm(vec2(h.x*c-h.y*s,h.x*s+h.y*c)*1.35);}
void main(){
vec2 uv=(gl_FragCoord.xy-u_mid)/u_unit;
float ci=cos(u_incl),si=sin(u_incl),ca=cos(u_azim),sa=sin(u_azim);
vec3 ro=u_dist*vec3(ci*ca,si,ci*sa);
vec3 fw=normalize(-ro);
vec3 rt=normalize(cross(fw,vec3(0.,1.,0.)));
vec3 up=cross(rt,fw);
vec3 v=normalize(fw*1.9+uv.x*rt+uv.y*up);
vec3 p=ro;
vec3 hv=cross(p,v);float h2=dot(hv,hv);
vec3 col=vec3(0.);float trans=1.;bool cap=false;
const float RIN=2.35;const float ROUT=7.8;
for(int i=0;i<300;i++){
float r2=dot(p,p);float r=sqrt(r2);
if(r<1.){cap=true;break;}
if(r2>1600.)break;
float dt=clamp(.05*r,.03,.5);
vec3 acc=-1.5*h2*p/(r2*r2*r);
vec3 vN=v+acc*dt;
vec3 pN=p+vN*dt;
if(p.y*pN.y<0.){
float f=p.y/(p.y-pN.y);
vec3 hit=mix(p,pN,f);
float hr=length(hit.xz);
if(hr>RIN&&hr<ROUT){
float life=mod(u_time,40.);
float n=.35+.75*mix(gas(hit.xz,hr,life),gas(hit.xz,hr,mod(u_time+20.,40.)),abs(life/20.-1.));
n*=.68+.5*vn2(vec2(hr*5.2,.5));
float edge=smoothstep(RIN,RIN+.55,hr)*smoothstep(ROUT,ROUT-2.4,hr);
vec3 tg=normalize(vec3(-hit.z,0.,hit.x));
float beta=clamp(.45/sqrt(max(hr-1.,.5)),0.,.55);
float dsh=dot(tg,normalize(vN));
float dop=clamp(1./pow(1.+beta*dsh,3.),.25,4.);
vec3 dc=mix(vec3(1.,.98,.95),vec3(1.,.52,.16),smoothstep(RIN,ROUT,hr));
dc=mix(dc,vec3(.96,.98,1.08),clamp((dop-1.)*.3,0.,.55));
float w=1./pow(max(hr-1.,.4),1.5);
float lum=w*n*edge*dop*3.4;
float alp=clamp(n*edge*1.15,0.,.92);
col+=trans*dc*lum;
trans*=(1.-alp);
if(trans<.02){cap=true;break;}
}}
p=pN;v=vN;
}
if(!cap){col+=trans*stars(normalize(v));}
col=1.-exp(-col*u_glow);
col=pow(col,vec3(.9));
gl_FragColor=vec4(col,1.);
}
`;
