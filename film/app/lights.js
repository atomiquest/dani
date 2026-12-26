// Light rig of the film. makeLights({THREE,scene,renderer}) -> {key,rim,fill,target,focus(p,r),jitter(a,b,k),update(t,data)}
//  key  : one big softbox on the camera side, a little towards the headstock, and the only light with a shadow map. jitter() puts it on another part of
//         its softbox for every sub-frame; the shader filters each of those shadows by the distance of whatever casts it (sharp at the soles, soft at the head).
//         The lamp itself never moves with the doll: only the window of the shadow map follows him, in whole texels, so nothing crawls.
//  rim  : gold from the drum riser. The opposite wing adds an amber edge.
//         The two lamps stay fixed in world space. They soften as the camera passes them.
//  fill : warm overhead light and a red floor reflection. The rest comes from assets/env/studio.hdr.
//         The sparkle in his eyes is a small light that rides on the camera.
//  The doll also blocks the overhead softbox and mirrors dimly in lacquer, plastic and wood: four capsules read from his bones (no doll, no cost).
const ENV=.50, KEY=4.4, RIM=8.2, KICK=6.9, FILL=.21;
const AZ=48, EL=45, DIST=150, BOX=15, SUB=13, NEAR=70, FAR=260, POOL=.62;           // key: degrees from the treble side / above the table, cm, sample ring and blur of one sample, shadow depth range, cone
const HOME=[40,1.4,0], AIM=[17,1.4,0], SOFT=[-.106,.788,-.606], CAPS=4;                             // where the key stands around, where its cone is centred (towards the body, so the far end is not underlit); direction of the overhead softbox in studio.hdr
// sub-frame positions on the softbox: any 4, 5, 7 or 8 of them balance around its middle, so frames with different counts are lit alike
const RING=[[.707,.707],[-.707,-.707],[-.707,.707],[.707,-.707],[0,0],[1.32,.2],[-1.32,-.2],[-.1,1.3],[.1,-1.3]].map(([x,y])=>[x*BOX,y*BOX]);

