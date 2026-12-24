const assetUrl=function(p){return (window.ASSET_MAP&&window.ASSET_MAP[p])||p;};
/* ============================================================
 * 狙击外星人 · CAMO  ——  真实街景找茬射击
 * 外星人取所在建筑颜色染色融入场景，只靠眼睛/呼吸暴露
 * 纯 Canvas 2D + 本地素材，双击 index.html 即可游玩
 * ============================================================ */
(() => {
'use strict';

const W=720,H=1280;   // 竖屏画布：场景图 9:16 整张铺满、一屏看全
const canvas=document.getElementById('game');
const ctx=canvas.getContext('2d');
const stage=document.getElementById('stage');
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// ---------- 关卡数据 ----------
// count 外星人数, time 限时(秒), eye 眼睛破绽强度(越大越明显), gun 枪械图
const GUNS=['照片_M4A4.png','照片_AUG.png','照片_AWP.png','照片_Galil.png','照片_M4A1S.png','照片_SG553.png'];
// 武器库：低模枪械（assets/armory/），file 为中文名，展示名做中文化
const WEAPONS=[
  {f:'低模_AK47_熔渣.png', name:'AK47 · 熔渣'},
  {f:'低模_AUG_沙蚀.png', name:'AUG · 沙蚀'},
  {f:'低模_AWP.png', name:'AWP · 原装'},
  {f:'低模_AWP_星图.png', name:'AWP · 星图'},
  {f:'低模_AWP_毒鳞.png', name:'AWP · 毒鳞'},
  {f:'低模_AWP_白鲸.png', name:'AWP · 白鲸'},
  {f:'低模_AWP_赤线.png', name:'AWP · 赤线'},
  {f:'低模_AWP_青铜.png', name:'AWP · 青铜'},
  {f:'低模_Galil.png', name:'Galil · 原装'},
  {f:'低模_Galil_锈斑.png', name:'Galil · 锈斑'},
  {f:'低模_M4A1S.png', name:'M4A1S · 原装'},
  {f:'低模_M4A1S_雾鸦.png', name:'M4A1S · 雾鸦'},
  {f:'低模_M4A4.png', name:'M4A4 · 原装'},
  {f:'低模_M4A4_外科.png', name:'M4A4 · 外科'},
  {f:'低模_SG553.png', name:'SG553 · 原装'},
  {f:'低模_SG553_极夜.png', name:'SG553 · 极夜'},
];
const LEVELS=[
  {n:1, count:5,  time:60, eye:1.0, breathe:1.0, desc:'两排楼。五只。'},
  {n:2, count:8,  time:70, eye:.95, breathe:.95, desc:'招牌多了，能藏的地方也多了。'},
  {n:3, count:11, time:80, eye:.9,  breathe:.9,  desc:'老城区的管道，比看上去能装。'},
  {n:4, count:14, time:92, eye:.82, breathe:.85, desc:'黄昏会把所有颜色洗一遍。'},
  {n:5, count:17, time:105,eye:.75, breathe:.8,  desc:'屋顶很空。水箱里没有水。'},
  {n:6, count:20, time:118,eye:.68, breathe:.72, desc:'整片街区，一个颜色。二十只。'},
  {n:7, count:23, time:132,eye:.6,  breathe:.66, desc:'雨把倒影还给了它们。'},
  {n:8, count:26, time:148,eye:.54, breathe:.6,  desc:'这一片，楼长得都一样。'},
  {n:9, count:29, time:165,eye:.48, breathe:.54, desc:'整座城都在反光。'},
  {n:10,count:32, time:185,eye:.42, breathe:.48, desc:'最后一次。它们开始换地方了。',migrate:true},
];

// ---------- 存档 ----------
const SAVE_KEY='camo_sniper_save_v1';
let save={unlocked:1,best:{},muted:false,introSeen:false,weapon:4};
try{const raw=localStorage.getItem(SAVE_KEY);if(raw)save=Object.assign(save,JSON.parse(raw));}catch(e){}
function persist(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(save));}catch(e){}}

// ---------- 状态 ----------
let state='menu'; // menu intro playing clear fail ending
let lvl=0,cfg=null;
let aliens=[],holes=[],particles=[],hitTexts=[];
let sceneImg=null;                 // 当前场景图 Image
const sceneCache={};               // 预加载的场景图缓存
let sw=0,sh=0;                     // 场景缩放后的世界尺寸
let alienSprite=null;              // 抠图后的外星人 Image
let gunImg=null;                   // 当前枪械图
let cam={x:0,y:0,zoom:1};
let userZoom=1;                    // 玩家滚轮设定的基准缩放（道具只临时叠加，不覆盖它）
let scope=false;                   // 是否开镜
let aim={x:W/2,y:H/2};             // 开镜准星(屏幕坐标)
let ammo=0,killed=0,timeLeft=0,totalTime=0;
let startedAt=0,now=0,dt=0;
let radarN=2,zoomN=2;
let radarUntil=0,zoomUntil=0;
let failTimer=0;
let recoil=0,redFlash=0,hitFlash=0;
let toastTimer=0,subTimer=0,introIdx=0,introTimer=0;
let pointer={down:false,sx:0,sy:0,moved:0};
let keys={};
let mouse={x:W/2,y:H/2};

