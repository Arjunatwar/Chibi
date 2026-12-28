import * as THREE from './three.module.min.js';

// Mochi: a strawberry bakery mascot. Dimensions are in the companion rig's units.
export function createMochi(meta) {
  const root = new THREE.Group(), bones = {};
  const nodes = meta.bones.map(({name}) => {
    const joint = new THREE.Bone(); joint.name = name; bones[name] = joint; return joint;
  });
  meta.bones.forEach(({parent,pos},i) => {
    const p = parent < 0 ? [0,0,0] : meta.bones[parent].pos;
    nodes[i].position.set(...pos.map((n,k) => n-p[k]));
    (parent < 0 ? root : nodes[parent]).add(nodes[i]);
  });
  const hair = 0x582d40, shadow = 0x392034, shine = 0x884557;
  const skin = 0xffc49f, cream = 0xffefd4, rose = 0xd83251, blush = 0xff7981;
  const mint = 0x168783, dark = 0x0e505e, gold = 0xffb640, cocoa = 0x562835;
  const parts = new Map();
  const mat = new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.66,metalness:0.02});
  // Bake all solid decorations into one vertex-colored buffer per animated joint.
  function part(parent, geo, color, x,y,z, rx=0,ry=0,rz=0) {
    geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x,y,z);
    const batch = parts.get(parent) || {p:[],n:[],c:[],i:[]};
    const offset = batch.p.length/3, c = new THREE.Color(color);
    for (const a of geo.attributes.position.array) batch.p.push(a);
    for (const a of geo.attributes.normal.array) batch.n.push(a);
    for (let i=0; i<geo.attributes.position.count; ++i) batch.c.push(c.r,c.g,c.b);
    for (const i of geo.index.array) batch.i.push(i+offset);
    parts.set(parent,batch);
    geo.dispose();
  }
  function bead(parent, color, x,y,z, w,h,d, tilt=0, pitch=0, yaw=0) {
    const seg = w > .14 ? 40 : w > .045 ? 20 : 12;
    part(parent,new THREE.SphereGeometry(1,seg,Math.floor(seg*.65)).scale(w,h,d),color,x,y,z,pitch,yaw,tilt);
  }
  function cord(parent,color,points,r) {
    const curve = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    part(parent,new THREE.TubeGeometry(curve,14,r,7,false),color,0,0,0);
  }
  function band(parent,color,y,top,bottom,height,depth=.83) {
    part(parent,new THREE.CylinderGeometry(top,bottom,height,32).scale(1,1,depth),color,0,y,0);
  }
  function bow(parent,x,y,z,scale=1) {
    for (const s of [-1,1]) {
      bead(parent,rose,x+s*.026*scale,y+.004,z,.03*scale,.022*scale,.014*scale,s*.28);
      bead(parent,rose,x+s*.018*scale,y-.02*scale,z-.005,.012*scale,.026*scale,.009*scale,s*.55);
    }
    bead(parent,gold,x,y,z+.013,.014*scale,.014*scale,.012*scale);
  }
  const head=bones.Head;
  bead(head,hair,0,.213,-.048,.257,.246,.226);
  bead(head,skin,0,.176,.025,.228,.199,.205);
  for (const side of ['Left','Right']) {
    const s=side==='Left'?-1:1, tail=bones[side+'Pigtail'];
    bead(head,skin,s*.217,.13,.021,.038,.048,.024);
    bead(head,blush,s*.224,.13,.041,.018,.029,.008);
    // Tied curls, daisy clips and a pair of floppy milk-colored rabbit ears.
    bead(tail,shadow,s*.062,.025,-.004,.094,.113,.091,-s*.15);
    bead(tail,hair,s*.079,-.016,.009,.091,.116,.086,-s*.36);
    bead(tail,hair,s*.06,-.103,.035,.068,.07,.06,s*.35);
    bead(tail,shine,s*.105,.036,.075,.018,.039,.012,s*.26);
    bow(tail,s*.057,.105,.082,1.06);
    bead(head,cream,s*.119,.429,-.015,.055,.129,.045,-s*.39);
    bead(head,blush,s*.122,.437,.016,.032,.092,.021,-s*.39);
    bead(head,hair,s*.196,.192,.096,.051,.144,.069,-s*.12);
    bead(head,shine,s*.195,.232,.158,.009,.037,.006,-s*.09);
    bead(head,gold,s*.216,.082,.062,.013,.019,.012);
    const arm=bones[side+'Arm'],fore=bones[side+'ForeArm'],hand=bones[side+'Hand'];
    bead(arm,cream,s*.018,-.033,0,.05,.064,.051,s*.42);
    bead(arm,mint,s*.038,-.075,0,.042,.016,.042,s*.42);
    bead(fore,skin,s*.015,-.033,0,.028,.053,.028,s*.42);
    bead(hand,skin,0,-.007,0,.034,.044,.032);
    bead(hand,skin,-s*.024,.002,.017,.014,.022,.015,s*.4);
    const thigh=bones[side+'UpLeg'],shin=bones[side+'LowLeg'],foot=bones[side+'Foot'];
    bead(thigh,cream,0,-.034,0,.044,.078,.045);
    bead(shin,cream,0,-.024,0,.038,.068,.038);
    bead(shin,rose,0,-.008,0,.039,.011,.039);
    bead(foot,cocoa,0,.003,.018,.048,.036,.066);
    bead(foot,shadow,0,-.016,.019,.05,.014,.067);
    bead(foot,rose,0,.023,.036,.043,.01,.015);
    bead(foot,gold,s*.032,.026,.042,.01,.009,.01);
  }
  // Scalloped fringe and a beret with a felt leaf and stem.
  for (let i=-3;i<=3;i++) {
    const x=i*.056, z=.179-.058*(i/3)**2;
    bead(head,hair,x,.331-.026*Math.abs(i/3),z,.064,.096+(i===-1?.013:0),.052,-.34-i*.045,-.32,-i*.15);
    if (i!==0) bead(head,shine,x+.009,.306-.026*Math.abs(i/3),z+.057,.018,.004,.006,-.12*i);
  }
  bead(head,mint,-.016,.404,-.018,.222,.083,.196,.10);
  bead(head,dark,-.012,.377,-.014,.218,.034,.196,.10);
  bead(head,rose,-.045,.486,.011,.033,.023,.03);
  bead(head,0x97b54b,-.009,.5,.006,.042,.014,.021,.49);
  for(let i=0;i<5;i++) {
    const a=i*Math.PI*.4;
    bead(head,cream,.158+.024*Math.sin(a),.284+.024*Math.cos(a),.198,.014,.022,.01,-a);
  }
  bead(head,gold,.158,.284,.208,.018,.018,.01);
  bead(bones.Neck,skin,0,.012,0,.05,.053,.05);
  bead(bones.Spine,mint,0,.022,.004,.108,.132,.089);
  bead(bones.Chest,mint,0,-.003,.003,.105,.074,.074);
  for (const s of [-1,1]) bead(bones.Chest,cream,s*.033,.016,.063,.048,.028,.018,s*.32);
  bow(bones.Chest,0,-.004,.094,.88);
  band(bones.Hips,dark,.006,.14,.16,.046);
  band(bones.Hips,mint,.054,.094,.156,.118);
  band(bones.Hips,cream,.09,.102,.108,.023);
  bead(bones.Hips,cream,0,.04,.099,.089,.068,.029);
  for(let i=0;i<18;i++) {
    const a=i*2*Math.PI/18;
    bead(bones.Hips,cream,.137*Math.sin(a),-.022,.112*Math.cos(a),.031,.022,.031);
  }
  bead(bones.Hips,rose,0,.039,.128,.022,.026,.009);
  for (let i=-1;i<=1;i++) bead(bones.Hips,mint,i*.011,.062,.132,.007,.014,.005,-i*.75);
  for (const s of [-1,1]) cord(bones.Spine,cream,[[s*.067,.113,.051],[s*.059,.07,.079],[s*.06,.009,.083]],.009);

  // A curved decal on the ellipsoid gives the eyes a consistent silhouette from the side.
  const atlas = document.createElement('canvas'); atlas.width=768; atlas.height=512;
  const ctx=atlas.getContext('2d'), texture=new THREE.CanvasTexture(atlas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const face = new THREE.PlaneGeometry(.398,.266,44,32), pos=face.attributes.position;
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),y=pos.getY(i)-.018;
    pos.setXYZ(i,x,.176+y,.027+.205*Math.sqrt(Math.max(0,1-(x/.228)**2-(y/.199)**2)));
  }
  head.add(new THREE.Mesh(face,new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false})));
  function oval(x,y,rx,ry,color,rot=0) {
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,Math.PI*2);ctx.fill();
  }
  function line(path,color,w) {
    ctx.lineCap='round';ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke(new Path2D(path));
  }
  let last='', blinkAt=2400;
  function update(ms,open,mood) {
    if(ms>blinkAt+145) blinkAt=ms+2400+Math.random()*3400;
    const blink=ms>=blinkAt, mouth=Math.round(open*4), sad=['angry','sad','shy'].includes(mood);
    const key=[blink,mouth,sad,mood==='excited'].join('/');
    if(last===key) return;
    last=key;
    ctx.clearRect(0,0,768,512);
    for(const s of [-1,1]) {
      ctx.save();ctx.translate(384,0);ctx.scale(s,1);
      const blushGrad=ctx.createRadialGradient(244,344,4,244,344,100);
      blushGrad.addColorStop(0,'rgba(255,98,111,.80)');blushGrad.addColorStop(1,'rgba(255,126,130,0)');
      oval(244,344,109,67,blushGrad);
      for(let j=0;j<3;j++) line('M'+(220+j*23)+' 342 l-9 17','#ffb8a5',7);
      line(sad?'M109 129 Q166 161 205 135':'M112 135 Q164 109 217 135','#69333c',13);
      if(blink || mood==='excited') line('M96 267 Q155 183 234 253','#442331',23);
      else {
        oval(161,242,79,96,'#fff9ee');
        oval(153,238,70,96,'#301a2b');
        const iris=ctx.createLinearGradient(0,183,0,326);
        iris.addColorStop(0,'#31172d');iris.addColorStop(.58,'#824139');iris.addColorStop(1,'#ffc450');
        oval(153,239,60,85,iris);oval(154,221,38,68,'#29172a');
        line('M85 222 Q124 112 226 180 Q242 186 257 165','#31172b',22);
        oval(124,194,23,27,'white',.42);oval(181,268,11,12,'#ffedd3');oval(146,305,18,7,'#ffcd66');
        oval(199,223,7,8,'white');
      }
      ctx.restore();
    }
    if(mouth) {
      oval(384,373,39,12+mouth*8,'#5f2532');
      oval(384,377+mouth*4,26,6+mouth*3,'#ff8491');
    } else line(sad?'M349 389 Q384 352 419 389':'M339 363 Q360 396 384 371 Q412 396 429 363','#622939',12);
    texture.needsUpdate=true;
  }
  update(0,0,'happy');
  for (const [joint,b] of parts) {
    const geometry=new THREE.BufferGeometry();
    for (const [key,data] of [['position',b.p],['normal',b.n],['color',b.c]]) geometry.setAttribute(key,new THREE.Float32BufferAttribute(data,3));
    geometry.setIndex(b.i); joint.add(new THREE.Mesh(geometry,mat));
  }
  parts.clear();
  return {root,bones,update};
}