export function makeLights({THREE,scene,renderer}){
  const caps=new Float32Array(CAPS*8); install(THREE,caps); if(renderer) renderer.shadowMap.type=THREE.PCFShadowMap;
  const V=(...a)=>new THREE.Vector3(...a), rad=Math.PI/180, dirOf=(az,el)=>V(Math.sin(az*rad)*Math.cos(el*rad),Math.sin(el*rad),Math.cos(az*rad)*Math.cos(el*rad));
  const g=new THREE.Group(); g.name='lights'; scene.add(g); scene.environmentIntensity=ENV;
  const target=new THREE.Object3D(); target.position.set(...AIM); g.add(target);
  const D=dirOf(AZ,EL), U=V(0,1,0).cross(D).normalize(), W=D.clone().cross(U);
  const key=new THREE.SpotLight(new THREE.Color(1,.87,.71),KEY*DIST*DIST,0,POOL,1,2); key.name='key'; key.target=target; key.castShadow=true; g.add(key);
  // Keep the first two directional slots in order for the strings shader.
  const rim=new THREE.DirectionalLight(new THREE.Color(1,.46,.115),RIM); rim.name='rim'; rim.position.copy(dirOf(122.5,19.3)).multiplyScalar(100); g.add(rim);
  const kick=new THREE.DirectionalLight(new THREE.Color(1,.325,.098),KICK); kick.name='kick'; kick.position.copy(dirOf(-121.7,22.7)).multiplyScalar(100); g.add(kick);
  const fill=new THREE.HemisphereLight(new THREE.Color(.78,.67,.59),new THREE.Color(1,.11,.17),FILL); fill.name='fill'; g.add(fill);

  const sh=key.shadow, cam=sh.camera, at=V(...HOME), home=V(...HOME), v=V(), q=V(); let half=.1, uvT=5; sh.mapSize.set(2048,2048); sh.normalBias=.008; sh.bias=-.00014; sh.intensity=1; cam.near=NEAR; cam.far=FAR;
  sh.updateMatrices=()=>{                                                           // fixed gaze, sliding window
    cam.position.setFromMatrixPosition(key.matrixWorld); cam.up.set(0,1,0); cam.lookAt(v.setFromMatrixPosition(target.matrixWorld)); cam.updateMatrixWorld();
    q.copy(at).applyMatrix4(cam.matrixWorldInverse); const s=2*half/sh.mapSize.x, x=Math.round(q.x/-q.z/s)*s, y=Math.round(q.y/-q.z/s)*s;
    cam.projectionMatrix.makePerspective((x-half)*NEAR,(x+half)*NEAR,(y+half)*NEAR,(y-half)*NEAR,NEAR,FAR,cam.coordinateSystem,cam.reversedDepth); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    sh._updateMatrix(cam,sh.matrix,sh._frustum) };
  function focus(p,r=30){
    at.copy(p); const k=Math.max(0,Math.min(1,(p.y-11)/3)); home.set(...HOME).lerp(at,k); target.position.set(...AIM).lerp(at,k);        // p.y > 11 only happens when a model is previewed on its own
    const R=9.4*1.3**Math.ceil(Math.log(Math.max(r,4)*1.1/9.4)/Math.log(1.3)-1e-6); half=R/DIST; const m=R>36?4096:2048;      // steps, so a slow zoom does not resample the shadow in every frame
    if(sh.mapSize.x!==m) sh.mapSize.set(m,m);
    uvT=.5/half }
  function jitter(a,b,k=-1){ const [x,y]=RING[k]||[Math.sqrt(a)*1.4*BOX*Math.cos(b*6.2832),Math.sqrt(a)*1.4*BOX*Math.sin(b*6.2832)];
    key.position.copy(home).addScaledVector(D,DIST).addScaledVector(U,x).addScaledVector(W,y); sh.radius=32*(k<0?0:k%64)+uvT; doll() }

  // the doll as four capsules (head, trunk, legs) in world space
  let B=null; const a4=(i,p,r)=>{caps[i]=p.x;caps[i+1]=p.y;caps[i+2]=p.z;caps[i+3]=r}, pt=(b,o)=>o.setFromMatrixPosition(b.matrixWorld), H=V(),N=V(),Q=V(),C=V();
  function doll(){
    if(!B){ const f={}; scene.traverse(o=>{if(o.isBone&&/^(hips|head|thigh_L|thigh_R|foot_L|foot_R)$/.test(o.name)&&!f[o.name]) f[o.name]=o}); if(Object.keys(f).length===6) B=f; else return }
    for(const b of Object.values(B)) b.updateWorldMatrix(true,false); const s=v.setFromMatrixColumn(B.hips.matrixWorld,0).length(); if(!(s>1e-4)||!visible(B.hips)){caps.fill(0);return}
    pt(B.head,N); H.setFromMatrixColumn(B.head.matrixWorld,1).setLength(s); pt(B.hips,C);
    a4(0,Q.copy(N).addScaledVector(H,2.6),3.7*s); a4(4,Q.copy(N).addScaledVector(H,7.),0); a4(8,C,2.7*s); a4(12,N,0);
    pt(B.thigh_L,Q); a4(16,Q,1.15*s); pt(B.foot_L,Q).addScaledVector(H.setFromMatrixColumn(B.foot_L.matrixWorld,1).setLength(s),2.); a4(20,Q,0); pt(B.thigh_R,Q); a4(24,Q,1.15*s); pt(B.foot_R,Q).addScaledVector(H.setFromMatrixColumn(B.foot_R.matrixWorld,1).setLength(s),2.); a4(28,Q,0) }
  const visible=o=>{for(;o;o=o.parent) if(!o.visible) return false; return true};

  // the light breathes with the playing: slow loudness (about half a second) and a soft push on the beat, a few percent in all
  let S=null; const smooth=d=>{const e=d.curves.energy,n=e.length,c=new Float64Array(n+1),w=Math.round(d.curves.rate*.28),o=new Float32Array(n); let m=0; const box=A=>{for(let i=0;i<n;i++)c[i+1]=c[i]+A[i]; for(let i=0;i<n;i++){const a=Math.max(0,i-w),b=Math.min(n,i+w+1);o[i]=(c[b]-c[a])/(b-a)}}; box(e); box(Float32Array.from(o)); for(const x of o)m+=x/n; for(let i=0;i<n;i++)o[i]=Math.max(-1,Math.min(1,(o[i]-m)/(m*1.1||1))); return {d,o,rate:d.curves.rate}};
  function update(t,data){ if(!data||!data.curves) return; if(!S||S.d!==data) S=smooth(data);
    const x=Math.max(0,Math.min(S.o.length-1.001,t*S.rate)), i=Math.floor(x), e=S.o[i]+(S.o[i+1]-S.o[i])*(x-i), bs=data.beats||[]; let lo=0,hi=bs.length; while(lo<hi){const m=(lo+hi)>>1; if(bs[m]<=t)lo=m+1; else hi=m} const d=lo?t-bs[lo-1]:9, p=Math.min(1,d/.05)*Math.exp(-d/.20)*(.6+.4*e);
    key.intensity=KEY*DIST*DIST*(1+.040*e+.022*p); rim.intensity=RIM*(1+.13*e+.060*p); kick.intensity=KICK*(1+.10*e+.045*p); scene.environmentIntensity=ENV*(1+.012*e) }
  focus(V(...HOME),30); jitter(0,0,4);
  return {key,rim,kick,fill,target,focus,jitter,update,caps};
}