// ---------- 音效 ----------
const Sound=(()=>{
  let ac=null;
  // 真实音效池：<audio> 播放本地 wav，file:// 下不受 canvas 污染影响；多实例轮换支持快速连射
  const pools={shot:[],hurt:[]},cursors={shot:0,hurt:0};
  (function preloadSfx(){
    try{
      const cfg={shot:[assetUrl('assets/sfx/gunshot.wav'),5],hurt:[assetUrl('assets/sfx/hurt.wav'),4]};
      for(const k in cfg)for(let i=0;i<cfg[k][1];i++){const a=new Audio(cfg[k][0]);a.preload='auto';pools[k].push(a);}
    }catch(e){}
  })();
  function playSfx(kind,vol){
    const arr=pools[kind];if(!arr||!arr.length)return false;
    const a=arr[cursors[kind]++%arr.length];
    try{a.pause();a.currentTime=0;a.volume=vol==null?1:vol;const p=a.play();if(p&&p.catch)p.catch(()=>{});return true;}catch(e){return false;}
  }
  function ensure(){if(!ac){try{ac=new(window.AudioContext||window.webkitAudioContext)();}catch(e){}}if(ac&&ac.state==='suspended')ac.resume();return ac;}
  function tone(f,t,d,type='sine',peak=.2,slide=null){const c=ensure();if(!c)return;const o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(slide)o.frequency.exponentialRampToValueAtTime(slide,t+d);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+.005);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g).connect(c.destination);o.start(t);o.stop(t+d+.03);}
  function noise(t,d,peak,ff){const c=ensure();if(!c)return;const n=Math.floor(c.sampleRate*d),buf=c.createBuffer(1,n,c.sampleRate),data=buf.getChannelData(0);for(let i=0;i<n;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/n,1.5);const s=c.createBufferSource();s.buffer=buf;const g=c.createGain();g.gain.setValueAtTime(peak,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);let node=s;if(ff){const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=ff;s.connect(f);node=f;}node.connect(g).connect(c.destination);s.start(t);}
  return{
    unlock(){ensure();},
    // 真实狙击枪"砰"：优先播放实拍建模的 gunshot.wav，加载失败才回退到 Web Audio 合成
    shot(){if(playSfx('shot',.95))return;
      const c=ensure();if(!c)return;const t=c.currentTime;
      noise(t,.05,.8,5200);noise(t,.13,.6,1300);tone(150,t,.22,'sine',.45,42);
      noise(t+.06,.05,.22,4200);noise(t+.11,.32,.14,650);
    },
    // 上膛（拉枪机）：枪响后短延时触发（音量拉满确保清晰可闻）
    reload(){playSfx('reload',1);},
    // 弹壳掉落叮当：上膛后触发
    shell(){playSfx('shell',1);},
    // 命中惊叫：短促平稳的"呃！"（已去掉呻吟感）
    hurt(){if(playSfx('hurt',.9))return;
      const c=ensure();if(!c)return;const t=c.currentTime;tone(250,t,.18,'sawtooth',.14,215);
    },
    // 命中：短促闷响（与叫声叠加，更"实"）
    hit(){const c=ensure();if(!c)return;const t=c.currentTime;
      noise(t,.07,.28,900);tone(160,t,.13,'sine',.24,80);
      [4200,5400,6800].forEach((f,i)=>tone(f,t+i*.03,.1,'sine',.06));
    },
    miss(){const c=ensure();if(!c)return;const t=c.currentTime;tone(130,t,.16,'sine',.13,70);noise(t+.02,.07,.05,900);},
    win(){const c=ensure();if(!c)return;const t=c.currentTime;[523,659,784,1046].forEach((f,i)=>tone(f,t+i*.14,.4,'sine',.12));},
    fail(){const c=ensure();if(!c)return;const t=c.currentTime;[330,262,196].forEach((f,i)=>tone(f,t+i*.18,.4,'triangle',.12));},
    ping(){const c=ensure();if(!c)return;tone(1400,c.currentTime,.1,'sine',.06);},
    click(){const c=ensure();if(!c)return;tone(720,c.currentTime,.05,'sine',.05);}
  };
})();
['shot','hit','hurt','reload','shell','miss','win','fail','ping','click'].forEach(k=>{const o=Sound[k];Sound[k]=function(){if(save.muted)return;return o.apply(Sound,arguments);};});

// ---------- 预加载素材 ----------
function loadImage(src){return new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=src;});}
async function preload(){
  alienSprite=await loadImage(assetUrl('assets/alien_cut.png'));
  await Promise.all([1,2,3,4,5,6,7,8,9,10].map(async i=>{
    sceneCache[i]=await loadImage(assetUrl(`assets/scenes/s${i}.jpg`));
  }));
}

// ---------- 颜色空间工具 ----------
function rgb2hsl(r,g,b){
  r/=255;g/=255;b/=255;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
  let h=0,s=0,l=(mx+mn)/2;
  if(d){
    s=d/(1-Math.abs(2*l-1));
    if(mx===r)h=((g-b)/d)%6;
    else if(mx===g)h=(b-r)/d+2;
    else h=(r-g)/d+4;
    h*=60;if(h<0)h+=360;
  }
  return [h,s,l];
}
function hsl2rgb(h,s,l){
  h=((h%360)+360)%360;
  const c=(1-Math.abs(2*l-1))*s, x=c*(1-Math.abs((h/60)%2-1)), m=l-c/2;
  let r,g,b;
  if(h<60)[r,g,b]=[c,x,0];else if(h<120)[r,g,b]=[x,c,0];
  else if(h<180)[r,g,b]=[0,c,x];else if(h<240)[r,g,b]=[0,x,c];
  else if(h<300)[r,g,b]=[x,0,c];else[r,g,b]=[c,0,x];
  return [Math.round((r+m)*255),Math.round((g+m)*255),Math.round((b+m)*255)];
}
// 同色系伪装：外星人取藏身地的色相（几乎不变，仅 ±4° 微抖），和建筑/地面"一个色系"；
// 唯一破绽是明度/饱和度的细微差异——比藏身地略亮或略暗一点点，让玩家能找到。
// 越简单的关卡破绽越大（好找），越后面的关卡破绽越小（难找）。
function camoColor(rgb,level){
  const [h,s,l]=rgb2hsl(rgb[0],rgb[1],rgb[2]);
  const k=0.16-(level-1)*0.011;             // 破绽强度：关1≈0.16，关10≈0.06
  const hh=h+(Math.random()*2-1)*4;         // 同色系：色相只抖 ±4°
  const ss=clamp(s+(Math.random()<0.5?-1:1)*k*1.1,0.04,0.95); // 饱和度微调
  const ll=clamp(l+(Math.random()<0.5?-1:1)*k*1.5,0.08,0.94); // 明度微调（主要破绽）
  return hsl2rgb(hh,ss,ll);
}

// ---------- 姿势库 ----------
// 通过镜像/倾斜/压扁/拉伸制造不同躲藏姿势；关卡内轮换使用，一屏多种姿势并存
const POSES=[
  {flip:false,rot:0,    sx:1,   sy:1},    // 站
  {flip:true, rot:0,    sx:1,   sy:1},    // 镜像站
  {flip:false,rot:-.16, sx:1.12,sy:.80}, // 蹲/斜靠
  {flip:true, rot:.14,  sx:1.12,sy:.80}, // 镜像斜靠
  {flip:false,rot:.10,  sx:.80, sy:1.18},// 瘦高/悬挂
  {flip:true, rot:-.10, sx:.80, sy:1.18},// 镜像瘦高
  {flip:false,rot:.28,  sx:.92, sy:.94}, // 侧倾
  {flip:true, rot:-.28, sx:.92, sy:.94}, // 镜像侧倾
  {flip:false,rot:1.52, sx:1,   sy:1},   // 横躺（斑马线上躺平）
  {flip:true, rot:1.52, sx:1,   sy:1},   // 镜像横躺
  {flip:false,rot:-1.52,sx:1,   sy:1},   // 反向横躺
  {flip:false,rot:1.15, sx:.9,  sy:.9},  // 斜躺
  {flip:true, rot:-1.15,sx:.9,  sy:.9},  // 镜像斜躺
  {flip:false,rot:.5,   sx:1.2, sy:.7},  // 极扁贴地（趴在路沿）
];
// 浅色低饱和位置（斑马线/白墙/浅灰路面）优先用躺姿，贴合"白色躺在斑马线"的藏法
const LIE_POSES=[8,9,10,11,12,13];

// ---------- 外星人染色 ----------
// 身体色 = 藏身地的同色系色（camoColor），眼睛/身体都同色系，不留白眼。
// 用精灵 alpha 裁出人形，整只同色只靠明度/饱和度细微差异暴露；再套用姿势变换。
function tintSprite(rgb,level,targetH,pose){
  const src=alienSprite;
  const s=targetH/src.height;
  const w=Math.max(6,Math.round(src.width*s)),h=Math.round(targetH);
  const body=camoColor(rgb,level);
  const pad=Math.ceil(h*0.35)+4;
  const c=document.createElement('canvas');c.width=w+pad*2;c.height=h+pad*2;
  const g=c.getContext('2d');

  // 纯 canvas 合成着色（不使用 getImageData —— file:// 双击打开时本地图片会污染
  // canvas，getImageData 会抛 SecurityError 导致关卡初始化崩溃、按钮点不动）。
  // 实心质感：先把原精灵的明暗"乘"进身体色（白色区域=亮身体色，深色眼睛/轮廓=同色系深影，
  // 立体感来自原图明暗，且眼睛不再是白/黑），再用 source-in 把整只限制在身体色色相内，
  // 最后用精灵 alpha 裁出人形。全程不透明，不再是贴在场景上的薄色片。
  const tmp=document.createElement('canvas');tmp.width=w;tmp.height=h;
  const tg=tmp.getContext('2d');

  // ① 铺满身体色
  tg.fillStyle=`rgb(${body[0]},${body[1]},${body[2]})`;tg.fillRect(0,0,w,h);
  // ② multiply 叠原精灵：白色≈保留亮色，黑眼/轮廓≈压成同色深影（不透明度 0.55，立体感明显）
  tg.globalCompositeOperation='multiply';
  tg.globalAlpha=0.55;
  tg.drawImage(src,0,0,w,h);
  tg.globalAlpha=1;
  // ③ 再叠一层纯身体色提亮整体，把深影收敛为同色系浅阴影（避免眼睛过黑），维持实心亮度
  tg.globalCompositeOperation='source-over';
  tg.globalAlpha=0.28;
  tg.fillStyle=`rgb(${body[0]},${body[1]},${body[2]})`;tg.fillRect(0,0,w,h);
  tg.globalAlpha=1;
  // ④ 用精灵 alpha 裁人形（不透明区域实心）
  tg.globalCompositeOperation='destination-in';
  tg.drawImage(src,0,0,w,h);

  // 姿势变换
  g.save();
  g.translate(c.width/2,c.height/2);
  if(pose.flip)g.scale(-1,1);
  if(pose.rot)g.rotate(pose.rot);
  g.scale(pose.sx,pose.sy);
  g.drawImage(tmp,-w/2,-h/2,w,h);
  g.restore();
  return c;
}

// 命中后显形：用原始素材（白身+灰眼），按相同姿势/尺寸渲染，位置姿态与躲藏时完全一致，
// 只把"伪装色"换成"本体色"，形成"被识破、现出原形"的反馈。
function makeRevealSprite(targetH,pose){
  const src=alienSprite;
  const s=targetH/src.height;
  const w=Math.max(6,Math.round(src.width*s)),h=Math.round(targetH);
  const pad=Math.ceil(h*0.35)+4;
  const c=document.createElement('canvas');c.width=w+pad*2;c.height=h+pad*2;
  const g=c.getContext('2d');
  g.save();
  g.translate(c.width/2,c.height/2);
  if(pose.flip)g.scale(-1,1);
  if(pose.rot)g.rotate(pose.rot);
  g.scale(pose.sx,pose.sy);
  g.drawImage(src,-w/2,-h/2,w,h);
  g.restore();
  return c;
}