/* ---------------------------------------------------------------- shader side, patched into three's own chunks before anything is compiled */
let done=null;
function install(THREE,caps){
  for(const n of ['physical','standard']) if(THREE.ShaderLib[n]) THREE.ShaderLib[n].uniforms.dollCap={value:caps};
  if(done) return; done=1; const C=THREE.ShaderChunk, F=x=>Number(x).toFixed(4);
  const swap=(n,a,b)=>{const s=C[n]; const o=typeof a==='string'?s.split(a).join(b):s.replace(a,()=>b); if(o===s) console.error('lights.js: pattern not found in',n); C[n]=o};
  C.lights_pars_begin+=`\nfloat keyAO = 1.0, keyNdl = 1.0;\n`;
  // contact-hardening soft shadow of the key. c.w = distance from the lamp in cm; shadowRadius packs 32 * sub-frame + uv per unit tangent.
  // First walk up the cone towards the lamp to find how high the caster is, then filter with the width that height gives. keyAO: things that shade the key from close by also hide the room.
  swap('shadowmap_pars_fragment',/float getShadow\( sampler2DShadow [\s\S]*?(?=\n\t#elif defined\( SHADOWMAP_TYPE_VSM \))/,`float keyLit( sampler2DShadow m, vec2 uv, float z ) { return textureLod( m, vec3( uv, ${F(FAR/(FAR-NEAR))} - ${F(NEAR*FAR/(FAR-NEAR))} / z ), 0.0 ); }
		float getShadow( sampler2DShadow m, vec2 size, float intensity, float bias, float filmRadiusPacked, vec4 c ) {
			float zr = c.w; vec2 uv = c.xy / zr, ux = dFdx( uv ), uy = dFdy( uv ), e = abs( uv * 2.0 - 1.0 ); float zx = dFdx( zr ), zy = dFdy( zr ), fade = 1.0 - smoothstep( 0.80, 0.97, max( e.x, e.y ) );
			if ( fade <= 0.0 || keyNdl <= 0.0 || zr < ${F(NEAR)} ) return 1.0;
			float sub = floor( filmRadiusPacked / 32.0 ), k = ( filmRadiusPacked - 32.0 * sub ) / zr, det = ux.x * uy.y - ux.y * uy.x;
			vec2 g = abs( det ) > 1e-16 ? vec2( zx * uy.y - zy * ux.y, ux.x * zy - uy.x * zx ) * k / det : vec2( 0.0 );                         // slope of the receiver, cm per cm
			float gl = length( g ); g *= min( 1.0, 3.0 / max( gl, 1e-4 ) ); float texel = 1.0 / ( size.x * k ), z0 = zr - 0.004 - texel * ( 0.7 + 0.8 * min( gl, 3.0 ) );
			float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), n1 = fract( ign + 0.618034 * sub ), n2 = fract( ign * 7.13 + 0.754878 * sub );
			vec2 d = vec2( cos( n1 * 6.2831853 ), sin( n1 * 6.2831853 ) ); float h = 0.0, hit = 0.0, up = 0.0, q = 0.085 + 0.075 * n2;
			for ( int i = 0; i < 6; i ++ ) {
				vec2 o = d * ( ${F(SUB)} * up / zr * sqrt( fract( n2 + 0.618034 * float( i ) ) ) ); d = vec2( -0.7373688 * d.x - 0.6754902 * d.y, 0.6754902 * d.x - 0.7373688 * d.y );
				if ( keyLit( m, uv + o * k, z0 + dot( g, o ) - up ) < 0.5 ) { h = up; hit += 1.0; }
				up = i == 0 ? q : up * 2.6;
			}
			if ( hit < 0.5 ) return 1.0;
			h = h * 1.5 + 0.03; float w = max( ${F(SUB)} * h / zr, texel * 0.8 ), lit = 0.0;
			for ( int i = 0; i < 6; i ++ ) {
				vec2 o = d * w * sqrt( ( float( i ) + n2 ) / 6.0 ); d = vec2( -0.7373688 * d.x - 0.6754902 * d.y, 0.6754902 * d.x - 0.7373688 * d.y );
				lit += keyLit( m, uv + o * k, z0 + dot( g, o ) );
			}
			keyAO = 1.0 - 0.72 * fade * ( hit / 6.0 ) * exp( - h / 3.2 ) * smoothstep( 0.0, 0.35, keyNdl );
			return mix( 1.0, lit / 6.0, fade );
		}`);
  // The first two directional lights are rim and kicker: flagged off the table, and colourful only while they stand behind him.
  // Below the strings the key is flagged off everything that does not face up (sides of neck and body), which gives them a falloff.
  // key and rim are soft sources: widen their highlight by their own size instead of drawing needle points. Lights that do not reach a pixel cost nothing.
  const RE='RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', reach='dot( directLight.color, vec3( 1.0 ) ) > 1e-4';
  const soft=(a,top)=>`{ float facing = dot( geometryNormal, directLight.direction );
		#ifdef USE_CLEARCOAT
			facing = max( facing, dot( geometryClearcoatNormal, directLight.direction ) );
		#endif
		if ( facing > 0.0 && ${reach} ) {
			#ifdef STANDARD
				float r0 = material.roughness; material.roughness = sqrt( min( r0 * r0 + ${F(a)}, 1.0 ) );
				#ifdef USE_CLEARCOAT
					float c0 = material.clearcoatRoughness; material.clearcoatRoughness = sqrt( min( c0 * c0 + ${F(a)}, 1.0 ) );
				#endif
			#endif
			vec3 s0 = reflectedLight.directSpecular;
			${RE}
			#ifdef USE_ANISOTROPY
				reflectedLight.directSpecular = s0 + min( reflectedLight.directSpecular - s0, vec3( ${F(Math.min(top,.20))} ) );      // single hairs must not sparkle
			#else
				reflectedLight.directSpecular = s0 + min( reflectedLight.directSpecular - s0, vec3( ${F(top)} ) );
			#endif
			#ifdef STANDARD
				material.roughness = r0;
				#ifdef USE_CLEARCOAT
					material.clearcoatRoughness = c0;
				#endif
			#endif
		} }`;
  let s='vec3 filmP = ( vec4( vec3( - vViewPosition ) - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz; float filmY = filmP.y;      // world position; height above the face of the body, cm\n'+C.lights_fragment_begin; const cut=(m)=>{const i=s.indexOf(m); if(i<0) console.error('lights.js: missing',m); return i}, i0=cut('#if ( NUM_POINT_LIGHTS > 0 )'), i1=cut('#if ( NUM_SPOT_LIGHTS > 0 )'), i2=cut('#if ( NUM_SUN_LIGHTS > 0 )'), i3=cut('#if ( NUM_DIR_LIGHTS > 0 )'), i4=cut('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  const call=/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( spotShadowMap[^;]*?vSpotLightCoord\[ i \] \)) : 1\.0;/;
  let pnt=s.slice(i0,i1), spot=s.slice(i1,i2), dirl=s.slice(i3,i4); if(!call.test(spot)||![pnt,spot,dirl].every(x=>x.includes(RE))) console.error('lights.js: light loops have changed');
  pnt=pnt.replace(RE,()=>`if ( ${reach} ) { ${RE} }`);
  spot=spot.replace(call,(m,f)=>`{ keyNdl = dot( geometryNormal, directLight.direction ); float ks = ${f}; if ( receiveShadow ) directLight.color *= ks; else keyAO = 1.0; directLight.color *= mix( smoothstep( -0.95, 0.80, filmY ), 1.0, smoothstep( 0.15, 0.70, dot( viewMatrix[ 1 ].xyz, geometryNormal ) ) ); }`).replace(RE,()=>soft(.085,8));
  dirl=dirl.replace('getDirectionalLightInfo( directionalLight, directLight );',m=>m+`
		#if UNROLLED_LOOP_INDEX < 2
			directLight.color *= smoothstep( 1.35, 2.30, filmY ) * mix( vec3( 0.175, 0.28, 0.45 ), vec3( 1.0 ), 1.0 - smoothstep( -0.34, 0.45, dot( directLight.direction, geometryViewDir ) ) );
			#ifdef STANDARD
				if ( filmY > 1.35 ) directLight.color *= dollShade( filmP, ( vec4( directLight.direction, 0.0 ) * viewMatrix ).xyz );
				#ifdef USE_ANISOTROPY
					// Transmitted light through strands at the outline of the hair.
					{
						float edge = 1.0 - clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
						float side = smoothstep( -0.25, 0.8, dot( geometryNormal, directLight.direction ) );
						reflectedLight.directSpecular += directLight.color * ( 0.014 * edge * edge * side );
					}
				#endif
			#endif
		#endif`).replace(RE,()=>soft(.060,.9));
  // the eye light rides on the camera and is seen only in clear-coated things above the strings, which means his eyes: one small sparkle, always at eleven o'clock
  const eye=`#if defined( STANDARD ) && defined( USE_CLEARCOAT ) && defined( RE_Direct )
	if ( filmY > 1.6 ) clearcoatSpecularDirect += vec3( 2.6, 2.45, 2.2 ) * smoothstep( 0.9763, 0.9903, dot( reflect( - geometryViewDir, geometryClearcoatNormal ), normalize( geometryViewDir + vec3( - 0.21, 0.31, 0.0 ) ) ) );
#endif
`;
  C.lights_fragment_begin=s.slice(0,i0)+pnt+spot+s.slice(i2,i3)+dirl+eye+s.slice(i4);
  // what the doll takes away from the surroundings
  C.lights_physical_pars_fragment+=`
	uniform vec4 dollCap[ ${CAPS*2} ];
	float dollCone( vec3 oa, vec3 ba, float bb, vec3 rd, float R, float k ) {
		float od = dot( oa, rd ), db = dot( rd, ba ), ob = dot( oa, ba ), y = clamp( ( ob - od * db ) / max( bb - db * db, 1e-5 ), 0.0, 1.0 ), x = max( y * db - od, 1e-3 );
		float s = clamp( k * ( length( oa + rd * x - ba * y ) - R ) / x + 0.5, 0.0, 1.0 ); return 1.0 - s * s * ( 3.0 - 2.0 * s );
	}
	float dollShade( vec3 p, vec3 l ) {                    // rim and kicker have no shadow map: his skull and chest stop them, so nothing glows inside the hair
		if ( dollCap[ 0 ].w <= 0.0 ) return 1.0; float s = 1.0;
		for ( int i = 0; i < 4; i += 2 ) { vec3 a = dollCap[ i ].xyz, ba = dollCap[ i + 1 ].xyz - a; s *= 1.0 - dollCone( p - a, ba, dot( ba, ba ), l, dollCap[ i ].w * ( i == 0 ? 0.76 : 0.63 ), 4.5 ); }
		return s;
	}
	void dollBlocks( vec3 p, vec3 n, vec3 r, float kr, vec3 r2, float k2, out float od, out float os, out float oc ) {
		od = os = oc = 1.0; vec3 e = p - dollCap[ 2 ].xyz; if ( dollCap[ 0 ].w <= 0.0 || dot( e, e ) > 1600.0 * dollCap[ 2 ].w * dollCap[ 2 ].w ) return;
		for ( int i = 0; i < ${CAPS*2}; i += 2 ) {
			vec3 a = dollCap[ i ].xyz, ba = dollCap[ i + 1 ].xyz - a, oa = p - a; float R = dollCap[ i ].w, bb = dot( ba, ba ); vec3 d = oa - ba * clamp( dot( oa, ba ) / bb, 0.0, 1.0 ); float l2 = dot( d, d ), l = sqrt( l2 ), w = smoothstep( 1.25, 2.1, l / R );
			if ( w <= 0.0 ) continue;
			od *= ( 1.0 - w * clamp( - 1.3 * dot( d, n ) * R * R / ( l2 * l ), 0.0, 0.8 ) ) * ( 1.0 - 0.55 * w * dollCone( oa, ba, bb, vec3( ${SOFT.map(F).join(', ')} ), R, 1.1 ) );
			os *= 1.0 - w * dollCone( oa, ba, bb, r, R, kr ); oc *= 1.0 - w * dollCone( oa, ba, bb, r2, R, k2 );
		}
	}
`;
  C.lights_fragment_maps+=`
#if defined( STANDARD ) && defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse ) && defined( RE_IndirectSpecular )
	{
		vec3 wn = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz, wr = ( vec4( reflect( - geometryViewDir, geometryNormal ), 0.0 ) * viewMatrix ).xyz; float od, os, oc;
		#ifdef USE_CLEARCOAT
			vec3 wc = ( vec4( reflect( - geometryViewDir, geometryClearcoatNormal ), 0.0 ) * viewMatrix ).xyz; float kc = 0.5 / max( material.clearcoatRoughness * material.clearcoatRoughness * 1.6, 0.05 );
		#else
			vec3 wc = wr; float kc = 1.0;
		#endif
		dollBlocks( filmP, wn, wr, 0.5 / max( material.roughness * material.roughness * 1.6, 0.05 ), wc, kc, od, os, oc ); vec3 body = vec3( 0.075, 0.062, 0.052 );
		irradiance *= keyAO * od * mix( 0.5 + 0.5 * smoothstep( -0.95, 0.80, filmY ), 1.0, smoothstep( 0.15, 0.70, wn.y ) );      // same flag as the key: the side of the neck stays quieter than the doll
		// Red floor return on downward-facing surfaces above the strings.
		irradiance += vec3( 0.46, 0.026, 0.057 ) * smoothstep( 1.30, 2.12, filmY ) * smoothstep( -0.34, 0.86, -wn.y ) * od;
		 float ao = mix( 1.0, keyAO, 0.85 ); radiance = mix( body, radiance, os ) * ao;
		#ifdef USE_CLEARCOAT
			clearcoatRadiance = mix( body, clearcoatRadiance, oc ) * ao;
		#endif
	}
#endif
`;
}