// ---------- 关卡初始化 ----------
function startLevel(idx){
  lvl=idx;cfg=LEVELS[idx];
  const n=cfg.n;
  // 竖屏：场景图 9:16 整张铺满画布，一屏看全（无需拖动，所有外星人都在视野里）
  sw=W; sh=H;
  sceneImg=sceneCache[n]||null;
  if(!sceneImg){sceneImg=new Image();sceneImg.src=assetUrl(`assets/scenes/s${n}.jpg`);}
  // 用 SCENE_SPOTS 生成外星人：整张图均匀随机分布，每只取所在位置的精确颜色。
  // 均匀选点（不再偏向高饱和区）：斑马线→白、蓝楼→蓝、招牌→红、灰楼→灰，各自融入背景。
  const spots=SCENE_SPOTS[String(n)]||SCENE_SPOTS['1'];
  const order=spots.map((_,i)=>i);
  for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  const idxs=order.slice(0,cfg.count);
  aliens=[];holes=[];particles=[];hitTexts=[];
  const AH=Math.max(46,H*0.048); // 占屏高约4.8%

  for(let i=0;i<cfg.count;i++){
    const spot=spots[idxs[i]];
    const nx=spot[0],ny=spot[1],rgb=[spot[2],spot[3],spot[4]];
    const size=AH*(0.9+Math.random()*0.2);
    // 姿势：浅色低饱和位置（斑马线/白墙/浅灰路面）优先躺姿，其余姿势轮换；一屏多种姿势并存
    const [ph,ps,pl]=rgb2hsl(rgb[0],rgb[1],rgb[2]);
    let pi;
    if(pl>0.60 && ps<0.22) pi=LIE_POSES[Math.floor(Math.random()*LIE_POSES.length)];
    else pi=Math.floor(Math.random()*POSES.length);
    const pose=POSES[pi];
    const sprite=tintSprite(rgb,n,size,pose);
    const reveal=makeRevealSprite(size,pose);
    const wx=nx*sw-sprite.width/2, wy=ny*sh-sprite.height/2;
    aliens.push({
      x:wx, y:wy, w:sprite.width, h:sprite.height, sprite, reveal,
      alive:true, dying:0, t:Math.random()*10, breath:cfg.breathe,
      dx:0,dy:0, blink:Math.random()*4, migrating:0,
      pose:pi, hueShift:null
    });
  }
  ammo=cfg.count;killed=0;
  totalTime=cfg.time;timeLeft=cfg.time;
  radarN=2;zoomN=2;radarUntil=0;zoomUntil=0;
  recoil=0;redFlash=0;hitFlash=0;
  scope=false;
  userZoom=1;cam.zoom=1;               // 场景整张铺满竖屏，滚轮可放大看细节
  cam.x=sw/2;cam.y=sh/2;
  clampCam();
  aim.x=W/2;aim.y=H/2;
  state='playing';startedAt=performance.now();
  updateHUD();
  hideLayers();
  showSub(cfg.desc,3000);
  // 使用武器库中选中的枪（低模透明图）
  const w=WEAPONS[clamp(save.weapon,0,WEAPONS.length-1)]||WEAPONS[0];
  loadImage(assetUrl('assets/armory/'+w.f)).then(im=>{gunImg=im;});
  Sound.click();
}
function sceneCanvasHeight(baseW){ // s*.jpg 为完整原图 1152 x 2048
  return 2048*(W/baseW);
}
function clampCam(){
  const halfW=W/2/cam.zoom, halfH=H/2/cam.zoom;
  // 场景宽度正好=视口(zoom=1)，放大后可左右；纵向可上下浏览
  if(sw<=halfW*2) cam.x=sw/2; else cam.x=clamp(cam.x,halfW,sw-halfW);
  cam.y=clamp(cam.y,halfH,Math.max(halfH,sh-halfH));
}

// ---------- 命中 / 射击 ----------
function screenToWorld(sx,sy){
  return {x:(sx-W/2)/cam.zoom+cam.x, y:(sy-H/2)/cam.zoom+cam.y};
}
function shoot(sx,sy){
  if(state!=='playing'||ammo<=0)return;
  Sound.shot();ammo--;recoil=1;
  // 按用户要求：只保留真实狙击枪"砰"声，去掉上膛/弹壳掉落等后续声音
  const wp=screenToWorld(sx,sy);
  let hit=null;
  for(const a of aliens){
    if(!a.alive)continue;
    const ax=a.x+a.dx, ay=a.y+a.dy;
    if(wp.x>=ax-6 && wp.x<=ax+a.w+6 && wp.y>=ay-6 && wp.y<=ay+a.h+6){hit=a;break;}
  }
  if(hit){
    hit.alive=false;hit.dying=0.001;killed++;Sound.hit();Sound.hurt();hitFlash=1;
    // 红色喷溅（卡通荧光红+白点，非血腥），随后本体显形（白身灰眼）放大0.5s再缩回
    spawnParticles(hit.x+hit.w/2,hit.y+hit.h/2);
    // "精准"红字：字号随外星人大小，命中瞬间弹出放大→缩回原大小→淡出
    hitTexts.push({x:hit.x+hit.w/2, y:hit.y+hit.h*0.32,
      size:clamp(hit.h*0.46,26,64), t:0});
    updateHUD();
    if(killed>=aliens.length)setTimeout(levelClear,1500);
  }else{
    holes.push({x:wp.x,y:wp.y});Sound.miss();redFlash=.6;
    updateHUD();
    checkFail();
  }
}
function spawnParticles(x,y){
  // 卡通荧光红喷溅 + 少量白色高光点，非血腥：像被颜料命中一样
  const n=14+Math.floor(Math.random()*8);
  const palette=['#ff3b5c','#ff5470','#ff2f4f','#ff8098','#ffffff'];
  for(let i=0;i<n;i++){
    const ang=Math.random()*Math.PI*2,sp=90+Math.random()*170;
    particles.push({x,y,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp-70,
      life:.6+Math.random()*.45,max:1.05,r:2.5+Math.random()*4,
      color:palette[Math.floor(Math.random()*palette.length)]});
  }
}
function checkFail(){
  if(ammo<=0 && killed<aliens.length){doFail('弹药耗尽。',`还差 ${aliens.length-killed} 只。`);}
}
function doFail(title,sub){
  if(state!=='playing')return;
  state='fail';failTimer=3;Sound.fail();
  $('failMsg').textContent=title;$('failSub').textContent=sub+'　按 R 重来';
  showLayer('fail');
}

// ---------- 流程 ----------
function levelClear(){
  if(state!=='playing')return;
  state='clear';Sound.win();
  const used=totalTime-timeLeft;
  const ratio=timeLeft/totalTime;
  let stars=ratio>.5?3:ratio>.25?2:1;
  const prev=save.best[cfg.n];
  const rec=!prev||used<prev.used;
  if(rec)save.best[cfg.n]={used,stars};
  else if(stars>prev.stars)save.best[cfg.n]={used:Math.min(used,prev.used),stars};
  if(cfg.n>=save.unlocked&&cfg.n<10)save.unlocked=cfg.n+1;
  persist();
  $('rStars').textContent='★'.repeat(stars)+'☆'.repeat(3-stars);
  $('rTitle').textContent=stars===3?'一发不多。':stars===2?'找齐了。慢了一点。':'找齐了。';
  $('rTime').textContent=`用时 ${fmt(used)} · 剩余 ${Math.ceil(timeLeft)}s`;
  $('rRec').textContent=rec?'比上次快。':'';
  $('btnNext').style.display=cfg.n>=10?'none':'';
  hideLayers();showLayer('result');
}
function fmt(s){const m=Math.floor(s/60),ss=Math.floor(s%60);return `${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;}
function nextLevel(){Sound.click();if(cfg.n>=10)showEnding();else startLevel(lvl+1);}
function showEnding(){
  state='ending';hideLayers();showLayer('ending');
  const lns=document.querySelectorAll('#ending .endLn');lns.forEach(l=>l.classList.remove('show'));
  lns.forEach((l,i)=>setTimeout(()=>l.classList.add('show'),500+i*1400));
  setTimeout(()=>{showLayer('ending',false);showMenu();},500+2*1400+3200);
}
function showMenu(){
  state='menu';hideLayers();showLayer('menu');
  const grid=$('levels');grid.innerHTML='';
  for(let i=1;i<=10;i++){
    const lock=i>save.unlocked;const best=save.best[i];
    const el=document.createElement('div');
    el.className='lv'+(lock?' lock':'');
    el.innerHTML=`${i}<div class="s">${best?'★'.repeat(best.stars):''}</div>`;
    if(!lock)el.onclick=()=>{Sound.unlock();Sound.click();startLevel(i-1);};
    grid.appendChild(el);
  }
  $('mbg').src=assetUrl('assets/scenes/s1.jpg');
  const w=WEAPONS[clamp(save.weapon,0,WEAPONS.length-1)]||WEAPONS[0];
  $('menuGun').src=assetUrl('assets/armory/'+w.f);
}

// ---------- 武器库 ----------
let armoryPick=clamp(save.weapon,0,WEAPONS.length-1);
function renderArmory(){
  const grid=$('wpGrid');grid.innerHTML='';
  WEAPONS.forEach((w,i)=>{
    const el=document.createElement('div');
    el.className='wp'+(i===armoryPick?' sel':'');
    el.innerHTML=`<div class="tick">✓</div><img src="${assetUrl('assets/armory/'+w.f)}" alt=""><div class="nm">${w.name}</div>`;
    el.onclick=()=>{armoryPick=i;Sound.click();renderArmory();
      $('wpCur').textContent='已选：'+WEAPONS[i].name;};
    grid.appendChild(el);
  });
  $('wpCur').textContent='已选：'+WEAPONS[armoryPick].name;
}
function openArmory(){Sound.unlock();Sound.click();armoryPick=clamp(save.weapon,0,WEAPONS.length-1);renderArmory();showLayer('armory');}
function closeArmory(commit){
  Sound.click();hideLayers();showLayer('menu');
  if(commit){save.weapon=armoryPick;persist();
    const w=WEAPONS[armoryPick];$('menuGun').src=assetUrl('assets/armory/'+w.f);
    toast('已装备 '+w.name);}
}
function playIntro(){
  state='intro';hideLayers();showLayer('intro');
  const LINES=['秋天到了。城市没有换季。','楼里还亮着灯。没有人。','它们藏在颜色里。一百八十五只。','你有一样多的子弹。'];
  introIdx=0;introTimer=performance.now();
  $('introTxt').textContent=LINES[0];$('introTxt').classList.add('show');
  window.__introLines=LINES;
}
function skipIntro(){if(state!=='intro')return;$('introTxt').classList.remove('show');hideLayers();save.introSeen=true;persist();startLevel(0);}

// ---------- 层 / 文案 ----------
const LAYERS=['menu','armory','intro','result','fail','ending','sub'];
function showLayer(id,on=true){$(id).classList.toggle('show',on);}
function hideLayers(){LAYERS.forEach(id=>$(id).classList.remove('show'));}
function showSub(text,ms=2600){$('subTxt').textContent=text;$('subTxt').classList.add('show');clearTimeout(subTimer);subTimer=setTimeout(()=>$('subTxt').classList.remove('show'),ms);}
function toast(text,ms=1500){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),ms);}
function updateHUD(){
  if(!cfg)return;
  $('lvV').textContent=String(cfg.n).padStart(2,'0');
  $('leftV').textContent=aliens.length-killed;
  $('timeV').innerHTML=`${Math.max(0,Math.ceil(timeLeft))}<small>s</small>`;
  const urg=timeLeft<=10;$('timeV').classList.toggle('urgent',urg);$('timebarFill').classList.toggle('urgent',urg);
  $('timebarFill').style.width=(timeLeft/totalTime*100)+'%';
  const ar=$('ammoRow');ar.innerHTML='';
  for(let i=0;i<cfg.count;i++){const b=document.createElement('div');b.className='bullet'+(i>=ammo?' used':'');ar.appendChild(b);}
  $('radarN').textContent='×'+radarN;$('zoomN').textContent='×'+zoomN;
  $('toolRadar').classList.toggle('disabled',radarN<=0);
  $('toolZoom').classList.toggle('disabled',zoomN<=0);
}

// ---------- 道具 ----------
function useRadar(){
  if(state!=='playing'||radarN<=0)return;
  radarN--;radarUntil=performance.now()+2500;Sound.ping();updateHUD();toast('探测波：红圈标记');
}
function useZoom(){
  if(state!=='playing'||zoomN<=0)return;
  zoomN--;zoomUntil=performance.now()+6000;Sound.ping();updateHUD();toast('放大镜：6 秒高倍');
}

// ---------- 绘制 ----------
function draw(){
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,W,H);
  if(state==='menu'||state==='intro'||state==='ending'){ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);return;}
  if(!sceneImg||!sceneImg.complete){ctx.fillStyle='#111';ctx.fillRect(0,0,W,H);return;}

  const z=cam.zoom;
  ctx.save();
  ctx.translate(W/2-cam.x*z+(Math.random()-.5)*recoil*8, H/2-cam.y*z+(Math.random()-.5)*recoil*8);
  ctx.scale(z,z);
  ctx.drawImage(sceneImg,0,0,sw,sh);

  // 弹孔
  ctx.fillStyle='rgba(15,15,18,.85)';
  for(const h of holes){ctx.beginPath();ctx.arc(h.x,h.y,3.5,0,7);ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,.3)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(h.x,h.y,5,0,7);ctx.stroke();}

  // 外星人（只画视口内）
  const vx0=cam.x-W/2/z-60,vx1=cam.x+W/2/z+60,vy0=cam.y-H/2/z-60,vy1=cam.y+H/2/z+60;
  for(const a of aliens){
    const cx=a.x+a.dx,cy=a.y+a.dy;
    if(cx<vx0||cx>vx1||cy<vy0||cy>vy1)continue;
    if(a.dying>0){
      // 命中显形：白身灰眼本体 → 快速放大 → 保持0.5s → 缩回原样 → 停留看清 → 淡出
      const t=a.dying-0.001, eo=x=>1-Math.pow(1-clamp(x,0,1),3);
      let scale,alpha=1;
      if(t<0.08)      scale=1+0.55*eo(t/0.08);              // 弹入：放大到1.55
      else if(t<0.58) scale=1.55;                            // 保持放大0.5秒（"额！"）
      else if(t<0.82) scale=1.55-0.55*eo((t-0.58)/0.24);     // 缩回原样
      else            scale=1;                               // 原样停留，看清白身灰眼本体
      if(t>1.15)alpha=clamp(1-(t-1.15)/0.3,0,1);             // 最后淡出
      ctx.save();
      ctx.translate(cx+a.w/2,cy+a.h/2);
      ctx.scale(scale,scale);
      ctx.globalAlpha=alpha;
      ctx.drawImage(a.reveal,-a.w/2,-a.h/2);
      ctx.restore();
      continue;
    }
    if(!a.alive)continue;
    ctx.drawImage(a.sprite,cx,cy);
  }
  // 粒子
  for(const p of particles){ctx.globalAlpha=clamp(p.life/p.max,0,1);ctx.fillStyle=p.color;
    ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,7);ctx.fill();}
  ctx.globalAlpha=1;

  // 雷达圈（绘制在世界坐标）
  if(radarUntil>performance.now()){
    const pulse=(radarUntil-performance.now())/2500;
    for(const a of aliens){if(!a.alive)continue;
      const cx=a.x+a.w/2+a.dx,cy=a.y+a.h/2+a.dy;
      ctx.strokeStyle=`rgba(255,59,48,${.4+.5*pulse})`;ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(cx,cy,22+Math.sin(performance.now()/150)*4,0,7);ctx.stroke();
      ctx.fillStyle='rgba(255,59,48,.7)';ctx.beginPath();ctx.arc(cx,cy,4,0,7);ctx.fill();
    }
  }
  // "精准"红字：弹出放大 → 缩回原大小 → 停留 → 淡出（字号已随外星人大小设定）
  for(const ht of hitTexts){
    const t=ht.t, eo=x=>1-Math.pow(1-clamp(x,0,1),3);
    let s,alpha=1;
    if(t<0.12)      s=0.3+1.2*eo(t/0.12);        // 放大冲到 1.5
    else if(t<0.40) s=1.5-0.5*eo((t-0.12)/0.28); // 缩回原大小 1.0
    else            s=1;                           // 原大小停留
    if(t>0.85)alpha=clamp(1-(t-0.85)/0.35,0,1);   // 淡出
    if(alpha<=0)continue;
    ctx.save();
    ctx.translate(ht.x,ht.y-14);
    ctx.scale(s,s);
    ctx.font=`900 ${ht.size}px 'Noto Sans SC','Microsoft YaHei',system-ui,sans-serif`;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.lineJoin='round';ctx.lineWidth=Math.max(3,ht.size*0.16);
    ctx.strokeStyle='rgba(10,10,14,.92)';ctx.strokeText('精准',0,0);
    ctx.shadowColor='rgba(255,20,30,.9)';ctx.shadowBlur=ht.size*0.35;
    ctx.fillStyle='#ff2b2b';ctx.fillText('精准',0,0);
    ctx.restore();
  }
  ctx.restore();

  if(scope)drawScope();
  drawHUDCanvas();
}

function drawScope(){
  // 狙击镜遮罩：圆形通光孔跟随准星（点哪看哪，可覆盖全屏每个目标）
  const cx=aim.x,cy=aim.y,R=Math.min(W,H)*0.4;
  ctx.save();
  ctx.fillStyle='rgba(0,0,0,.93)';
  // 用四个矩形遮挡圆外区域（避免 arc+evenodd 产生楔形瑕疵）
  ctx.fillRect(0,0,W,cy-R);
  ctx.fillRect(0,cy+R,W,H-(cy+R));
  ctx.fillRect(0,cy-R,cx-R,2*R);
  ctx.fillRect(cx+R,cy-R,W-(cx+R),2*R);
  // 镜内轻微暗角
  const g=ctx.createRadialGradient(cx,cy,R*.5,cx,cy,R);
  g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,0,.5)');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.fill();
  // 十字准星（中心留缺口）
  ctx.strokeStyle='rgba(255,70,60,.9)';ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.moveTo(cx-R,cy);ctx.lineTo(cx-16,cy);ctx.moveTo(cx+16,cy);ctx.lineTo(cx+R,cy);
  ctx.moveTo(cx,cy-R);ctx.lineTo(cx,cy-16);ctx.moveTo(cx,cy+16);ctx.lineTo(cx,cy+R);
  ctx.stroke();
  // 刻度
  ctx.fillStyle='rgba(255,70,60,.75)';
  for(let i=-4;i<=4;i++){if(i===0)continue;const y=cy+i*26;ctx.fillRect(cx-4,y,8,1);}
  ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=3;
  ctx.beginPath();ctx.arc(cx,cy,R,0,7);ctx.stroke();
  ctx.restore();
  // 枪械图：缩小+半透明放右下角，不遮挡视野
  if(gunImg&&gunImg.complete){
    const gw=250,gh=gw*gunImg.height/gunImg.width;
    ctx.save();
    ctx.globalAlpha=.5;
    ctx.drawImage(gunImg,W-gw-12,H-gh-230,gw,gh);
    ctx.restore();
  }
}

function drawHUDCanvas(){
  if(hitFlash>0){ctx.fillStyle=`rgba(92,225,255,${hitFlash*.2})`;ctx.fillRect(0,0,W,H);}
  if(redFlash>0){ctx.fillStyle=`rgba(255,59,48,${redFlash*.22})`;ctx.fillRect(0,0,W,H);}
}

// ---------- 更新 ----------
function update(){
  dt=Math.min(.05,(performance.now()-(now||performance.now()))/1000);now=performance.now();
  if(state==='playing'){
    // 平移
    const sp=460/cam.zoom*dt;
    if(keys['w'])cam.y-=sp;if(keys['s'])cam.y+=sp;
    if(keys['a'])cam.x-=sp;if(keys['d'])cam.x+=sp;
    clampCam();
    // 倒计时
    timeLeft-=dt;
    if(timeLeft<=0){timeLeft=0;updateHUD();doFail('时间到。',`还差 ${aliens.length-killed} 只。`);}
    // 外星人呼吸/微移/眨眼
    for(const a of aliens){
      if(a.dying>0){a.dying+=dt;continue;}   // 已命中：推进显形动画计时（最多显现 1.1s 后移除）
      if(!a.alive)continue;
      a.t+=dt;
      a.dy=Math.sin(a.t*1.6)*a.breath*1.8;
      a.dx=Math.sin(a.t*0.9+1)*a.breath*1.1;
      if(cfg.migrate){a.migrating+=dt;if(a.migrating>9){a.migrating=0;a.x+=(Math.random()-.5)*70;a.y+=(Math.random()-.5)*40;}}
    }
    recoil=Math.max(0,recoil-dt*4);
    redFlash=Math.max(0,redFlash-dt*2);
    hitFlash=Math.max(0,hitFlash-dt*2.5);
    particles=particles.filter(p=>{p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=210*dt;return p.life>0;});
    for(const ht of hitTexts)ht.t+=dt;
    hitTexts=hitTexts.filter(ht=>ht.t<1.2);
    // 开镜高倍道具：在 userZoom 基准上临时叠加，结束后回到 userZoom（不再写死 1）
    if(zoomUntil>performance.now() && !scope){cam.zoom=lerp(cam.zoom,clamp(userZoom*1.9,1,3),.1);clampCam();}
    else if(zoomUntil<=performance.now() && !scope){cam.zoom=lerp(cam.zoom,userZoom,.1);clampCam();}
    updateHUD();
  }else{
    if(state==='fail'){failTimer-=dt;if(failTimer<=0)startLevel(lvl);}
  }
  if(state==='intro'){
    const el=performance.now()-introTimer;
    if(el>1900){
      introIdx++;
      const LINES=window.__introLines||[];
      if(introIdx>=LINES.length){skipIntro();return;}
      $('introTxt').classList.remove('show');
      setTimeout(()=>{$('introTxt').textContent=LINES[introIdx];$('introTxt').classList.add('show');},350);
      introTimer=performance.now();
    }
  }
}
function lerp(a,b,t){return a+(b-a)*t;}
function loop(){requestAnimationFrame(loop);update();draw();}

// ---------- 输入 ----------
function scaleStage(){const s=Math.min(window.innerWidth/W,window.innerHeight/H);stage.style.transform=`scale(${s})`;}
window.addEventListener('resize',scaleStage);
function localPos(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H};}

// 左键 = 开火射击；右键 = 开镜/关镜切换
canvas.addEventListener('mousedown',e=>{
  Sound.unlock();
  if(state!=='playing')return;
  const p=localPos(e);
  if(e.button===2){ openScope(!scope); e.preventDefault(); return; } // 右键切换瞄准镜
  if(e.button===0){                                                  // 左键开火
    if(scope){ aim.x=p.x;aim.y=p.y;shoot(aim.x,aim.y); }
    else shoot(p.x,p.y);
  }
});
window.addEventListener('mousemove',e=>{
  const p=localPos(e);mouse.x=p.x;mouse.y=p.y;
  if(scope){aim.x=p.x;aim.y=p.y;return;} // 开镜：准星跟随鼠标
});
canvas.addEventListener('contextmenu',e=>e.preventDefault()); // 右键菜单禁用
canvas.addEventListener('wheel',e=>{
  if(state!=='playing'||scope)return;e.preventDefault();
  // 直接改 userZoom：update() 的道具 lerp 目标也是它，两者一致，缩放才能保持
  userZoom=clamp(userZoom*(e.deltaY>0?.88:1.14),1,3.2);
  cam.zoom=userZoom;clampCam();
},{passive:false});
function openScope(on){
  if(state!=='playing')return;
  scope=on;
  const btn=$('scopeBtn');
  btn.textContent=on?'关镜':'开镜';
  btn.classList.toggle('scope',!on);
  btn.classList.toggle('on',on);
  $('scopeHint').textContent=on?'右键关闭瞄准镜':'';
  $('scopeHint').classList.toggle('show',on);
  if(on){aim.x=mouse.x;aim.y=mouse.y;}
}
// 触屏按钮：点一下切换瞄准镜（触屏没有左右键，开火用轻点画面）
$('scopeBtn').addEventListener('click',e=>{
  e.stopPropagation();Sound.unlock();openScope(!scope);
});
$('toolRadar').onclick=useRadar;
$('toolZoom').onclick=useZoom;

// 触屏：轻点开火（对应鼠标左键），开镜时轻点打准星位置
canvas.addEventListener('touchstart',e=>{
  Sound.unlock();if(state!=='playing')return;
  const t=e.touches[0],p=localPos(t);
  pointer.down=true;pointer.sx=p.x;pointer.sy=p.y;pointer.moved=0;
  if(scope){aim.x=p.x;aim.y=p.y;}
},{passive:true});
canvas.addEventListener('touchmove',e=>{
  if(state!=='playing'||!pointer.down)return;
  const t=e.touches[0],p=localPos(t),dx=p.x-pointer.sx,dy=p.y-pointer.sy;
  pointer.moved+=Math.abs(dx)+Math.abs(dy);
  if(scope){aim.x=p.x;aim.y=p.y;} // 开镜时拖动 = 移动准星
  else {cam.x-=dx/cam.zoom;cam.y-=dy/cam.zoom;clampCam();} // 未开镜拖动 = 平移视野
  pointer.sx=p.x;pointer.sy=p.y;e.preventDefault();
},{passive:false});
canvas.addEventListener('touchend',()=>{
  if(state==='playing'&&pointer.moved<8){
    if(scope)shoot(aim.x,aim.y);else shoot(pointer.sx,pointer.sy);
  }
  pointer.down=false;
});

window.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();keys[k]=true;
  if(k===' '){if(state==='playing')openScope(!scope);e.preventDefault();}
  if(k==='r'&&(state==='playing'||state==='fail'))startLevel(lvl);
  if(k==='m')toggleMute();
  if(k==='escape'){if($('armory').classList.contains('show'))closeArmory(false);else if(state==='intro')skipIntro();else if(scope)openScope(false);}
  if(k==='q')useRadar();
  if(k==='e')useZoom();
});
window.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;});
function toggleMute(){save.muted=!save.muted;persist();$('btnMute').textContent=save.muted?'✕':'♪';toast(save.muted?'已静音':'已开启声音');if(!save.muted)Sound.click();}

// ---------- 按钮 ----------
$('btnStart').onclick=()=>{Sound.unlock();Sound.click();if(!save.introSeen)playIntro();else startLevel(Math.min(save.unlocked-1,9));};
$('btnArmory').onclick=openArmory;
$('btnArmoryBack').onclick=()=>closeArmory(false);
$('btnArmoryDone').onclick=()=>closeArmory(true);
$('btnNext').onclick=nextLevel;
$('btnMenu').onclick=()=>{Sound.click();showMenu();};
$('btnMute').onclick=toggleMute;
$('btnRestart').onclick=()=>{if(state==='playing'||state==='fail')startLevel(lvl);};
$('intro').onclick=skipIntro;
$('fail').onclick=()=>{if(failTimer<2.4)startLevel(lvl);};

// ---------- 启动 ----------
$('scopeBtn').classList.add('scope');
$('btnMute').textContent=save.muted?'✕':'♪';
scaleStage();
preload().then(()=>showMenu());
loop();

})();
